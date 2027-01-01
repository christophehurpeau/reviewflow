import type { PrRowDialogAction } from "@reviewflow/modules";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import {
  forgetPullRequest,
  queryClient,
} from "#/sections/pull-request/pullRequestQueries.ts";
import { DeclineReviewDialog } from "./DeclineReviewDialog.tsx";
import { MergeDialog } from "./MergeDialog.tsx";
import type { RowDialogProps, RowPullRequest } from "./PullRequestDialog.tsx";
import { RequestReviewDialog } from "./RequestReviewDialog.tsx";

const dialogs: Record<PrRowDialogAction, (props: RowDialogProps) => ReactNode> =
  {
    decline: DeclineReviewDialog,
    merge: MergeDialog,
    requestReview: RequestReviewDialog,
  };

interface OpenedDialog {
  action: PrRowDialogAction;
  /** kept while the dialog is open, whatever becomes of its row */
  pr: RowPullRequest;
  onOpenPullRequest: () => void;
  /** kept on close, for the dialog to fade out */
  visible: boolean;
  openedCount: number;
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
export const useRowDialog = (): RowDialog => {
  const [opened, setOpened] = useState<OpenedDialog | null>(null);
  const close = (): void => {
    setOpened((current) => current && { ...current, visible: false });
  };
  const Dialog = opened === null ? null : dialogs[opened.action];

  return {
    dialog:
      opened === null || Dialog === null ? null : (
        <QueryClientProvider client={queryClient}>
          <Dialog
            key={opened.openedCount}
            pr={opened.pr}
            visible={opened.visible}
            onClose={close}
            onOpenPullRequest={() => {
              close();
              opened.onOpenPullRequest();
            }}
          />
        </QueryClientProvider>
      ),
    openDialog: (action, pr, onOpenPullRequest) => {
      // read anew at each opening: the last one may be why it changed
      forgetPullRequest({
        ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
        number: pr.number,
      });
      setOpened((current) => ({
        action,
        pr,
        onOpenPullRequest,
        visible: true,
        openedCount: (current?.openedCount ?? 0) + 1,
      }));
    },
  };
};
