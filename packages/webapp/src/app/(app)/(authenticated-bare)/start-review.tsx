import {
  defaultOpenPullRequestsIn,
  externalPullRequestUrl,
} from "@reviewflow/modules";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useResource, useTransportClientIsReady } from "react-liwi";
import type { StartReviewTarget } from "#/sections/prs/StartReviewScreen.tsx";
import { StartReviewScreen } from "#/sections/prs/StartReviewScreen.tsx";
import { pullRequestHref } from "#/sections/pull-request/pullRequestHref.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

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
  const router = useRouter();
  const { prId } = useLocalSearchParams<{ prId?: string }>();
  const { prsService, usersService } = useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, {}, []);
  // failing to read the choice must not prevent the review
  const isChoiceKnown = me.fetched || me.initialError;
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
      target={(() => {
        if (!prId) return missingPrId;
        if (loadedTarget.status === "loaded" && !isChoiceKnown) {
          return { status: "loading" };
        }
        return loadedTarget;
      })()}
      onStartReview={async () => {
        if (!prId || loadedTarget.status !== "loaded") return;
        await prsService.operations.startReview({ prId });
        const { pr } = loadedTarget;
        const place = me.data?.openPullRequestsIn ?? defaultOpenPullRequestsIn;
        // replaced rather than pushed: going back lands before this page
        if (place === "webapp") {
          router.replace(pullRequestHref(pr, { tab: "review" }));
        } else {
          globalThis.location.replace(
            externalPullRequestUrl(place, pr, "review"),
          );
        }
      }}
    />
  );
}
