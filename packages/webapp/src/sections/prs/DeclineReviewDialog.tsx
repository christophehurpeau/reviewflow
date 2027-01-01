import type { ReviewDecline } from "@reviewflow/modules";
import type { PullRequestTarget } from "@reviewflow/ui";
import { PullRequestDialog } from "@reviewflow/ui";
import { Button } from "alouette";
import type { ReactNode } from "react";
import type { DeclineReviewActions } from "./DeclineReviewDetails.tsx";
import {
  DeclineReviewDetails,
  DeclineReviewForm,
  DeclineReviewStepButton,
  declineErrorToMessage,
} from "./DeclineReviewDetails.tsx";
import type { RowDialogProps } from "./rowDialogProps.ts";
import { useReviewDecline } from "./useReviewDecline.ts";

interface DeclineReviewDialogContentProps
  extends DeclineReviewActions, Omit<RowDialogProps, "onDone" | "pr"> {
  title: string;
  target: PullRequestTarget<ReviewDecline>;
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
  onDone,
  ...props
}: RowDialogProps): ReactNode {
  const decline = useReviewDecline(pr._id, {
    onDone: () => {
      onDone({ kind: "decline" });
    },
    // closed, it stays mounted to fade out
    isReading: props.visible,
  });

  return (
    <DeclineReviewDialogContent {...props} {...decline} title={pr.title} />
  );
}
