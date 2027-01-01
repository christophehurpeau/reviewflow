import { Button } from "alouette";
import type { ReactNode } from "react";
import type { MergeActions, PullRequestToMerge } from "./merge-details.tsx";
import { MergeDetails, MergeStepButton } from "./merge-details.tsx";
import type { PullRequestActionDialogProps } from "./pull-request-dialog.tsx";
import { PullRequestDialog } from "./pull-request-dialog.tsx";
import type { PullRequestTarget } from "./use-confirm-edit.ts";
import { useConfirmEdit } from "./use-confirm-edit.ts";
import { usePullRequestMerge } from "./use-pull-request-merge.ts";

interface MergeDialogContentProps extends MergeActions {
  title: string;
  target: PullRequestTarget<PullRequestToMerge>;
  visible: boolean;
  onClose: () => void;
}

/** Everything but where its data comes from, which a story replaces. */
export function MergeDialogContent({
  title,
  target,
  visible,
  onClose,
  onConfirm,
  ...actions
}: MergeDialogContentProps): ReactNode {
  const confirm = useConfirmEdit(target, onConfirm);

  return (
    <PullRequestDialog
      title={title}
      target={target}
      visible={visible}
      confirm={confirm}
      loadingButton={<Button disabled text="Merge" accent="success" />}
      renderDetails={(pr) => <MergeDetails pr={pr} messageVariant="flat" />}
      renderButton={(pr) => (
        <MergeStepButton {...actions} step={pr.step} confirm={confirm} />
      )}
      onClose={onClose}
    />
  );
}

export interface MergeDialogProps extends PullRequestActionDialogProps {
  pr: PullRequestActionDialogProps["pr"] & {
    /** the head the merge is asked for; null or absent: the first one read */
    headSha?: string | null;
  };
}

export function MergeDialog({
  pr,
  dataSource,
  onDone,
  ...props
}: MergeDialogProps): ReactNode {
  const merge = usePullRequestMerge(pr, {
    dataSource,
    onDone: ({ kind }) => {
      onDone({ kind: kind === "merge" ? "merge" : "enableAutoMerge" });
    },
    shownHeadSha: pr.headSha,
  });

  return <MergeDialogContent {...props} {...merge} title={pr.title} />;
}
