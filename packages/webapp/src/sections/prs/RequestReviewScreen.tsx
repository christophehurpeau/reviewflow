import type {
  PullRequestTarget,
  PullRequestToRequestReview,
  RequestReviewActions,
} from "@reviewflow/ui";
import {
  RequestReviewDetails,
  RequestReviewStepButton,
  useConfirmEdit,
} from "@reviewflow/ui";
import { ActionErrorMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

interface RequestReviewScreenProps extends RequestReviewActions {
  target: PullRequestTarget<PullRequestToRequestReview>;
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
