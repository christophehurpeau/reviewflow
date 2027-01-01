import type { PullRequestDetail, PullRequestEdit } from "@reviewflow/sdk";
import { Button, InfoMessage, Text } from "alouette";
import type { ActionHandle } from "alouette";
import type { ReactNode } from "react";
import type { RequestReviewStep } from "./request-review-step.ts";

export interface PullRequestToRequestReview extends Pick<
  PullRequestDetail,
  "number" | "ownerRepo" | "title"
> {
  step: RequestReviewStep;
}

export interface RequestReviewActions {
  /** must reject on failure, whose message is shown under the button */
  onConfirm: (edit: PullRequestEdit) => Promise<void>;
  onOpenPullRequest: () => void;
}

interface RequestReviewDetailsProps {
  pr: PullRequestToRequestReview;
  /** `flat` inside a raised surface, as a dialog is */
  messageVariant?: "flat";
}

/** Who is asked again; the pull request's title is the caller's. */
export function RequestReviewDetails({
  pr: { ownerRepo, number, step },
  messageVariant,
}: RequestReviewDetailsProps): ReactNode {
  return (
    <>
      <Text className="font-mono text-muted">
        {`${ownerRepo}#${String(number)}`}
      </Text>
      {step.kind === "refused" ? (
        <InfoMessage variant={messageVariant}>{step.reason}</InfoMessage>
      ) : (
        <Text className="text-muted">
          {`A new review will be requested from ${step.logins.map((login) => `@${login}`).join(", ")}.`}
        </Text>
      )}
    </>
  );
}

interface RequestReviewStepButtonProps extends Pick<
  RequestReviewActions,
  "onOpenPullRequest"
> {
  step: RequestReviewStep;
  /** from `useConfirmEdit` */
  confirm: ActionHandle;
}

/** Asking for a review acts as the user on github, so it waits for their press. */
export function RequestReviewStepButton({
  step,
  confirm,
  onOpenPullRequest,
}: RequestReviewStepButtonProps): ReactNode {
  return step.kind === "refused" ? (
    <Button
      text="Open the pull request"
      accent="neutral"
      onPress={onOpenPullRequest}
    />
  ) : (
    <Button text="Re-request review" action={confirm} />
  );
}
