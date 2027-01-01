import type { PrDoneAction, PrRowDialogAction } from "@reviewflow/modules";
import {
  MergeDialog,
  RequestReviewDialog,
  useSubjectDialog,
} from "@reviewflow/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  forgetPullRequest,
  queryClient,
} from "#/sections/pull-request/pullRequestQueries.ts";
import { DeclineReviewDialog } from "./DeclineReviewDialog.tsx";
import { pullRequestRefOf } from "./pullRequestRefOf.ts";
import type { RowDialogProps, RowPullRequest } from "./rowDialogProps.ts";
import { useLinkedPullRequestDataSource } from "./useLinkedPullRequestDataSource.ts";

function RowMergeDialog({ pr, onDone, ...props }: RowDialogProps): ReactNode {
  // closed, it stays mounted to fade out
  const dataSource = useLinkedPullRequestDataSource({
    isReading: props.visible,
  });
  const { title, headSha } = pr;
  return (
    <MergeDialog
      {...props}
      pr={{ ...pullRequestRefOf(pr), title, headSha }}
      dataSource={dataSource}
      onDone={({ kind }) => {
        onDone({ kind: kind === "merge" ? "merge" : "enableAutoMerge" });
      }}
    />
  );
}

function RowRequestReviewDialog({
  pr,
  onDone,
  ...props
}: RowDialogProps): ReactNode {
  // closed, it stays mounted to fade out
  const dataSource = useLinkedPullRequestDataSource({
    isReading: props.visible,
  });
  return (
    <RequestReviewDialog
      {...props}
      pr={{ ...pullRequestRefOf(pr), title: pr.title }}
      dataSource={dataSource}
      onDone={(edit) => {
        onDone({
          kind: "requestReview",
          logins: edit.kind === "reviewers" ? edit.add : [],
        });
      }}
    />
  );
}

const dialogs: Record<PrRowDialogAction, (props: RowDialogProps) => ReactNode> =
  {
    decline: DeclineReviewDialog,
    merge: RowMergeDialog,
    requestReview: RowRequestReviewDialog,
  };

interface DialogSubject {
  action: PrRowDialogAction;
  pr: RowPullRequest;
  onOpenPullRequest: () => void;
}

interface RowDialog {
  /** to render above the lists: the row can leave while it is open */
  dialog: ReactNode;
  openDialog: (
    action: PrRowDialogAction,
    pr: RowPullRequest,
    /** as the row itself does */
    onOpenPullRequest: () => void,
  ) => void;
}

/** The dialog confirming a row's action: opened, it reads where the pull request stands. */
export const useRowDialog = (
  /** once the action succeeded */
  onDone: (prId: string, action: PrDoneAction) => void,
): RowDialog => {
  const { opened, open, close } = useSubjectDialog<DialogSubject>();
  const Dialog = opened === null ? null : dialogs[opened.subject.action];

  return {
    dialog:
      opened === null || Dialog === null ? null : (
        <QueryClientProvider client={queryClient}>
          <Dialog
            key={opened.openedCount}
            pr={opened.subject.pr}
            visible={opened.visible}
            onClose={close}
            onDone={(action) => {
              close();
              onDone(opened.subject.pr._id, action);
            }}
            onOpenPullRequest={() => {
              close();
              opened.subject.onOpenPullRequest();
            }}
          />
        </QueryClientProvider>
      ),
    openDialog: (action, pr, onOpenPullRequest) => {
      // read anew at each opening: the last one may be why it changed
      forgetPullRequest(pullRequestRefOf(pr));
      open({ action, pr, onOpenPullRequest });
    },
  };
};
