import { Button } from "alouette";
import type { ReactNode } from "react";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { MergeActions, PullRequestToMerge } from "./MergeDetails.tsx";
import { MergeDetails, MergeStepButton } from "./MergeDetails.tsx";
import type { RowDialogProps } from "./PullRequestDialog.tsx";
import { PullRequestDialog } from "./PullRequestDialog.tsx";
import { useConfirmEdit } from "./useConfirmEdit.ts";
import { usePullRequestMerge } from "./usePullRequestMerge.ts";

interface MergeDialogContentProps extends MergeActions {
  title: string;
  target: LinkedPullRequestTarget<PullRequestToMerge>;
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

export function MergeDialog({ pr, ...props }: RowDialogProps): ReactNode {
  const merge = usePullRequestMerge(pr, {
    onDone: props.onClose,
    shownHeadSha: pr.headSha,
    // closed, it stays mounted to fade out
    isReading: props.visible,
  });

  return <MergeDialogContent {...props} {...merge} title={pr.title} />;
}
