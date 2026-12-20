import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type {
  BasicUser,
  Config,
  Repository,
  RepositorySettings,
} from "@reviewflow/core";
import {
  accountConfigs,
  defaultConfig,
  getEmojiFromRepoDescription,
  shouldIgnoreRepo,
} from "@reviewflow/core";
import { Lock } from "lock";
import { tryToAutomergeFromReschedule } from "../events/pr-handlers/actions/tryToAutomerge.ts";
import {
  createRepositorySettings,
  isSettingsLastUpdatedExpired,
} from "../events/pr-handlers/actions/utils/body/repositorySettings.ts";
import hasLabelInPR from "../events/pr-handlers/actions/utils/labels/hasLabelInPR.ts";
import type {
  PullRequestDataMinimumData,
  PullRequestLabels,
} from "../events/pr-handlers/utils/PullRequestData.ts";
import { getReviewflowPrContext } from "../events/pr-handlers/utils/createPullRequestContext.ts";
import { fetchPr } from "../events/pr-handlers/utils/fetchPr.ts";
import { isCheckNotAllowedToFail } from "../events/pr-handlers/utils/getFailedOrWaitingChecksAndStatuses.ts";
import type { ProbotEvent } from "../events/probot-types";
import { updateRepositoryAccount } from "../events/repository-handlers/utils/updateRepositoryAccount.ts";
import { getRepositorySettings } from "../utils/github/repo/getRepositorySettings.ts";
import type { AppContext } from "./AppContext.ts";
import type { AccountContext } from "./accountContext.ts";
import { obtainAccountContext } from "./accountContext.ts";
import type { LabelResponse, LabelsRecord } from "./initRepoLabels.ts";
import { syncRepoLabels, toProtectedLabelIds } from "./syncRepoLabels.ts";

export interface LockedMergePr {
  id: number;
  number: number;
  branch: string;
}

export type CustomExtract<T, U extends T> = U;

export type EventsWithRepository = CustomExtract<
  EmitterWebhookEventName,
  | "branch_protection_rule.created"
  | "branch_protection_rule.deleted"
  | "branch_protection_rule.edited"
  | "check_run.completed"
  | "check_run.created"
  | "check_run.rerequested"
  | "check_suite.completed"
  | "commit_comment.created"
  | "issue_comment.created"
  | "issue_comment.deleted"
  | "issue_comment.edited"
  | "label.created"
  | "label.deleted"
  | "label.edited"
  | "pull_request_review_comment.created"
  | "pull_request_review_comment.deleted"
  | "pull_request_review_comment.edited"
  | "pull_request_review_comment"
  | "pull_request_review_thread.resolved"
  | "pull_request_review_thread.unresolved"
  | "pull_request_review.dismissed"
  | "pull_request_review.edited"
  | "pull_request_review.submitted"
  | "pull_request.assigned"
  | "pull_request.auto_merge_disabled"
  | "pull_request.auto_merge_enabled"
  | "pull_request.closed"
  | "pull_request.converted_to_draft"
  | "pull_request.edited"
  | "pull_request.labeled"
  | "pull_request.locked"
  | "pull_request.opened"
  | "pull_request.ready_for_review"
  | "pull_request.reopened"
  | "pull_request.review_request_removed"
  | "pull_request.review_requested"
  | "pull_request.synchronize"
  | "pull_request.unassigned"
  | "pull_request.unlabeled"
  | "pull_request.unlocked"
  | "push"
  | "repository.archived"
  | "repository.created"
  | "repository.deleted"
  | "repository.edited"
  | "repository.privatized"
  | "repository.publicized"
  | "repository.renamed"
  | "repository.transferred"
  | "repository.unarchived"
  | "status"
  | "workflow_run.completed"
  | "workflow_run.requested"
  // | 'commit_comment.deleted'
  // | 'commit_comment.edited'
  // | 'workflow_run.in_progress'
>;

export type RescheduleTime = "long+timeout" | "short";

export interface RescheduleOnChecksUpdatedOptions {
  checkName: string;
  hasFailed: boolean;
  // when known, only pull requests with the automerge label are rescheduled
  pullRequestLabels?: PullRequestLabels;
}

export interface LockPullRequestOptions {
  /**
   * The log of the event the lock is taken for: the repo context outlives the
   * event that created it, and logging through that one stamps every line with
   * its delivery id.
   */
  log: ProbotEvent<any>["log"];
  eventName: string;
  pullRequest: PullRequestDataMinimumData;
}

