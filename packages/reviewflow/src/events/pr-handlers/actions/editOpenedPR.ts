import type {
  ChecksAndStatuses,
  ReviewflowPr,
  ReviewflowStatus,
  StatusInfo,
} from "@reviewflow/core";
import {
  closedAtUnset,
  getKeys,
  toClosedAtSet,
  toFlowDatesSet,
} from "@reviewflow/core";
import type { Update } from "liwi-mongo";
import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { ExcludesFalsy } from "../../../utils/Excludes.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";
import { fetchUnresolvedReviewThreads } from "../../../utils/github/pullRequest/fetchUnresolvedReviewThreads.ts";
import { isPrFromRenovateBot } from "../../../utils/github/renovate.ts";
import { orgSettingsUrl } from "../../../webappUrl.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type {
  PullRequestLabels,
  PullRequestWithDecentData,
} from "../utils/PullRequestData.ts";
import { toBasicUser } from "../utils/PullRequestData.ts";
import {
  type ReviewflowPrContext,
  getBranchesFromPullRequest,
  getInitialFlowDatesFromPullRequest,
  getMergeableFromPullRequest,
} from "../utils/createPullRequestContext.ts";
import { syncMergeConflictSlackMessage } from "./mergeConflictSlackMessage.ts";
import { readCommitsAndUpdateInfos } from "./readCommitsAndUpdateInfos.ts";
import { updatePrIfNeeded } from "./updatePr.ts";
import { updatePrCommentBodyIfNeeded } from "./updatePrCommentBody.ts";
import { calcDefaultOptions } from "./utils/body/prOptions.ts";
import { readCommentOptionsContext } from "./utils/body/readCommentOptionsContext.ts";
import type { CommentInfo } from "./utils/body/updateBody.ts";
import {
  createCommentBody,
  defaultCommentBody,
  filterClosedPullRequestInfos,
  removeDeprecatedReviewflowInPrBody,
  updateCommentBodyInfos,
  updateCommentBodyProgress,
  updateCommentOptions,
} from "./utils/body/updateBody.ts";
import { getSquashCoAuthors } from "./utils/commitCoAuthors.ts";
import { lintCommitMessage } from "./utils/commitMessages.ts";
import createStatus, { isSameStatus } from "./utils/createStatus.ts";
import { createPrLintRules } from "./utils/prLintRules.ts";
import { cleanTitle, shouldLintPullRequestTitle } from "./utils/prTitle.ts";
import type { StepsState } from "./utils/steps/calcStepsState.ts";
import { toReviewState } from "./utils/steps/reviewState.ts";
import { updateSlackHomeForPr } from "./utils/updateSlackHome.ts";

export interface EditOpenedPullRequestOptions<
  EventName extends EventsWithRepository,
> {
  fromOpenedEvent?: boolean;
  pullRequest: PullRequestWithDecentData;
  pullRequestLabels?: PullRequestLabels;
  context: ProbotEvent<EventName>;
  appContext: AppContext;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
  shouldUpdateCommentBodyInfos: boolean;
  shouldUpdateCommentBodyProgress: boolean;
  stepsState: StepsState;
  previousSha?: string;
  pushedAt?: Date;
  /**
   * Whether the head of `pullRequest` was processed (opened or pushed):
   * recorded as `headSha`, which the merge decision compares to the head.
   */
  isHeadProcessed?: boolean;
  checksAndStatuses?: ChecksAndStatuses;
  reviews?: ReviewflowPr["reviews"];
}

