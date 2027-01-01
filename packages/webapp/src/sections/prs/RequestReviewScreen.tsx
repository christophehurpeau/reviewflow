import { ActionErrorMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";
import type {
  PullRequestToRequestReview,
  RequestReviewActions,
} from "./RequestReviewDetails.tsx";
import {
  RequestReviewDetails,
  RequestReviewStepButton,
} from "./RequestReviewDetails.tsx";
import { useConfirmEdit } from "./useConfirmEdit.ts";

interface RequestReviewScreenProps extends RequestReviewActions {
  target: LinkedPullRequestTarget<PullRequestToRequestReview>;
}

export function RequestReviewScreen({
  target,
  onConfirm,
  onOpenPullRequest,
}: RequestReviewScreenProps): ReactNode {
  const confirm = useConfirmEdit(target, onConfirm);

  return (
    <LinkedPullRequestScreen target={target}>
      {(pr) => (
        <>
          <Text className="font-heading-extrabold text-2xl">{pr.title}</Text>
          <RequestReviewDetails pr={pr} />
          <View className="flex-row">
            <RequestReviewStepButton
              step={pr.step}
              confirm={confirm}
              onOpenPullRequest={onOpenPullRequest}
            />
          </View>
          <ActionErrorMessage
            action={confirm}
            errorToMessage={errorToMessage}
          />
        </>
      )}
    </LinkedPullRequestScreen>
  );
}