interface LockPROptions extends Omit<LockPullRequestOptions, "pullRequest"> {
  /** `-1` serializes every reschedule of the repository */
  prNumber: number;
}

interface RepoContextWithoutTeamContext {
  appContext: AppContext;
  repoFullName: string;
  repoEmbed: { id: number; name: string };
  repoEmoji: string | undefined;
  settings: RepositorySettings;
  labels: LabelsRecord;
  protectedLabelIds: readonly LabelResponse["id"][];
  shouldIgnore: boolean;

  lockPullRequest: (
    options: LockPullRequestOptions,
    callback: () => Promise<void> | void,
  ) => Promise<void>;

  reschedule: <EventName extends EmitterWebhookEventName>(
    context: ProbotEvent<EventName>,
    pr: PullRequestDataMinimumData,
    time: RescheduleTime,
    user?: BasicUser,
    attempt?: number,
  ) => Promise<void>;
  rescheduleOnChecksUpdated: <EventName extends EmitterWebhookEventName>(
    context: ProbotEvent<EventName>,
    pr: PullRequestDataMinimumData,
    options: RescheduleOnChecksUpdatedOptions,
  ) => Promise<void>;
}

export type RepoContext<TeamNames extends string = any> =
  AccountContext<TeamNames> & RepoContextWithoutTeamContext;

export const allRepoContexts = new Map<string, RepoContext<any>>();

async function initRepoContext<
  T extends EventsWithRepository,
  TeamNames extends string,
