import type { ReviewDecline } from "@reviewflow/modules";
import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { DeclineReviewScreen } from "#/sections/prs/DeclineReviewScreen.tsx";
import { useLinkedPullRequestWith } from "#/sections/prs/useLinkedPullRequest.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/**
 * Where the "Decline" link of a review request's slack message lands: slack
 * cannot post the reason as the user, whose github token lives in this app's
 * session.
 */
export default function DeclineReviewPage(): ReactNode {
  const { prId } = useLocalSearchParams<{ prId?: string }>();
  const { prsService } = useReviewflowServices();
  const { target, leaveToPullRequest } = useLinkedPullRequestWith(
    prId,
    prsService.operations.getReviewDecline,
  );
  const [answer, setAnswer] = useState<ReviewDecline | null>(null);

  return (
    <DeclineReviewScreen
      target={answer ? { status: "loaded", pr: answer } : target}
      onDecline={async (reason) => {
        if (!prId) return;
        setAnswer(await prsService.operations.declineReview({ prId, reason }));
      }}
      onOpenPullRequest={leaveToPullRequest}
    />
  );
}
