import type { PrHeading, ReviewDecline } from "@reviewflow/modules";
import { ActionErrorMessage, DecisionBar, Text, View } from "alouette";
import type { ReactNode } from "react";
import type { DeclineReviewActions } from "./DeclineReviewDetails.tsx";
import {
  DeclineReviewDetails,
  DeclineReviewForm,
  DeclineReviewStepButton,
  declineErrorToMessage,
} from "./DeclineReviewDetails.tsx";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

interface DeclineReviewScreenProps extends DeclineReviewActions {
  target: LinkedPullRequestTarget<ReviewDecline>;
  onOpenPullRequest: (pr: PrHeading) => void;
}

export function DeclineReviewScreen({
  target,
  onDecline,
  onOpenPullRequest,
}: DeclineReviewScreenProps): ReactNode {
  return (
    <DeclineReviewForm
      state={target.status === "loaded" ? target.pr.state : undefined}
      render={({ control, confirm }) => (
        <LinkedPullRequestScreen target={target}>
          {(pr) => {
            const openPullRequest = (): void => {
              onOpenPullRequest(pr);
            };
            const button = (
              <DeclineReviewStepButton
                state={pr.state}
                confirm={confirm}
                onOpenPullRequest={openPullRequest}
              />
            );
            return (
              <>
                <Text className="font-heading-extrabold text-2xl">
                  {pr.title}
                </Text>
                <DeclineReviewDetails pr={pr} control={control} />
                {pr.state === "requested-by-name" ||
                pr.state === "reason-posted" ? (
                  <DecisionBar
                    dismissText="Open the pull request"
                    primary={button}
                    onDismiss={openPullRequest}
                  />
                ) : (
                  <View className="flex-row">{button}</View>
                )}
                <ActionErrorMessage
                  action={confirm}
                  errorToMessage={declineErrorToMessage}
                />
              </>
            );
          }}
        </LinkedPullRequestScreen>
      )}
      onDecline={onDecline}
    />
  );
}
