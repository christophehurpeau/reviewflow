import type { ReviewDecline } from "@reviewflow/modules";
import { Button } from "alouette";
import type { ReactNode } from "react";
import type { DeclineReviewActions } from "./DeclineReviewDetails.tsx";
import {
  DeclineReviewDetails,
  DeclineReviewForm,
  DeclineReviewStepButton,
  declineErrorToMessage,
} from "./DeclineReviewDetails.tsx";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { RowDialogProps } from "./PullRequestDialog.tsx";
import { PullRequestDialog } from "./PullRequestDialog.tsx";
import { useReviewDecline } from "./useReviewDecline.ts";

interface DeclineReviewDialogContentProps
  extends DeclineReviewActions, Omit<RowDialogProps, "pr"> {
  title: string;
  target: LinkedPullRequestTarget<ReviewDecline>;
}

/** Everything but where its data comes from, which a story replaces. */
export function DeclineReviewDialogContent({
  title,
  target,
  visible,
  onClose,
  onDecline,
  onOpenPullRequest,
}: DeclineReviewDialogContentProps): ReactNode {
  return (
    <DeclineReviewForm
      state={target.status === "loaded" ? target.pr.state : undefined}
      render={({ control, confirm }) => (
        <PullRequestDialog
          title={title}
          target={target}
          visible={visible}
          confirm={confirm}
          confirmErrorToMessage={declineErrorToMessage}
          loadingButton={<Button disabled text="Decline review" />}
          renderDetails={(pr) => (
            <DeclineReviewDetails
              pr={pr}
              control={control}
              messageVariant="flat"
            />
          )}
          renderButton={(pr) => (
            <DeclineReviewStepButton
              state={pr.state}
              confirm={confirm}
              onOpenPullRequest={onOpenPullRequest}
            />
          )}
          onClose={onClose}
        />
      )}
      onDecline={onDecline}
    />
  );
}

export function DeclineReviewDialog({
  pr,
  ...props
}: RowDialogProps): ReactNode {
  const decline = useReviewDecline(pr._id, {
    onDone: props.onClose,
    // closed, it stays mounted to fade out
    isReading: props.visible,
  });

  return (
    <DeclineReviewDialogContent {...props} {...decline} title={pr.title} />
  );
}
