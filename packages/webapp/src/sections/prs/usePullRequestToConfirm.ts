import type { PullRequestAddress } from "@reviewflow/modules";
import type {
  PullRequestDetailResponse,
  PullRequestEdit,
  PullRequestRef,
} from "@reviewflow/sdk";
import { useLinkedPullRequestDataSource } from "./useLinkedPullRequestDataSource.ts";

export interface UsePullRequestToConfirmOptions {
  /** the edit is made */
  onDone: () => void;
  /** false: nothing is read any more, what was read stays */
  isReading?: boolean;
}

interface PullRequestToConfirmRead {
  dataSource: ReturnType<typeof useLinkedPullRequestDataSource>;
  ref: PullRequestRef;
  /** null until GitHub answered: reviewflow's copy, shown meanwhile by the page, decides nothing */
  detail: PullRequestDetailResponse | null;
  /** of the last read, which can fail after one that did not */
  detailError: string | null;
  onConfirm: (edit: PullRequestEdit) => Promise<void>;
}

/**
 * Reads a pull request and edits it, once confirmed, through the pull request
 * page's data source: on GitHub, as the signed-in user. Holds only under the
 * `queryClient`'s provider.
 */
export const usePullRequestToConfirm = (
  { orgLogin, repoName, number }: PullRequestAddress,
  { onDone, isReading }: UsePullRequestToConfirmOptions,
): PullRequestToConfirmRead => {
  const dataSource = useLinkedPullRequestDataSource({ isReading });
  const ref = { ownerRepo: `${orgLogin}/${repoName}`, number };
  const { cached, value, error } = dataSource.usePart(ref, "detail");

  return {
    dataSource,
    ref,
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
      onDone();
      // for the pull request's page, which may hold these parts already
      await dataSource.reload(ref);
    },
  };
};
