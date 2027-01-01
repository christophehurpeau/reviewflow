import type { MyPrsList, PrSummary } from "@reviewflow/modules";
import type { ReactNode } from "react";
import { useState } from "react";
import { forgetPullRequest } from "#/sections/pull-request/pullRequestQueries.ts";
import { MergeDialog } from "./MergeDialog.tsx";

interface OpenedDialog {
  /** kept while the dialog is open, whatever becomes of its row */
  pr: PrSummary;
  bucket: MyPrsList;
  /** kept on close, for the dialog to fade out */
  visible: boolean;
  openedCount: number;
}

interface MergeDialogOfList {
  /** to render above the lists: the row can leave while it is open */
  dialog: ReactNode;
  openDialog: (pr: PrSummary, bucket: MyPrsList) => void;
}

/** The dialog confirming a row's merge: opened, it reads the pull request from GitHub. */
export const useMergeDialog = (
  onOpenPullRequest: (pr: PrSummary, bucket: MyPrsList) => void,
): MergeDialogOfList => {
  const [opened, setOpened] = useState<OpenedDialog | null>(null);
  const close = (): void => {
    setOpened((current) => current && { ...current, visible: false });
  };

  return {
    dialog:
      opened === null ? null : (
        <MergeDialog
          key={opened.openedCount}
          pr={opened.pr}
          visible={opened.visible}
          onClose={close}
          onOpenPullRequest={() => {
            close();
            onOpenPullRequest(opened.pr, opened.bucket);
          }}
        />
      ),
    openDialog: (pr, bucket) => {
      // read anew at each opening: the last one may be why it changed
      forgetPullRequest({
        ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
        number: pr.number,
      });
      setOpened((current) => ({
        pr,
        bucket,
        visible: true,
        openedCount: (current?.openedCount ?? 0) + 1,
      }));
    },
  };
};
