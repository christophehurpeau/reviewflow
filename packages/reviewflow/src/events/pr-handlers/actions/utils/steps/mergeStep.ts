import type { BaseStepState, CalcStepOptions } from "./BaseStepState";

export interface MergeStepState extends BaseStepState {
  isMerged: boolean;
  isClosed: boolean;
  isAutoMergeEnabled: boolean;
  /** 0 when the branch protection does not require them to be resolved */
  blockingConversationsCount: number;
}

export function calcMergeStep({
  repoContext,
  pullRequest,
  reviewflowPrContext,
}: CalcStepOptions): MergeStepState {
  const isMerged = !!pullRequest.merged_at;
  const isClosed = !!pullRequest.closed_at;
  const isAutoMergeEnabled = !!pullRequest.auto_merge;

  return {
    state: (() => {
      if (isMerged) return "passed";
      if (isClosed) return "failed";
      if (isAutoMergeEnabled) return "in-progress";
      return "not-started";
    })(),
    isMerged,
    isClosed,
    isAutoMergeEnabled,
    blockingConversationsCount: repoContext.settings
      .defaultBranchProtectionRules?.requiresConversationResolution
      ? (reviewflowPrContext.reviewflowPr.unresolvedThreads?.length ?? 0)
      : 0,
  };
}
