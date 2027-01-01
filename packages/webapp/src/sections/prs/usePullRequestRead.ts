import type { GetPrHeadingParams, PrHeading } from "@reviewflow/modules";
import type { PullRequestTarget } from "@reviewflow/ui";
import { useEffect, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";

interface UsePullRequestReadOptions {
  /** false: nothing is read any more, what was read stays */
  isReading?: boolean;
}

/** `read` is a dependency of the effect reading the pull request: pass a stable one. */
export const usePullRequestRead = <PullRequest extends PrHeading>(
  prId: string | undefined,
  read: (params: GetPrHeadingParams) => Promise<PullRequest>,
  { isReading = true }: UsePullRequestReadOptions = {},
): PullRequestTarget<PullRequest> => {
  const isReady = useTransportClientIsReady();
  const [target, setTarget] = useState<PullRequestTarget<PullRequest>>({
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
