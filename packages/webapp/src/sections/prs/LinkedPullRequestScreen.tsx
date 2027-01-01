import { ErrorMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";

export type LinkedPullRequestTarget<PullRequest> =
  | { status: "loading" }
  | { status: "failed"; error: unknown }
  | { status: "loaded"; pr: PullRequest };

interface LinkedPullRequestScreenProps<PullRequest> {
  target: LinkedPullRequestTarget<PullRequest>;
  failedTitle?: string;
  /** the confirmation: a link alone, which anyone can send, must not act */
  children: (pr: PullRequest) => ReactNode;
}

/**
 * A screen confirming one action on the pull request a slack link names.
 * Reached from that link only, so it carries no shell.
 */
export function LinkedPullRequestScreen<PullRequest>({
  target,
  failedTitle = "Could not read the pull request",
  children,
}: LinkedPullRequestScreenProps<PullRequest>): ReactNode {
  return (
    <View className="min-h-screen items-center justify-center bg-screen p-l">
      {target.status === "loading" ? (
        <View
          className="items-center gap-m"
          role="status"
          aria-label="Loading the pull request"
        >
          <View className="h-[10px] w-[240px] animate-pulse rounded-sm bg-lowered" />
          <Text className="font-body text-muted">
            Loading the pull request…
          </Text>
        </View>
      ) : (
        <View className="w-full max-w-[480px] gap-m">
          {target.status === "failed" ? (
            <>
              <Text className="font-heading-extrabold text-2xl">
                {failedTitle}
              </Text>
              <ErrorMessage>{errorToMessage(target.error)}</ErrorMessage>
            </>
          ) : (
            children(target.pr)
          )}
        </View>
      )}
    </View>
  );
}
