import type {
  BoardFilters,
  PullRequestRef,
  ReviewflowBoardPr,
  ReviewflowBoardResponse,
} from "@reviewflow/sdk";
import { matchesBoardFilters } from "@reviewflow/sdk";
import { IconButton, Text, View } from "alouette";
import { CaretLeftRegularIcon } from "alouette-icons/phosphor-icons/CaretLeft";
import { CaretRightRegularIcon } from "alouette-icons/phosphor-icons/CaretRight";
import type { ReactNode } from "react";
import { useState } from "react";
import { useBoardDataSource } from "./dataSource.ts";
import { closedSectionGroupKey } from "./heldBoard.ts";
import type { ListNeighbors } from "./listTrail.ts";
import { areSameRefLists, listNeighbors, mergeListTrail } from "./listTrail.ts";

/** The board list a pull request was opened from: one bucket, or the closed view, under the filters then applied. */
export interface BoardList {
  bucketKey: string;
  filters: BoardFilters;
}

export interface BoardListNavigation extends ListNeighbors {
  total: number;
}

const noRefs: readonly PullRequestRef[] = [];

const bucketPrs = (
  board: ReviewflowBoardResponse["board"] | undefined,
  bucketKey: string,
): readonly ReviewflowBoardPr[] =>
  board?.groups
    .flatMap((group) => group.buckets)
    .find((bucket) => bucket.key === bucketKey)?.prs ?? [];

/**
 * The pull requests around `current` in the list it was opened from, `live`
 * being what that list holds now. The pull requests that left the list while it
 * was watched (reviewed, merged) keep their place, so previous and next walk
 * the list as it was when the review started. `listKey` identifies the list
 * and its filters: another one starts over; null without a list.
 */
export const useListNavigation = (
  listKey: string | null,
  live: readonly PullRequestRef[],
  current: PullRequestRef,
): BoardListNavigation | null => {
  const [trail, setTrail] = useState({ listKey, refs: noRefs });
  const refs = mergeListTrail(
    trail.listKey === listKey ? trail.refs : noRefs,
    live,
  );
  if (trail.listKey !== listKey || !areSameRefLists(trail.refs, refs)) {
    setTrail({ listKey, refs });
  }

  if (listKey === null) return null;
  return { ...listNeighbors(refs, current), total: refs.length };
};

/**
 * {@link useListNavigation} over a board list, kept current by the
 * {@link BoardDataSource} of its provider.
 */
export const useBoardListNavigation = (
  list: BoardList | null,
  current: PullRequestRef,
): BoardListNavigation | null => {
  const source = useBoardDataSource();
  const board = source.useBoard();
  const closedList = list?.bucketKey === closedSectionGroupKey;
  const closed = source.useClosedPullRequests({
    account: list?.filters.account ?? null,
    enabled: closedList,
  });

  const livePrs = closedList
    ? (closed.value?.prs ?? [])
    : bucketPrs(board.value?.board, list?.bucketKey ?? "");
  const live = livePrs
    .filter((pr) => list !== null && matchesBoardFilters(pr, list.filters))
    .map(({ ownerRepo, number }) => ({ ownerRepo, number }));

  return useListNavigation(
    list === null ? null : JSON.stringify(list),
    live,
    current,
  );
};

const refLabel = ({ ownerRepo, number }: PullRequestRef): string =>
  `${ownerRepo}#${String(number)}`;

export interface PullRequestListNavigationProps {
  navigation: BoardListNavigation;
  onNavigate: (ref: PullRequestRef) => void;
}

/** Previous and next buttons over the list of {@link useListNavigation}, with the position in it. */
export function PullRequestListNavigation({
  navigation: { previous, next, position, total },
  onNavigate,
}: PullRequestListNavigationProps): ReactNode {
  if (total === 0) return null;

  return (
    <View className="flex-row items-center gap-xxs">
      {position === null ? null : (
        <Text className="text-xs text-muted">
          {`${String(position)} / ${String(total)}`}
        </Text>
      )}
      <IconButton
        icon={<CaretLeftRegularIcon />}
        size="sm"
        variant="soft"
        accent="neutral"
        aria-label={
          previous === null
            ? "Previous pull request"
            : `Previous pull request: ${refLabel(previous)}`
        }
        disabledReason={previous === null ? "First of the list" : null}
        onPress={() => {
          if (previous !== null) onNavigate(previous);
        }}
      />
      <IconButton
        icon={<CaretRightRegularIcon />}
        size="sm"
        variant="soft"
        accent="neutral"
        aria-label={
          next === null
            ? "Next pull request"
            : `Next pull request: ${refLabel(next)}`
        }
        disabledReason={next === null ? "Last of the list" : null}
        onPress={() => {
          if (next !== null) onNavigate(next);
        }}
      />
    </View>
  );
}
