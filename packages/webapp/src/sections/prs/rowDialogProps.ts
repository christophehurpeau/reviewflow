import type {
  PrDoneAction,
  PrSummary,
  PullRequestAddress,
} from "@reviewflow/modules";

/** What a dialog is given of the row it was opened from. */
export type RowPullRequest = PullRequestAddress &
  Pick<PrSummary, "_id" | "headSha" | "title">;

/** What the dialog of a row's action is given by the list. */
export interface RowDialogProps {
  /** as the row shows it */
  pr: RowPullRequest;
  visible: boolean;
  onClose: () => void;
  /** the action succeeded: closes too */
  onDone: (action: PrDoneAction) => void;
  onOpenPullRequest: () => void;
}
