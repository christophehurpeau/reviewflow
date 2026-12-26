import { getFailedOrWaitingChecksAndStatuses } from "../../../utils/getFailedOrWaitingChecksAndStatuses.ts";
import type { BaseStepState, CalcStepOptions } from "./BaseStepState.ts";

export interface ChecksStepState extends BaseStepState {
  isInProgress: boolean;
  isFailed: boolean;
  failedNames: string[];
  pendingNames: string[];
}

export function calcChecksStep({
  repoContext,
  reviewflowPrContext,
}: CalcStepOptions): ChecksStepState {
  const {
    state,
    failedChecks,
    failedStatuses,
    pendingChecks,
    pendingStatuses,
  } = getFailedOrWaitingChecksAndStatuses(
    {
      checksConclusionRecord:
        reviewflowPrContext.reviewflowPr.checksConclusion || {},
      statusesConclusionRecord:
        reviewflowPrContext.reviewflowPr.statusesConclusion || {},
    },
    repoContext,
  );

  return {
    state: state === "pending" ? "in-progress" : state,
    isInProgress: state === "pending",
    isFailed: state === "failed",
    failedNames: [...failedChecks, ...failedStatuses],
    pendingNames: [...pendingChecks, ...pendingStatuses],
  };
}
