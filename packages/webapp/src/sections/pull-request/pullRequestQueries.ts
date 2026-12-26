import type { PullRequestRef } from "@reviewflow/sdk";
import { QueryClient } from "@tanstack/react-query";

export const pullRequestKey = ({ ownerRepo, number }: PullRequestRef) =>
  ["pullRequest", ownerRepo.toLowerCase(), number] as const;

export const createQueryClient = (): QueryClient =>
  new QueryClient({
    // a failure is shown by the screen as it happens; a refetch nobody asked for
    // would spend the user's GitHub quota
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
    },
  });

/**
 * Outlives the screen, so going back to a pull request shows it at once.
 * Signing in or out loads the page again, so it never serves another user.
 */
export const queryClient = createQueryClient();

/** For a change made on GitHub outside the screen: it reads everything again when opened. */
export const forgetPullRequest = (ref: PullRequestRef): void => {
  queryClient.removeQueries({ queryKey: pullRequestKey(ref) });
};
