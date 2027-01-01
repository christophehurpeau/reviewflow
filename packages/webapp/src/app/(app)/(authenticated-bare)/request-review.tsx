import { QueryClientProvider } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { LinkedPullRequestScreen } from "#/sections/prs/LinkedPullRequestScreen.tsx";
import { RequestReviewView } from "#/sections/prs/RequestReviewView.tsx";
import { useLinkedPullRequest } from "#/sections/prs/useLinkedPullRequest.ts";
import { queryClient } from "#/sections/pull-request/pullRequestQueries.ts";

/**
 * Where the "Re-request review" link of a changes request's slack message
 * lands: slack cannot act as the user, whose github token lives in this app's
 * session.
 */
export default function RequestReviewPage(): ReactNode {
  const { prId } = useLocalSearchParams<{ prId?: string }>();
  const { target, leaveToPullRequest } = useLinkedPullRequest(prId);

  return (
    <QueryClientProvider client={queryClient}>
      {target.status === "loaded" ? (
        <RequestReviewView
          pr={target.pr}
          onLeave={() => {
            leaveToPullRequest(target.pr);
          }}
        />
      ) : (
        <LinkedPullRequestScreen target={target}>
          {() => null}
        </LinkedPullRequestScreen>
      )}
    </QueryClientProvider>
  );
}
