import type { CommitCoAuthor } from "@reviewflow/core";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import type { RestEndpointMethodTypes } from "../../../octokit.ts";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext";
import { updatePrIfNeeded } from "./updatePr.ts";
import { updatePrCommentBodyIfNeeded } from "./updatePrCommentBody.ts";
import { updateCommentBodyCommitsNotes } from "./utils/body/updateBody.ts";
import {
  checkIfSameCoAuthors,
  findCommitCoAuthors,
  getSquashCoAuthors,
} from "./utils/commitCoAuthors.ts";
import type { ParsedCommit } from "./utils/commitMessages.ts";
import { parseCommitMessage } from "./utils/commitMessages.ts";
import { checkIfIsHuman } from "./utils/mergeBy.ts";
import { readPullRequestCommits } from "./utils/readPullRequestCommits.ts";
import syncLabel from "./utils/syncLabel.ts";

interface BreakingChangesCommits {
  commit: RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"][number];
  breakingChangesNotes: ParsedCommit["notes"];
}

interface SyncCommitCoAuthorsOptions {
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
  coAuthors: CommitCoAuthor[];
}

/** before the commit message is written from them */
const syncCommitCoAuthors = async ({
  repoContext,
  reviewflowPrContext: { reviewflowPr },
  coAuthors,
}: SyncCommitCoAuthorsOptions): Promise<void> => {
  if (checkIfSameCoAuthors(reviewflowPr.commitCoAuthors, coAuthors)) return;
  reviewflowPr.commitCoAuthors = coAuthors;
  await repoContext.appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { commitCoAuthors: coAuthors },
  });
};

export const readCommitsAndUpdateInfos = async <
  Name extends EventsWithRepository,
>(
  pullRequest: PullRequestWithDecentData,
  context: ProbotEvent<Name>,
  repoContext: RepoContext,
  reviewflowPrContext: ReviewflowPrContext,
  prTitle: string,
  prBody: string,
  commentBody = reviewflowPrContext.commentBody,
): Promise<void> => {
  const commits = await readPullRequestCommits(context, pullRequest);

  await syncCommitCoAuthors({
    repoContext,
    reviewflowPrContext,
    coAuthors: findCommitCoAuthors({
      commits,
      pullRequestAuthor: pullRequest.user,
      checkIsHuman: (account) => checkIfIsHuman(repoContext, account),
    }),
  });

  const conventionalCommits = await Promise.all(
    commits.map((c) => parseCommitMessage(c.commit.message)),
  );

  const breakingChangesCommits: BreakingChangesCommits[] = [];
  conventionalCommits.forEach((c, index) => {
    const breakingChangesNotes = c.notes.filter(
      (note) => note.title === "BREAKING CHANGE",
    );
    if (breakingChangesNotes.length > 0) {
      breakingChangesCommits.push({
        commit: commits[index]!,
        breakingChangesNotes,
      });
    }
  });

  const breakingChangesLabel = repoContext.labels["breaking-changes"];
  const newCommentBody = updateCommentBodyCommitsNotes(
    commentBody,
    breakingChangesCommits.length === 0
      ? ""
      : `Breaking Changes:\n${breakingChangesCommits
          .flatMap(({ commit, breakingChangesNotes }) =>
            breakingChangesNotes.map(
              // one line per note, so that a note cannot start a heading
              // or an option line of the comment
              (note) =>
                `- ${note.text.trim().replaceAll(/\s+/g, " ")} (${commit.sha})`,
            ),
          )
          .join("\n")}`,
  );

  const hasBreakingChanges = breakingChangesCommits.length > 0;

  // auto update ! in front of : to signal a breaking change
  // prevents squash and merge with missing breaking change in body
  if (
    hasBreakingChanges &&
    repoContext.options.experimentalFeatures
      .conventionalCommitBangBreakingChange
  ) {
    try {
      const parsePrTitleAsConventionalCommit =
        await parseCommitMessage(prTitle);
      if (parsePrTitleAsConventionalCommit.type) {
        const typeAndScope = `${parsePrTitleAsConventionalCommit.type}${
          parsePrTitleAsConventionalCommit.scope
            ? `(${parsePrTitleAsConventionalCommit.scope})`
            : ""
        }`;
        if (prTitle.startsWith(`${typeAndScope}:`)) {
          prTitle = `${typeAndScope}!${prTitle.slice(typeAndScope.length)}`;
        }
      }
    } catch {}
  }

  await Promise.all([
    updatePrIfNeeded({
      appContext: repoContext.appContext,
      pullRequest,
      context,
      reviewflowPr: reviewflowPrContext.reviewflowPr,
      update: { title: prTitle, body: prBody },
      commentBody: newCommentBody,
      defaultOptions: repoContext.options.prDefaultOptions,
      coAuthors: getSquashCoAuthors({
        repoContext,
        pullRequestAuthor: pullRequest.user,
        reviewflowPr: reviewflowPrContext.reviewflowPr,
      }),
    }),
    syncLabel(
      pullRequest,
      context,
      hasBreakingChanges,
      breakingChangesLabel,
      undefined,
      {
        persist: {
          appContext: repoContext.appContext,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
        },
      },
    ),
    updatePrCommentBodyIfNeeded({
      appContext: repoContext.appContext,
      context,
      reviewflowPrContext,
      newBody: newCommentBody,
    }),
  ]);
};
