import type { PullRequestAddress } from "@reviewflow/modules";
import { requestReviewStep } from "@reviewflow/ui";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type {
  PullRequestToRequestReview,
  RequestReviewActions,
} from "./RequestReviewDetails.tsx";
import type { UsePullRequestToConfirmOptions } from "./usePullRequestToConfirm.ts";
import { usePullRequestToConfirm } from "./usePullRequestToConfirm.ts";

interface ReviewRequest extends Pick<RequestReviewActions, "onConfirm"> {
  target: LinkedPullRequestTarget<PullRequestToRequestReview>;
}

/** Who can be asked again for their review, read from GitHub. */
export const useReviewRequest = (
  pr: PullRequestAddress,
  options: UsePullRequestToConfirmOptions,
): ReviewRequest => {
  const { detail, detailError, onConfirm } = usePullRequestToConfirm(
    pr,
    options,
  );

  const target = ((): LinkedPullRequestTarget<PullRequestToRequestReview> => {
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
