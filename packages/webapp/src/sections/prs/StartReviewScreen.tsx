import type { PrHeading } from "@reviewflow/modules";
import { ActionButton, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

interface StartReviewScreenProps {
  target: LinkedPullRequestTarget<PrHeading>;
  /** must reject on failure: ActionButton renders the message itself */
  onStartReview: () => Promise<void>;
}

/** Starting a review posts a review as the user on github. */
export function StartReviewScreen({
  target,
  onStartReview,
}: StartReviewScreenProps): ReactNode {
  return (
    <LinkedPullRequestScreen
      target={target}
      failedTitle="Could not start the review"
    >
      {(pr) => (
        <>
          <Text className="font-heading-extrabold text-2xl">
            Start the review
          </Text>
          <View className="gap-xs">
            <Text className="font-mono text-muted">
              {`${pr.orgLogin}/${pr.repoName}#${String(pr.number)}`}
            </Text>
            <Text className="font-body-bold text-lg">{pr.title}</Text>
          </View>
          <Text className="font-body text-muted">
            Posts a comment saying you started the review, asks for your review
            again, then opens the pull request.
          </Text>
          <View className="flex-row">
            <ActionButton
              expectedDurationMs={1000}
              text="Start the review"
              errorToMessage={errorToMessage}
              disabledReason={
                pr.isClosed ? "This pull request is closed" : null
              }
              onPress={onStartReview}
            />
          </View>
        </>
      )}
    </LinkedPullRequestScreen>
  );
}
