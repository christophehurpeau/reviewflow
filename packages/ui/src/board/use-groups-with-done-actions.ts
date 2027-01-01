import type {
  DoneActionsList,
  ReviewflowBoardGroup,
  ReviewflowBoardPr,
} from "@reviewflow/sdk";
import { useApplyDoneActions } from "../services/useDoneActions.ts";
import { applyBoardDoneAction } from "./boardDoneActions.ts";

/** the board is read whole, whatever its filters */
export const boardDoneActionsScope = "board";

const listOf = (
  bucketKey: string,
  rows: readonly ReviewflowBoardPr[] | undefined,
): DoneActionsList<ReviewflowBoardPr> => ({
  rows,
  prIdOf: ({ id }) => id,
  apply: (pr, action) => applyBoardDoneAction(pr, bucketKey, action),
});

const unread = [listOf("", undefined)];

/** The board's buckets, less what the viewer just did; undefined while it is not read. */
export const useGroupsWithDoneActions = (
  groups: readonly ReviewflowBoardGroup[] | undefined,
): ReviewflowBoardGroup[] | undefined => {
  const applyTo = useApplyDoneActions(
    groups?.flatMap(({ buckets }) =>
      buckets.map(({ key, prs }) => listOf(key, prs)),
    ) ?? unread,
    boardDoneActionsScope,
  );

  return groups?.map((group) => ({
    ...group,
    buckets: group.buckets.map((bucket) => {
      const prs = applyTo(listOf(bucket.key, bucket.prs));
      return {
        ...bucket,
        prs,
        total: bucket.total - (bucket.prs.length - prs.length),
      };
    }),
  }));
};
