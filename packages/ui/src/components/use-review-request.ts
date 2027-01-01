import type { PullRequestRef } from "@reviewflow/sdk";
import type {
  PullRequestToRequestReview,
  RequestReviewActions,
} from "./request-review-details.tsx";
import { requestReviewStep } from "./request-review-step.ts";
import type { PullRequestTarget } from "./use-confirm-edit.ts";
import type { UsePullRequestToConfirmOptions } from "./use-pull-request-to-confirm.ts";
import { usePullRequestToConfirm } from "./use-pull-request-to-confirm.ts";

interface ReviewRequest extends Pick<RequestReviewActions, "onConfirm"> {
  target: PullRequestTarget<PullRequestToRequestReview>;
}

/** Who can be asked again for their review, read from GitHub. */
export const useReviewRequest = (
  ref: PullRequestRef,
  options: UsePullRequestToConfirmOptions,
): ReviewRequest => {
  const { detail, detailError, onConfirm } = usePullRequestToConfirm(
    ref,
    options,
  );

  const target = ((): PullRequestTarget<PullRequestToRequestReview> => {
    if (detail === null) {
      return detailError === null
        ? { status: "loading" }
        : { status: "failed", error: detailError };
    }
    // a later read failing keeps what is shown, and what GitHub refused on it
    const { pullRequest, viewer } = detail;
    return {
      status: "loaded",
      pr: {
        ...pullRequest,
        step: requestReviewStep({ pullRequest, viewer }),
      },
    };
  })();

  return { target, onConfirm };
};
