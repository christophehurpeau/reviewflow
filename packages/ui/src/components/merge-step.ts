import type {
  PullRequestDetail,
  PullRequestEdit,
  PullRequestMergeCommitMessage,
  PullRequestMergeMethod,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";
import type { AutoMergeOfferParams } from "./auto-merge-offer.ts";
import {
  autoMergeOffer,
  autoMergeRequestVia,
  enableAutoMergeEdit,
} from "./auto-merge-offer.ts";
import type { MergeBlockersParams } from "./merge-blockers.ts";
import { mergeBlockReason } from "./merge-blockers.ts";

/**
 * The one thing a screen that only merges offers:
 * - `merge`, `enableAutoMerge`: `edit` does it, creating a commit titled
 *   `commitTitle`, null for a rebase; `note` is what to know before;
 * - `computing`: GitHub does not know yet, reading again tells;
 * - `refused`: nothing to do here, for `reason`.
 */
export type MergeStep =
  | {
      kind: "enableAutoMerge" | "merge";
      edit: PullRequestEdit;
      commitTitle: string | null;
      note: string | null;
    }
  | { kind: "computing"; reason: string }
  | { kind: "refused"; reason: string };

export interface MergeStepParams {
  pullRequest: AutoMergeOfferParams["pullRequest"] &
    MergeBlockersParams["pullRequest"] &
    Pick<
      PullRequestDetail,
      "headSha" | "mergeCommitMessages" | "state" | "viewerCanUpdate"
    >;
  reviewflowPr:
    | (NonNullable<AutoMergeOfferParams["reviewflowPr"]> &
        NonNullable<MergeBlockersParams["reviewflowPr"]> &
        Pick<ReviewflowPrDetail, "changesRequestedBy">)
    | null;
  /** the head when the screen was opened: nothing pushed since is merged */
  shownHeadSha: string;
}

const refused = (reason: string): MergeStep => ({ kind: "refused", reason });

const notOpenReasons: Record<
  Exclude<PullRequestDetail["state"], "open">,
  string
> = {
  closed: "This pull request is closed.",
  draft: "A draft cannot be merged.",
  merged: "This pull request is already merged.",
};

/** reviewflow's list leaves out the requests GitHub would not count. */
const changesRequestedReason = ({
  pullRequest,
  reviewflowPr,
}: MergeStepParams): string | null => {
  const requesters = reviewflowPr?.changesRequestedBy ?? [];
  if (requesters.length > 0) {
    return `Changes requested by ${requesters.map((login) => `@${login}`).join(", ")}.`;
  }
  return pullRequest.reviewDecision === "changesRequested"
    ? "Changes are requested."
    : null;
};

interface MergeCommit {
  method: PullRequestMergeMethod;
  /** null: a rebase writes none */
  commitMessage: PullRequestMergeCommitMessage | null;
}

/** The commit reviewflow's own merge would write, else GitHub's default one. */
const mergeCommitOf = ({
  pullRequest,
  reviewflowPr,
}: MergeStepParams): MergeCommit => {
  const via = autoMergeRequestVia(pullRequest, reviewflowPr);
  if (via.kind === "githubWithCommitMessage") {
    return { method: "squash", commitMessage: via.commitMessage };
  }
  const method = pullRequest.mergeMethods[0] ?? "squash";
  return {
    method,
    commitMessage:
      method === "rebase" ? null : pullRequest.mergeCommitMessages[method],
  };
};

/**
 * Reads the same rules as the merge box of the pull request screen, and
 * leaves to that screen what takes a choice: the method, `[skip ci]`,
 * merging as an admin, taking over an auto-merge.
 */
export const mergeStep = (params: MergeStepParams): MergeStep => {
  const { pullRequest, reviewflowPr, shownHeadSha } = params;
  if (pullRequest.state !== "open") {
    return refused(notOpenReasons[pullRequest.state]);
  }
  if (pullRequest.headSha !== shownHeadSha) {
    return refused("New commits were pushed since this page was opened.");
  }

  const blockReason = mergeBlockReason({ pullRequest, reviewflowPr });
  const offer = autoMergeOffer({
    pullRequest,
    blockReason,
    reviewflowPr,
    reviewflowReading: false,
  });
  if (offer.kind === "enabled") {
    const { enabledBy } = offer.autoMerge;
    return refused(
      enabledBy === null
        ? "Auto-merge is already enabled."
        : `Auto-merge is already enabled by @${enabledBy}.`,
    );
  }
  if (offer.kind === "requested") {
    return refused("Auto-merge by reviewflow is already requested.");
  }
  // whoever may merge may edit it, the reverse is not true: GitHub then refuses
  if (!pullRequest.viewerCanUpdate) {
    return refused("You do not have permission to merge this pull request.");
  }
  const changesRequested = changesRequestedReason(params);
  if (changesRequested !== null) return refused(changesRequested);

  if (blockReason !== null && offer.kind !== "available") {
    return {
      kind: pullRequest.mergeState === "unknown" ? "computing" : "refused",
      reason: blockReason,
    };
  }
  const { method, commitMessage } = mergeCommitOf(params);
  const commitTitle = commitMessage?.title ?? null;

  if (offer.kind === "available") {
    return {
      kind: "enableAutoMerge",
      edit: enableAutoMergeEdit(offer.via, pullRequest, method),
      commitTitle,
      note: blockReason,
    };
  }
  return {
    kind: "merge",
    edit: {
      kind: "merge",
      method,
      expectedHeadSha: pullRequest.headSha,
      ...(commitMessage === null ? {} : { commitMessage }),
    },
    commitTitle,
    note:
      pullRequest.mergeState === "unstable"
        ? "Some checks that are not required are failing."
        : null,
  };
};
