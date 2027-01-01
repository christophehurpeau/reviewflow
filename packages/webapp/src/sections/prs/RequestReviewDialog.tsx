import { Button } from "alouette";
import type { ReactNode } from "react";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { RowDialogProps } from "./PullRequestDialog.tsx";
import { PullRequestDialog } from "./PullRequestDialog.tsx";
import type {
  PullRequestToRequestReview,
  RequestReviewActions,
} from "./RequestReviewDetails.tsx";
import {
  RequestReviewDetails,
  RequestReviewStepButton,
} from "./RequestReviewDetails.tsx";
import { useConfirmEdit } from "./useConfirmEdit.ts";
import { useReviewRequest } from "./useReviewRequest.ts";

interface RequestReviewDialogContentProps extends RequestReviewActions {
  title: string;
  target: LinkedPullRequestTarget<PullRequestToRequestReview>;
  visible: boolean;
  onClose: () => void;
}

/** Everything but where its data comes from, which a story replaces. */
export function RequestReviewDialogContent({
  title,
  target,
  visible,
  onClose,
  onConfirm,
  onOpenPullRequest,
}: RequestReviewDialogContentProps): ReactNode {
  const confirm = useConfirmEdit(target, onConfirm);

  return (
    <PullRequestDialog
      title={title}
      target={target}
      visible={visible}
      confirm={confirm}
      loadingButton={<Button disabled text="Re-request review" />}
      renderDetails={(pr) => (
        <RequestReviewDetails pr={pr} messageVariant="flat" />
      )}
      renderButton={(pr) => (
        <RequestReviewStepButton
          step={pr.step}
          confirm={confirm}
          onOpenPullRequest={onOpenPullRequest}
        />
      )}
      onClose={onClose}
    />
  );
}

export function RequestReviewDialog({
  pr,
  ...props
}: RowDialogProps): ReactNode {
  const request = useReviewRequest(pr, {
    onDone: props.onClose,
    // closed, it stays mounted to fade out
    isReading: props.visible,
  });

  return (
    <RequestReviewDialogContent {...props} {...request} title={pr.title} />
  );
}
