import type {
  PullRequestDetailResponse,
  PullRequestEdit,
  PullRequestRef,
} from "@reviewflow/sdk";
import type { PullRequestDataSource } from "../dataSource.ts";

/** What an action is confirmed through: a source that reads nothing more once its dialog is closed. */
export type PullRequestConfirmDataSource = Pick<
  PullRequestDataSource,
  "edit" | "reload" | "usePart"
> &
  Required<Pick<PullRequestDataSource, "useReviewflowPr">>;

export interface UsePullRequestToConfirmOptions {
  dataSource: PullRequestConfirmDataSource;
  /** the edit is made */
  onDone: (edit: PullRequestEdit) => void;
}

interface PullRequestToConfirmRead {
  /** null until GitHub answered: reviewflow's copy, shown meanwhile by the page, decides nothing */
  detail: PullRequestDetailResponse | null;
  /** of the last read, which can fail after one that did not */
  detailError: string | null;
  onConfirm: (edit: PullRequestEdit) => Promise<void>;
}

/**
 * Reads a pull request and edits it, once confirmed: on GitHub, as the signed-in
 * user.
 */
export const usePullRequestToConfirm = (
  ref: PullRequestRef,
  { dataSource, onDone }: UsePullRequestToConfirmOptions,
): PullRequestToConfirmRead => {
  const { cached, value, error } = dataSource.usePart(ref, "detail");

  return {
    detail: cached ? null : value,
    detailError: error,
    onConfirm: async (edit) => {
      try {
        await dataSource.edit(ref, edit);
      } catch (error) {
        // a refusal usually means the state moved: what is shown follows
        await dataSource.reload(ref, ["detail"]);
        throw error;
      }
      onDone(edit);
      // for the pull request's page, which may hold these parts already
      await dataSource.reload(ref);
    },
  };
};
