import { parseBoardFilters, toBoardFilterParams } from "@reviewflow/sdk";
import type { BoardList } from "@reviewflow/ui";

/**
 * The board list in the pull request's url, its filters as one query string:
 * the board's own `repo` filter would collide with the pull request's `repo`.
 */
export interface BoardListParams {
  list?: string;
  listFilters?: string;
}

export const toBoardListParams = ({
  bucketKey,
  filters,
}: BoardList): BoardListParams => {
  const listFilters = new URLSearchParams(
    toBoardFilterParams(filters),
  ).toString();
  return listFilters === ""
    ? { list: bucketKey }
    : { list: bucketKey, listFilters };
};

export const parseBoardListParams = ({
  list,
  listFilters,
}: BoardListParams): BoardList | null => {
  if (!list) return null;
  return {
    bucketKey: list,
    filters: parseBoardFilters(
      Object.fromEntries(new URLSearchParams(listFilters ?? "")),
    ),
  };
};
