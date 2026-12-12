import type { PullRequestRef } from "@reviewflow/sdk";
import { firstRequestedReviews } from "@reviewflow/sdk";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { prefetchPullRequest } from "./prefetchPullRequest.ts";
import { boardQueryKey, readBoard } from "./reviewflowApi.ts";

const prefetchedCount = 2;

const whenIdle = (run: () => void): (() => void) => {
  if (typeof requestIdleCallback === "function") {
    const handle = requestIdleCallback(run);
    return () => {
      cancelIdleCallback(handle);
    };
  }
  const timer = setTimeout(run, 0);
  return () => {
    clearTimeout(timer);
  };
};

/**
 * Reads the first requested reviews of the board once it is shown and the
 * screen idle, one pull request after the other, so the board's own reads
 * never wait on them. Nothing new starts once the screen loses the focus.
 */
export const usePrefetchRequestedReviews = (): void => {
  const client = useQueryClient();
  const { data: board } = useQuery({
    queryKey: boardQueryKey,
    queryFn: () => readBoard(false),
    // the board screen reads it: this only follows its answers
    enabled: false,
  });
  // a string, so a board read listing the same pull requests restarts nothing
  const targetsKey = JSON.stringify(
    firstRequestedReviews(board?.board ?? null, prefetchedCount),
  );

  useFocusEffect(
    useCallback(() => {
      const targets = JSON.parse(targetsKey) as PullRequestRef[];
      if (targets.length === 0) return undefined;
      let stopped = false;
      const cancel = whenIdle(() => {
        (async () => {
          for (const ref of targets) {
            if (stopped) return;
            await prefetchPullRequest(client, ref);
          }
        })().catch(() => undefined);
      });
      return () => {
        stopped = true;
        cancel();
      };
    }, [client, targetsKey]),
  );
};