export const editOpenedPR = async <EventName extends EventsWithRepository>({
  fromOpenedEvent,
  pullRequest,
  pullRequestLabels = pullRequest.labels,
  context,
  appContext,
  repoContext,
  reviewflowPrContext,
  shouldUpdateCommentBodyInfos,
  shouldUpdateCommentBodyProgress,
  stepsState,
  previousSha,
  pushedAt,
  isHeadProcessed = false,
  checksAndStatuses,
  reviews,
}: EditOpenedPullRequestOptions<EventName>): Promise<void> => {
  const accountOptions = repoContext.options;
  const title = accountOptions.cleanTitle
    ? cleanTitle(
        pullRequest.title,
        accountOptions.cleanTitle === "conventionalCommit",
      )
    : pullRequest.title;

  const parsePRValue = {
    title,
    body: pullRequest.body || "",
    head: pullRequest.head.ref,
    base: pullRequest.base.ref,
  };

  const isPrFromBot = !pullRequest.user
    ? false
    : checkIfUserIsBot(repoContext, pullRequest.user);

  const isRenovatePr = isPrFromRenovateBot(pullRequest);

  const statuses: ReviewflowStatus[] = [];
  let errorStatus: StatusInfo | undefined;

  if (
    shouldLintPullRequestTitle(
      accountOptions.lintPullRequestTitleWithConventionalCommit,
      repoContext.repoEmbed.id,
    )
  ) {
    try {
      const lintOutcome = await lintCommitMessage(title);
      if (!lintOutcome.valid) {
        errorStatus = {
          inBody: true,
          type: "failure",
          title: "Title does not match conventional commit.",
          summary: "",
          url: "https://www.conventionalcommits.org/",
          details: `Pull Request's title does not match [conventional commit](https://www.conventionalcommits.org/):\n${lintOutcome.errors
            .map((error) => `:x: ${error.message}`)
            .join("\n")}`,
        };
      }
    } catch {
      errorStatus = {
        type: "failure",
        title: "Failed to lint title with conventional commit linter.",
        summary: "",
      };
    }
  }

  {
    const parsePR = createPrLintRules(repoContext.options);
    getKeys(parsePR).forEach((parsePRKey) => {
      const rules = parsePR[parsePRKey];
      if (!rules) return;

      const value = parsePRValue[parsePRKey];
      rules.forEach((rule) => {
        if (rule.bot === false && isPrFromBot) return;

        const match = rule.regExp.exec(value);
        const status = rule.createStatusInfo(
          match,
          parsePRValue,
          isPrFromBot,
          repoContext.repoEmbed.name,
        );

        if (status !== null) {
          if (rule.status) {
            statuses.push({ name: rule.status, status });
          } else if (status.type === "failure") {
            if (!errorStatus) {
              errorStatus = status;
            }
          }
        }
      });
    });
  }

  const date = new Date().toISOString();

  // oxlint-disable-next-line no-useless-assignment
  let hasLegacyLintPrCheck = false;

  if (checksAndStatuses) {
    hasLegacyLintPrCheck =
      `${process.env.REVIEWFLOW_NAME}/lint-pr` in
      checksAndStatuses.checksConclusionRecord;
  } else if (!reviewflowPrContext.reviewflowPr.lintStatuses) {
    // if it is the first time we see this PR or it's before we started saving statuses
    const {
      data: { check_runs: checkRuns },
    } = await context.octokit.rest.checks.listForRef(
      context.repo({
        ref: pullRequest.head.sha,
        per_page: 100,
      }),
    );
    hasLegacyLintPrCheck = checkRuns.some(
      (check): boolean =>
        check.name === `${process.env.REVIEWFLOW_NAME}/lint-pr`,
    );
  } else {
    hasLegacyLintPrCheck = !reviewflowPrContext.reviewflowPr.lintStatuses.some(
      (status) => status.name === "lint-pr",
    );
  }

  const lintStatus: ReviewflowStatus = {
    name: "lint-pr",
    status: {
      type: errorStatus ? "failure" : "success",
      title: errorStatus ? errorStatus.title : "✓ PR is valid",
      summary: errorStatus ? errorStatus.summary : "",
      url: errorStatus ? errorStatus.url : undefined,
      inBody: errorStatus ? errorStatus.inBody : undefined,
      details: errorStatus ? errorStatus.details : undefined,
    },
  };

  if (!hasLegacyLintPrCheck || previousSha) {
    statuses.push(lintStatus);
  }

  const previousLintStatuses = reviewflowPrContext.reviewflowPr.lintStatuses;
  const hasDiffInLintStatuses =
    previousLintStatuses?.length !== statuses.length ||
    statuses.some(({ name, status }) => {
      const previousStatus = previousLintStatuses.find(
        (reviewflowStatus) => reviewflowStatus.name === name,
      )?.status;
      return !previousStatus || !isSameStatus(previousStatus, status);
    });

  const updateStatusesPromises: Promise<unknown>[] = [
    ...statuses.map(({ name, status }): Promise<void> | undefined => {
      const previousStatus =
        reviewflowPrContext.reviewflowPr.lintStatuses?.find(
          (reviewflowStatus) => reviewflowStatus.name === name,
        )?.status;

      if (
        previousSha ||
        reviewflowPrContext.reviewflowPr.lastLintStatusesCommit !==
          pullRequest.head.sha ||
        !previousStatus ||
        !isSameStatus(previousStatus, status)
      ) {
        return createStatus(context, name, pullRequest.head.sha, status);
      }

      return undefined;
    }),
    ...(previousSha
      ? (reviewflowPrContext.reviewflowPr.lintStatuses || statuses)
          .filter(({ status }) => status.type === "failure")
          .map(({ name }): Promise<void> | undefined =>
            createStatus(context, name, previousSha, {
              type: "success",
              title: "New commits have been pushed",
              summary: "",
            }),
          )
      : []),
    hasLegacyLintPrCheck &&
      !previousSha &&
      context.octokit.rest.checks.create(
        context.repo({
          name: lintStatus.name,
          head_sha: pullRequest.head.sha,
          status: "completed",
          conclusion: errorStatus ? "failure" : "success",
          started_at: date,
          completed_at: date,
          output: {
            title: lintStatus.status.title,
            summary: lintStatus.status.summary,
          },
        }),
      ),
  ].filter(ExcludesFalsy);
  const statusesUpdate = Promise.all(updateStatusesPromises);
  // awaited below, after other requests: refused meanwhile, its rejection
  // would be unhandled and stop the process
  statusesUpdate.catch(() => {});

  const body = removeDeprecatedReviewflowInPrBody(pullRequest.body);
  const mergeableUpdate = getMergeableFromPullRequest(pullRequest);

  const partialUpdateReviewflowPr: Update<ReviewflowPr>["$set"] = {
    title,
    isDraft: pullRequest.draft === true,
    isClosed: !!pullRequest.closed_at,
    ...(pullRequest.closed_at ? { isMerged: !!pullRequest.merged_at } : {}),
    reviewState: toReviewState(stepsState.codeReview),
    ...getBranchesFromPullRequest(pullRequest),
    ...mergeableUpdate,
  };

  if ("changed_files" in pullRequest) {
    partialUpdateReviewflowPr.changesInformation = {
      changedFiles: pullRequest.changed_files!,
      additions: pullRequest.additions!,
      deletions: pullRequest.deletions!,
      commits: pullRequest.commits!,
    };
  }

  if (!reviewflowPrContext.reviewflowPr.flowDates) {
    const initialFlowDates = getInitialFlowDatesFromPullRequest(pullRequest);
    if (initialFlowDates) {
      Object.assign(
        partialUpdateReviewflowPr,
        toFlowDatesSet(
          pushedAt
            ? { ...initialFlowDates, lastPushedAt: pushedAt }
            : initialFlowDates,
        ),
      );
    }
  } else {
    const flowDates = reviewflowPrContext.reviewflowPr.flowDates;
    if (pushedAt) {
      partialUpdateReviewflowPr["flowDates.lastPushedAt"] = pushedAt;
    }
    if (pullRequest.closed_at && !flowDates.closedAt) {
      Object.assign(
        partialUpdateReviewflowPr,
        toClosedAtSet(new Date(pullRequest.closed_at)),
      );
    }
    if (
      pullRequest.draft === false &&
      !pullRequest.closed_at &&
      !flowDates.readyAt
    ) {
      partialUpdateReviewflowPr["flowDates.readyAt"] = new Date();
    }
    if (
      (pullRequest.requested_reviewers?.length ||
        pullRequest.requested_teams?.length) &&
      !flowDates.reviewStartedAt
    ) {
      partialUpdateReviewflowPr["flowDates.reviewStartedAt"] = new Date();
    }
  }

  // pull requests opened before threads were tracked: read once, then kept up to date by webhooks
  if (
    !reviewflowPrContext.reviewflowPr.unresolvedThreads &&
    !pullRequest.closed_at
  ) {
    try {
      partialUpdateReviewflowPr.unresolvedThreads =
        await fetchUnresolvedReviewThreads(context.octokit, {
          ...context.repo(),
          number: pullRequest.number,
        });
    } catch (error) {
      // left unknown, tried again with the next event
      context.log.warn(
        { err: error, prNumber: pullRequest.number },
        "Failed to read the unresolved review threads",
      );
    }
  }

  if (pullRequest.user) {
    partialUpdateReviewflowPr.creator = toBasicUser(pullRequest.user);
  }

  if (
    fromOpenedEvent &&
    accountOptions.autoAssignToCreator &&
    pullRequest.assignees?.length === 0 &&
    pullRequest.user
  ) {
    partialUpdateReviewflowPr.assignees = [toBasicUser(pullRequest.user)];
  } else if ("assignees" in pullRequest && pullRequest.assignees) {
    partialUpdateReviewflowPr.assignees = pullRequest.assignees
      .filter(ExcludesFalsy)
      .map(toBasicUser);
  }

  if (isHeadProcessed) {
    reviewflowPrContext.reviewflowPr.headSha = pullRequest.head.sha;
    partialUpdateReviewflowPr.headSha = pullRequest.head.sha;
  }

  // reopened without its webhook: the closing date would still count it as ended
  const missedReopenUpdate =
    !pullRequest.closed_at &&
    reviewflowPrContext.reviewflowPr.flowDates?.closedAt
      ? { $unset: closedAtUnset }
      : {};

  const optionsContext = await readCommentOptionsContext(
    repoContext,
    pullRequest,
  );

  // nothing is awaited from here to their `Promise.all`, see `statusesUpdate`
  const promises: (Promise<unknown> | undefined)[] = [
    statusesUpdate.then(() => {
      // only update reviewflowPr if all create successful
      return appContext.mongoStores.prs.partialUpdateOne(
        reviewflowPrContext.reviewflowPr,
        {
          $set: {
            lastLintStatusesCommit: pullRequest.head.sha,
            lintStatuses: statuses,
          },
        },
      );
    }),
    checksAndStatuses
      ? appContext.mongoStores.prs.partialUpdateOne(
          reviewflowPrContext.reviewflowPr,
          {
            $set: {
              ...partialUpdateReviewflowPr,
              checksConclusion: checksAndStatuses.checksConclusionRecord,
              statusesConclusion: checksAndStatuses.statusesConclusionRecord,
              ...(reviews ? { reviews } : {}),
            },
            ...missedReopenUpdate,
          },
        )
      : appContext.mongoStores.prs.partialUpdateOne(
          reviewflowPrContext.reviewflowPr,
          {
            $set: {
              ...partialUpdateReviewflowPr,
              // update old data
              ...(!reviewflowPrContext.reviewflowPr.assignees &&
              pullRequest.assignees
                ? {
                    assignees: pullRequest.assignees
                      .filter(ExcludesFalsy)
                      .map(toBasicUser),
                  }
                : {}),
            },
            ...missedReopenUpdate,
          },
        ),
    mergeableUpdate &&
      syncMergeConflictSlackMessage(appContext, repoContext, {
        pullRequest,
        mergeable: mergeableUpdate.mergeable,
      }),
  ];

  const commentBodyInfos: CommentInfo[] = statuses
    .filter((status) => status.status.inBody)
    .map((status) => status.status);

  if (
    // not a bot
    !isPrFromBot &&
    // should not happen, but ts needs it
    pullRequest.user!.login &&
    // belongs to the organization
    pullRequest.head.repo?.full_name === pullRequest.base.repo.full_name &&
    // has not connected its slack account yet
    repoContext.slack.shouldShowLoginMessage(pullRequest.user!.login)
  ) {
    commentBodyInfos.push({
      type: "tip",
      text: `@${pullRequest.user!.login}, [connect your Slack account](${orgSettingsUrl(context.payload.repository.owner!.login)}) to be notified about your PRs.`,
    });
  }

  const shouldCreateCommentBody =
    reviewflowPrContext.commentBody === defaultCommentBody;

  const repoLink = context.payload.repository.html_url;
  const defaultOptions = calcDefaultOptions(repoContext, pullRequestLabels);
  const displayedInfos = pullRequest.closed_at
    ? filterClosedPullRequestInfos(commentBodyInfos)
    : commentBodyInfos;

  let newCommentBody = shouldCreateCommentBody
    ? createCommentBody(
        repoContext.settings,
        repoLink,
        optionsContext,
        defaultOptions,
        stepsState,
        displayedInfos,
      )
    : updateCommentBodyInfos(
        updateCommentOptions(
          repoContext.settings,
          repoLink,
          optionsContext,
          reviewflowPrContext.commentBody,
          defaultOptions,
        ).commentBody,
        displayedInfos,
      );

  if (shouldUpdateCommentBodyProgress) {
    newCommentBody = updateCommentBodyProgress(newCommentBody, stepsState);
  }

  const hasDiffInTitle = title && pullRequest.title !== title;

  if (shouldCreateCommentBody || shouldUpdateCommentBodyInfos) {
    promises.push(
      readCommitsAndUpdateInfos(
        pullRequest,
        context,
        repoContext,
        reviewflowPrContext,
        title,
        body,
        newCommentBody,
      ),
    );
  } else {
    promises.push(
      updatePrIfNeeded({
        appContext,
        pullRequest,
        context,
        reviewflowPr: reviewflowPrContext.reviewflowPr,
        update: { title, body },
        commentBody: newCommentBody,
        defaultOptions: repoContext.options.prDefaultOptions,
        coAuthors: getSquashCoAuthors({
          repoContext,
          pullRequestAuthor: pullRequest.user,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
        }),
      }),
      updatePrCommentBodyIfNeeded({
        appContext,
        context,
        reviewflowPrContext,
        newBody: newCommentBody,
      }),
    );
  }

  // oxlint-disable-next-line typescript/await-thenable
  await Promise.all(promises);

  // the home shows the title and the lint statuses, so both are worth a refresh
  if (hasDiffInTitle || hasDiffInLintStatuses) {
    const teamMembers = await repoContext.getMembersForTeams(
      pullRequest.requested_teams
        ? pullRequest.requested_teams.map((team) => team.id)
        : [],
    );
    updateSlackHomeForPr(repoContext, pullRequest, {
      owners: true,
      requestedReviewers: true,
      requestedTeams: true,
      teamMembers,
    });
  }

  if (
    isRenovatePr &&
    repoContext.options.experimentalFeatures.autoCloseAbandonedPrs &&
    pullRequest.title.endsWith(" - abandoned")
  ) {
    await context.octokit.rest.pulls.update(
      context.repo({
        pull_number: pullRequest.number,
        state: "closed",
      }),
    );
  }
};
