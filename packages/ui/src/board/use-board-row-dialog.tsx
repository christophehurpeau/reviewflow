import type {
  PullRequestDoneAction,
  PullRequestRef,
  ReviewflowBoardPr,
} from "@reviewflow/sdk";
import type { ReactNode } from "react";
import { MergeDialog } from "../components/merge-dialog.tsx";
import type { PullRequestActionDialogProps } from "../components/pull-request-dialog.tsx";
import { RequestReviewDialog } from "../components/request-review-dialog.tsx";
import { useSubjectDialog } from "../components/use-subject-dialog.ts";
import type { BoardPullRequests } from "./dataSource.ts";
import type { BoardConfirmedAction } from "./rowActions.ts";

interface BoardRowDialogProps extends Omit<
  PullRequestActionDialogProps,
  "dataSource" | "pr"
> {
  action: BoardConfirmedAction;
  pr: ReviewflowBoardPr;
  pullRequests: BoardPullRequests;
}

function BoardRowDialog({
  action,
  pullRequests,
  ...props
}: BoardRowDialogProps): ReactNode {
  // closed, it stays mounted to fade out
  const dataSource = pullRequests.useDataSource({ isReading: props.visible });
  return action === "merge" ? (
    <MergeDialog {...props} dataSource={dataSource} />
  ) : (
    <RequestReviewDialog {...props} dataSource={dataSource} />
  );
}

interface DialogSubject {
  action: BoardConfirmedAction;
  pr: ReviewflowBoardPr;
  bucketKey: string;
}

interface BoardRowDialogState {
  /** to render above the lists: the row can leave while it is open */
  dialog: ReactNode;
  openDialog: (subject: DialogSubject) => void;
}

/** The dialog confirming a row's action: opened, it reads where the pull request stands. */
export const useBoardRowDialog = (
  pullRequests: BoardPullRequests | undefined,
  onOpenPullRequest: (ref: PullRequestRef, bucketKey: string) => void,
  /** once the action succeeded */
  onDone: (prId: string, action: PullRequestDoneAction) => void,
): BoardRowDialogState => {
  const { opened, open, close } = useSubjectDialog<DialogSubject>();

  return {
    dialog:
      opened === null || pullRequests === undefined ? null : (
        <BoardRowDialog
          key={opened.openedCount}
          action={opened.subject.action}
          pr={opened.subject.pr}
          visible={opened.visible}
          pullRequests={pullRequests}
          onClose={close}
          onDone={(action) => {
            close();
            onDone(opened.subject.pr.id, action);
          }}
          onOpenPullRequest={() => {
            const { pr, bucketKey } = opened.subject;
            close();
            onOpenPullRequest(
              { ownerRepo: pr.ownerRepo, number: pr.number },
              bucketKey,
            );
          }}
        />
      ),
    openDialog: (subject) => {
      // read anew at each opening: the last one may be why it changed
      pullRequests?.forget({
        ownerRepo: subject.pr.ownerRepo,
        number: subject.pr.number,
      });
      open(subject);
    },
  };
};