>(
  appContext: AppContext,
  context: ProbotEvent<T>,
  config: Config<TeamNames>,
): Promise<RepoContext<TeamNames>> {
  const {
    id,
    name,
    full_name: fullName,
    owner: org,
    description,
  } = context.payload.repository;

  const accountContext = await obtainAccountContext<T>(
    appContext,
    context,
    config,
    org!,
  );
  const repoContext = Object.create(accountContext);

  const shouldIgnore = shouldIgnoreRepo(
    name,
    accountContext.options.ignoredRepositories,
  );

  const findOrCreateRepository = async (): Promise<Repository> => {
    const account = accountContext.accountEmbed;
    // the document is keyed by the github repository id only, it must be found
    // whatever account currently owns it, otherwise the insert below conflicts
    const existingRepository =
      await appContext.mongoStores.repositories.findByKey(id);

    if (existingRepository) {
      if (existingRepository.account?.id !== account.id) {
        context.log.info(
          {
            repositoryId: id,
            previousAccount: existingRepository.account,
            account,
          },
          "repository transferred to another account, updating documents",
        );
        await updateRepositoryAccount({
          mongoStores: appContext.mongoStores,
          repositoryId: id,
          repoName: name,
          fullName,
          account,
        });
        existingRepository.account = account;
        existingRepository.fullName = fullName;
      }

      const needsSettingsUpdate =
        !existingRepository.settings?.lastUpdated ||
        existingRepository.settings.defaultBranchProtectionRules ===
          undefined ||
        isSettingsLastUpdatedExpired(existingRepository.settings);

      if (needsSettingsUpdate || existingRepository.fullName !== fullName) {
        if (needsSettingsUpdate) {
          const repoSettingsResult = await getRepositorySettings(context);
          existingRepository.settings =
            createRepositorySettings(repoSettingsResult);
        }
        existingRepository.fullName = fullName;

        await appContext.mongoStores.repositories.partialUpdateByKey(id, {
          $set: {
            fullName,
            settings: existingRepository.settings,
          },
          // @ts-expect-error -- remove legacy options settings
          $unset: { options: "" },
        });
      }

      return existingRepository;
    }

    const repoSettingsResult = await getRepositorySettings(context);

    const repoEmoji = getEmojiFromRepoDescription(description);
    // upsert instead of insert, another process may have created it concurrently
    return appContext.mongoStores.repositories.upsertOne({
      _id: id,
      account,
      emoji: repoEmoji,
      fullName,
      settings: createRepositorySettings(repoSettingsResult),
    });
  };

  const repository = await findOrCreateRepository();
  const repoLabels: LabelsRecord = shouldIgnore
    ? {}
    : await syncRepoLabels({
        appContext,
        context,
        account: accountContext.accountEmbed,
        repo: { id, name },
        storedLabelRoles: repository.labelRoles,
        labels: accountContext.options.labels,
      });
  const protectedLabelIds = toProtectedLabelIds(repoLabels);

  // const updateStatusCheck = (context, reviewGroup, statusInfo) => {};

  const lock = Lock();
  const waitingToReschedule = new Map<number, ReturnType<typeof setTimeout>>();

  const clearWaitingToReschedule = (prNumber: number): void => {
    const timeout = waitingToReschedule.get(prNumber);
    if (timeout) {
      clearTimeout(timeout);
      waitingToReschedule.delete(prNumber);
    }
  };

  const lockPR = (
    { log, eventName, prNumber }: LockPROptions,
    callback: () => Promise<void> | void,
  ): Promise<void> =>
    new Promise((resolve, reject) => {
      if (typeof prNumber !== "number") {
        reject(
          new TypeError(
            `prNumber must be a number, got ${typeof prNumber}: ${prNumber}`,
          ),
        );
        return;
      }

      const logInfos = {
        eventName,
        repo: fullName,
        prNumber,
      };
      log.debug(logInfos, "lock: try to lock pr");
      // oxlint-disable-next-line typescript/no-misused-promises
      lock(String(prNumber), async (createReleaseCallback) => {
        const release = createReleaseCallback(() => {});
        log.info(logInfos, "lock: lock pr acquired");
        try {
          await callback();
        } catch (error) {
          log.info(logInfos, "lock: release pr (with error)");
          release();
          // oxlint-disable-next-line typescript/prefer-promise-reject-errors
          reject(error);
          return;
        }
        log.info(logInfos, "lock: release pr");
        release();
        resolve();
      });
    });

  const lockPullRequest = (
    { log, eventName, pullRequest }: LockPullRequestOptions,
    callback: () => Promise<void> | void,
  ): Promise<void> => {
    return lockPR({ log, eventName, prNumber: pullRequest.number }, callback);
  };

  const reschedule = async (
    rescheduleContext: ProbotEvent<any>,
    pr: PullRequestDataMinimumData,
    time: RescheduleTime,
    user?: BasicUser,
    attempt = 0,
    // oxlint-disable-next-line typescript/require-await
  ): Promise<void> => {
    if (!pr) throw new Error("Cannot reschedule undefined");
    if (typeof pr.number !== "number") {
      throw new TypeError(
        `Cannot reschedule pr with non-numeric number: ${pr.number}`,
      );
    }
    if (repoContext.options.disableAutoMerge) return;
    if (!repoContext.settings.allowAutoMerge) return;

    clearWaitingToReschedule(pr.number);
    rescheduleContext.log.info({ ...pr, time, attempt }, "reschedule");
    // the context of the event that scheduled it, never the one that created
    // this repo context: that one's `repo()` keeps the owner and name the
    // repository had then, which a rename hands to another repository
    const { log } = rescheduleContext;
    const timeout = setTimeout(
      () => {
        // oxlint-disable-next-line typescript/no-floating-promises
        lockPR({ log, eventName: "reschedule", prNumber: -1 }, () => {
          return lockPR(
            { log, eventName: "reschedule", prNumber: pr.number },
            async () => {
              const [pullRequest, reviewflowPrContext] = await Promise.all([
                fetchPr(rescheduleContext, pr.number),
                getReviewflowPrContext(pr, rescheduleContext, repoContext),
              ]);

              await tryToAutomergeFromReschedule({
                pullRequest,
                context: rescheduleContext,
                repoContext,
                reviewflowPrContext,
                user,
                fromRescheduleTime: time,
                fromRescheduleAttempt: attempt,
              });
            },
          );
        });
      },
      time === "long+timeout" ? 60_000 * 10 /* 10 min */ : 10_000 /* 10s */,
    );
    waitingToReschedule.set(pr.number, timeout);
  };

  // TODO: save condition in mongo to avoid rescheduling if not necessary
  const rescheduleOnChecksUpdated = async (
    rescheduleContext: ProbotEvent<any>,
    pr: PullRequestDataMinimumData,
    {
      checkName,
      hasFailed,
      pullRequestLabels,
    }: RescheduleOnChecksUpdatedOptions,
  ): Promise<void> => {
    if (repoContext.options.disableAutoMerge) return;
    if (!repoContext.settings.allowAutoMerge) return;

    const autoMergeLabel = repoLabels["merge/automerge"];
    if (
      autoMergeLabel &&
      pullRequestLabels &&
      !hasLabelInPR(pullRequestLabels, autoMergeLabel)
    ) {
      return;
    }

    // a check that failed keeps the pull request unmergeable: whatever unblocks it later
    // (rerun, new commit, ...) triggers its own reschedule
    if (hasFailed && isCheckNotAllowedToFail(repoContext, checkName)) return;

    await reschedule(rescheduleContext, pr, "short");
  };

  Object.defineProperty(repoContext, "shouldIgnore", {
    // follows the reloaded options: a repository ignored or no longer
    // ignored since applies from the next event
    get: () =>
      shouldIgnoreRepo(name, accountContext.options.ignoredRepositories),
    enumerable: true,
  });

  return Object.assign(repoContext, {
    appContext,
    labels: repoLabels,
    repoFullName: fullName,
    repoEmbed: { id, name },
    repoEmoji: repository.emoji,
    settings: repository.settings,
    protectedLabelIds,

    reschedule,
    rescheduleOnChecksUpdated,

    lockPullRequest,
  } satisfies Omit<RepoContextWithoutTeamContext, "shouldIgnore">);
}

