import { Button } from "alouette";
import type { ReactNode } from "react";
import type { PullRequestActionDialogProps } from "./pull-request-dialog.tsx";
import { PullRequestDialog } from "./pull-request-dialog.tsx";
import type {
  PullRequestToRequestReview,
  RequestReviewActions,
} from "./request-review-details.tsx";
import {
  RequestReviewDetails,
  RequestReviewStepButton,
} from "./request-review-details.tsx";
import type { PullRequestTarget } from "./use-confirm-edit.ts";
import { useConfirmEdit } from "./use-confirm-edit.ts";
import { useReviewRequest } from "./use-review-request.ts";

interface RequestReviewDialogContentProps extends RequestReviewActions {
  title: string;
  target: PullRequestTarget<PullRequestToRequestReview>;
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
  dataSource,
  onDone,
  ...props
}: PullRequestActionDialogProps): ReactNode {
  const request = useReviewRequest(pr, {
    dataSource,
    onDone: (edit) => {
      onDone({
        kind: "requestReview",
        logins: edit.kind === "reviewers" ? edit.add : [],
      });
    },
  });

  return (
    <RequestReviewDialogContent {...props} {...request} title={pr.title} />
  );
}
