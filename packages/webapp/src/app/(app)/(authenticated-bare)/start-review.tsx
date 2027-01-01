import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { StartReviewScreen } from "#/sections/prs/StartReviewScreen.tsx";
import { useLinkedPullRequest } from "#/sections/prs/useLinkedPullRequest.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/**
 * The slack home has no way to act as the reviewer — their github token lives in
 * this app's session and nowhere else — so its "Start the review" link lands
 * here, where the reviewer confirms, then goes on to the pull request.
 */
export default function StartReviewPage(): ReactNode {
  const { prId } = useLocalSearchParams<{ prId?: string }>();
  const { prsService } = useReviewflowServices();
  const { target, leaveToPullRequest } = useLinkedPullRequest(prId);

  return (
    <StartReviewScreen
      target={target}
      onStartReview={async () => {
        if (!prId || target.status !== "loaded") return;
        await prsService.operations.startReview({ prId });
        leaveToPullRequest(target.pr, "review");
      }}
    />
  );
}
