import type { GetPrHeadingParams, PrHeading } from "@reviewflow/modules";
import { useEffect, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";

interface UsePullRequestReadOptions {
  /** false: nothing is read any more, what was read stays */
  isReading?: boolean;
}

/** `read` is a dependency of the effect reading the pull request: pass a stable one. */
export const usePullRequestRead = <PullRequest extends PrHeading>(
  prId: string | undefined,
  read: (params: GetPrHeadingParams) => Promise<PullRequest>,
  { isReading = true }: UsePullRequestReadOptions = {},
): LinkedPullRequestTarget<PullRequest> => {
  const isReady = useTransportClientIsReady();
  const [target, setTarget] = useState<LinkedPullRequestTarget<PullRequest>>({
    status: "loading",
  });

  useEffect(() => {
    if (!prId || !isReady || !isReading) return;
    let cancelled = false;
    read({ prId }).then(
      (pr) => {
        if (!cancelled) setTarget({ status: "loaded", pr });
      },
      (error: unknown) => {
        if (!cancelled) setTarget({ status: "failed", error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [isReading, isReady, prId, read]);

  return target;
};
