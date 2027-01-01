import type { PullRequestDetail, PullRequestEdit } from "@reviewflow/sdk";
import type { RequestReviewStep } from "@reviewflow/ui";
import { ActionButton, Button, InfoMessage, Text, View } from "alouette";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { LinkedPullRequestScreen } from "./LinkedPullRequestScreen.tsx";

export interface PullRequestToRequestReview extends Pick<
  PullRequestDetail,
  "number" | "ownerRepo" | "title"
> {
  step: RequestReviewStep;
}

interface RequestReviewScreenProps {
  target: LinkedPullRequestTarget<PullRequestToRequestReview>;
  /** must reject on failure: ActionButton renders the message itself */
  onConfirm: (edit: PullRequestEdit) => Promise<void>;
  onOpenPullRequest: () => void;
}

interface RequestReviewStepActionProps extends Omit<
  RequestReviewScreenProps,
  "target"
> {
  step: RequestReviewStep;
}

function RequestReviewStepAction({
  step,
  onConfirm,
  onOpenPullRequest,
}: RequestReviewStepActionProps): ReactNode {
  if (step.kind === "refused") {
    return (
      <>
        <InfoMessage>{step.reason}</InfoMessage>
        <View className="flex-row">
          <Button
            text="Open the pull request"
            accent="neutral"
            onPress={onOpenPullRequest}
          />
        </View>
      </>
    );
  }

  return (
    <>
      <Text className="text-muted">
        {`A new review will be requested from ${step.logins.map((login) => `@${login}`).join(", ")}.`}
      </Text>
      <View className="flex-row">
        <ActionButton
          expectedDurationMs={1000}
          text="Re-request review"
          errorToMessage={errorToMessage}
          onPress={() => onConfirm(step.edit)}
        />
      </View>
    </>
  );
}

/** Asking for a review acts as the user on github, so it waits for their press. */
export function RequestReviewScreen({
  target,
  ...actions
}: RequestReviewScreenProps): ReactNode {
  return (
    <LinkedPullRequestScreen target={target}>
      {(pr) => (
        <>
          <View className="gap-xs">
            <Text className="font-heading-extrabold text-2xl">{pr.title}</Text>
            <Text className="font-mono text-muted">
              {`${pr.ownerRepo}#${String(pr.number)}`}
            </Text>
          </View>
          <RequestReviewStepAction {...actions} step={pr.step} />
        </>
      )}
    </LinkedPullRequestScreen>
  );
}
