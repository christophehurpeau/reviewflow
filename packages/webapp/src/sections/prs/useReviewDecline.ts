import type { ReviewDecline } from "@reviewflow/modules";
import { useState } from "react";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import type { DeclineReviewActions } from "./DeclineReviewDetails.tsx";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { usePullRequestRead } from "./usePullRequestRead.ts";

interface UseReviewDeclineOptions {
  /** the review is no longer requested */
  onDone: () => void;
  /** false: nothing is read any more, what was read stays */
  isReading: boolean;
}

interface ReviewDeclineOfList extends DeclineReviewActions {
  target: LinkedPullRequestTarget<ReviewDecline>;
}

/** Whether the review asked from the user can be declined, as the server answers it. */
export const useReviewDecline = (
  prId: string,
  { onDone, isReading }: UseReviewDeclineOptions,
): ReviewDeclineOfList => {
  const { prsService } = useReviewflowServices();
  const target = usePullRequestRead(
    prId,
    prsService.operations.getReviewDecline,
    { isReading },
  );
  const [answer, setAnswer] = useState<ReviewDecline | null>(null);

  return {
    target: answer ? { status: "loaded", pr: answer } : target,
    onDecline: async (reason) => {
      const decline = await prsService.operations.declineReview({
        prId,
        reason,
      });
      if (decline.state === "declined") onDone();
      else setAnswer(decline);
    },
  };
};