const repoContextsPromise = new Map<number, Promise<RepoContext>>();
const repoContexts = new Map<number, RepoContext>();

export const obtainRepoContext = <T extends EventsWithRepository>(
  appContext: AppContext,
  context: ProbotEvent<T>,
): Promise<RepoContext> | RepoContext => {
  const repo = context.payload.repository;
  const owner = repo.owner;
  const key = repo.id;

  // a context built for the previous owner of a transferred repository must
  // not be reused: the transferred webhook may be missed or not yet processed,
  // and rebuilding runs the transfer detection of `findOrCreateRepository`
  const isOwnedByEventOwner = (repoContext: RepoContext): boolean =>
    repoContext.accountEmbed.id === owner!.id;

  const existingRepoContext = repoContexts.get(key);
  if (existingRepoContext) {
    if (isOwnedByEventOwner(existingRepoContext)) return existingRepoContext;
    repoContexts.delete(key);
  }

  const existingPromise = repoContextsPromise.get(key);
  if (existingPromise) {
    return existingPromise.then((repoContext) =>
      isOwnedByEventOwner(repoContext)
        ? repoContext
        : obtainRepoContext(appContext, context),
    );
  }

  let accountConfig = accountConfigs[owner!.id];

  if (!accountConfig) {
    context.log.info(`using default config for ${owner!.login}`);
    accountConfig = defaultConfig;
  }

  const promise = initRepoContext(appContext, context, accountConfig).then(
    (repoContext) => {
      // this must be included in the `promise` to make sure `repoContexts.set` is not called after in `deleteRepoContext`
      repoContextsPromise.delete(key);
      repoContexts.set(key, repoContext);
      return repoContext;
    },
    (error: unknown) => {
      // without this, the rejected promise stays cached and every next event for
      // this repository replays the same error until the process restarts
      repoContextsPromise.delete(key);
      throw error;
    },
  );
  repoContextsPromise.set(key, promise);

  return promise;
};

export const deleteRepoContext = async (
  repositoryId: number,
): Promise<void> => {
  const existingPromise = repoContextsPromise.get(repositoryId);
  if (existingPromise) await existingPromise.catch(() => undefined);
  repoContextsPromise.delete(repositoryId);
  repoContexts.delete(repositoryId);
};

/**
 * Brings the labels of the repository in line with its account's: those of
 * its built context, which keeps the rest of its state, or of the context
 * built for it.
 */
export const syncRepoContextLabels = async <T extends EventsWithRepository>(
  appContext: AppContext,
  context: ProbotEvent<T>,
): Promise<void> => {
  const { id, name, owner } = context.payload.repository;
  const existingRepoContext = repoContexts.get(id);
  if (existingRepoContext?.accountEmbed.id !== owner!.id) {
    await obtainRepoContext(appContext, context);
    return;
  }
  if (existingRepoContext.shouldIgnore) return;

  const repository = await appContext.mongoStores.repositories.findByKey(id);
  const labels = await syncRepoLabels({
    appContext,
    context,
    account: existingRepoContext.accountEmbed,
    repo: { id, name },
    storedLabelRoles: repository?.labelRoles,
    labels: existingRepoContext.options.labels,
  });
  Object.assign(existingRepoContext, {
    labels,
    protectedLabelIds: toProtectedLabelIds(labels),
  });
};
