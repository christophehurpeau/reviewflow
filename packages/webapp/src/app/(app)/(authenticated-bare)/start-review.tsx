import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";
import type { StartReviewTarget } from "#/sections/prs/StartReviewScreen.tsx";
import { StartReviewScreen } from "#/sections/prs/StartReviewScreen.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/** web only, as the pull request links of the prs screen are */
const leaveFor = (url: string): void => {
  globalThis.location.replace(url);
};

const missingPrId: StartReviewTarget = {
  status: "failed",
  error: new Error("This link carries no pull request"),
};

/**
 * The slack home has no way to act as the reviewer — their github token lives in
 * this app's session and nowhere else — so its "Start the review" link lands
 * here, where the reviewer confirms, then goes on to the pull request.
 */
export default function StartReviewPage(): ReactNode {
  const { prId } = useLocalSearchParams<{ prId?: string }>();
  const { prsService } = useReviewflowServices();
  const isReady = useTransportClientIsReady();
  const [loadedTarget, setLoadedTarget] = useState<StartReviewTarget>({
    status: "loading",
  });

  useEffect(() => {
    if (!prId || !isReady) return;
    let cancelled = false;
    prsService.operations.getPrHeading({ prId }).then(
      (pr) => {
        if (!cancelled) setLoadedTarget({ status: "loaded", pr });
      },
      (error: unknown) => {
        if (!cancelled) setLoadedTarget({ status: "failed", error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [isReady, prId, prsService]);

  return (
    <StartReviewScreen
      target={prId ? loadedTarget : missingPrId}
      onStartReview={async () => {
        if (!prId) return;
        const { prUrl } = await prsService.operations.startReview({ prId });
        // replaced rather than pushed: going back lands before this page
        leaveFor(prUrl);
      }}
    />
  );
}
