import type { PullRequestRef, ReviewflowBoardPr } from "@reviewflow/sdk";
import { Text, View, useHeldList } from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { formatDay } from "../services/groupByDay.ts";
import { BoardBucketSection } from "./bucket-section.tsx";
import type {
  BoardSection,
  BoardSectionHeading,
  HeldBoardSection,
} from "./heldBoard.ts";
import {
  boardRowKey,
  boardRowOf,
  boardRowPlacement,
  boardSectionHeadings,
  boardSectionRows,
  buildHeldBoardGroups,
  closedSectionGroupKey,
  extraSectionGroupKey,
  isSameBoardSectionHeading,
} from "./heldBoard.ts";
import type { BoardRowInfo } from "./pull-request-row.tsx";

/**
 * The incoming headings over the last one seen of each bucket the data source
 * no longer sends, so a bucket emptied while the board is held keeps its
 * heading over its ghosts.
 */
function useLastSeenHeadings(
  incoming: ReadonlyMap<string, BoardSectionHeading>,
): ReadonlyMap<string, BoardSectionHeading> {
  const [lastSeen, setLastSeen] = useState(incoming);
  const changed = [...incoming].some(([placement, heading]) => {
    const seen = lastSeen.get(placement);
    return seen === undefined || !isSameBoardSectionHeading(seen, heading);
  });
  const headings = new Map([...lastSeen, ...incoming]);
  if (changed) setLastSeen(headings);
  return headings;
}

interface HeldBoardViewProps {
  viewer: string | null;
  onOpenPullRequest: (ref: PullRequestRef) => void;
  renderRowExtra?: (row: BoardRowInfo) => ReactNode;
}

export interface BoardOpenViewProps extends HeldBoardViewProps {
  /** In render order: the groups' buckets, then the extra sections. */
  sections: readonly BoardSection[];
}

/**
 * The open pull requests as one held list across groups and buckets, since a
 * row changing bucket or column is the move a press must not land under.
 * Must render inside the board's `ListHoldScope`.
 */
export function BoardOpenView({
  sections,
  viewer,
  onOpenPullRequest,
  renderRowExtra,
}: BoardOpenViewProps): ReactNode {
  const entries = useHeldList({
    items: boardSectionRows(sections),
    keyOf: boardRowKey,
    placementOf: boardRowPlacement,
  });
  const headings = useLastSeenHeadings(boardSectionHeadings(sections));
  const groups = buildHeldBoardGroups(entries, headings);
  const bucketGroups = groups.filter(
    (group) => group.key !== extraSectionGroupKey,
  );
  const extraGroup = groups.find((group) => group.key === extraSectionGroupKey);

  const renderSection = (section: HeldBoardSection): ReactNode => (
    <BoardBucketSection
      key={section.placement}
      bucketKey={section.bucketKey}
      heading={section.heading}
      entries={section.entries}
      viewer={viewer}
      renderRowExtra={renderRowExtra}
      onOpenPullRequest={onOpenPullRequest}
    />
  );

  return (
    <View className="gap-xl">
      {bucketGroups.length === 0 ? null : (
        <View className="gap-xl lg:flex-row lg:items-start">
          {bucketGroups.map((group) => (
            <View key={group.key} className="gap-m lg:min-w-0 lg:flex-1">
              <Text
                role="heading"
                aria-level={2}
                className="font-heading-extrabold text-xl"
              >
                {group.title}
              </Text>
              <View className="gap-l">{group.sections.map(renderSection)}</View>
            </View>
          ))}
        </View>
      )}
      {extraGroup === undefined ? null : (
        <View className="gap-l">{extraGroup.sections.map(renderSection)}</View>
      )}
    </View>
  );
}

const closedRowKey = (row: BoardRowInfo): string => row.pr.id;

const closedRowDay = (row: BoardRowInfo): string => formatDay(row.pr.closedAt);

export interface BoardClosedViewProps extends HeldBoardViewProps {
  /** The closed pull requests read that pass the filters, most recently closed first. */
  prs: readonly ReviewflowBoardPr[];
  /** every match in reviewflow */
  total: number;
}

/**
 * The closed pull requests, each held under the day it was closed. Must render
 * inside the board's `ListHoldScope`.
 */
export function BoardClosedView({
  prs,
  total,
  viewer,
  onOpenPullRequest,
  renderRowExtra,
}: BoardClosedViewProps): ReactNode {
  const entries = useHeldList({
    items: prs.map((pr) =>
      boardRowOf(pr, closedSectionGroupKey, closedSectionGroupKey),
    ),
    keyOf: closedRowKey,
    placementOf: closedRowDay,
  });

  return (
    <BoardBucketSection
      placementHeadings
      bucketKey={closedSectionGroupKey}
      heading={{
        groupTitle: "",
        title: "Closed pull requests",
        total,
        loaded: prs.length,
      }}
      entries={entries}
      viewer={viewer}
      renderRowExtra={renderRowExtra}
      onOpenPullRequest={onOpenPullRequest}
    />
  );
}
