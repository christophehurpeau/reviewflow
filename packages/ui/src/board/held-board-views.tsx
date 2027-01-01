import type { PullRequestRef, ReviewflowBoardPr } from "@reviewflow/sdk";
import {
  HeldListItem,
  Text,
  View,
  WarningMessage,
  useHeldList,
} from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { formatDay } from "../services/groupByDay.ts";
import type { OnConfirmBoardAction } from "./bucket-section.tsx";
import { BoardBucketSection } from "./bucket-section.tsx";
import type {
  BoardSection,
  BoardSectionHeadings,
  HeldBoardSection,
} from "./heldBoard.ts";
import {
  areSameBoardSectionHeadings,
  boardRowKey,
  boardRowOf,
  boardRowPlacement,
  boardSectionHeadings,
  boardSectionRows,
  buildHeldBoardGroups,
  closedSectionGroupKey,
  extraSectionGroupKey,
  mergeBoardSectionHeadings,
} from "./heldBoard.ts";
import type { BoardRowInfo } from "./pull-request-row.tsx";

function useLastSeenHeadings(
  incoming: BoardSectionHeadings,
): BoardSectionHeadings {
  const [lastSeen, setLastSeen] = useState(incoming);
  const headings = mergeBoardSectionHeadings(lastSeen, incoming);
  if (!areSameBoardSectionHeadings(lastSeen, headings)) setLastSeen(headings);
  return headings;
}

const readErrorKey = (): string => "read-error";

export interface BoardReadErrorProps {
  message: string | null;
}

/**
 * The read error as a row of the held board. Standing above the buckets, it
 * pushes every row down when it arrives: held like them, it waits while a row
 * is about to be pressed, and its arrival is a move the scope guards presses
 * against. Must render inside the board's `ListHoldScope`.
 */
export function BoardReadError({ message }: BoardReadErrorProps): ReactNode {
  const entries = useHeldList({
    items: message === null ? [] : [message],
    keyOf: readErrorKey,
  });

  return entries.map((entry) => (
    <HeldListItem key={entry.key} entry={entry}>
      <WarningMessage>{entry.item}</WarningMessage>
    </HeldListItem>
  ));
}

interface HeldBoardViewProps {
  viewer: string | null;
  onOpenPullRequest: (ref: PullRequestRef, bucketKey: string) => void;
  renderRowExtra?: (row: BoardRowInfo) => ReactNode;
}

export interface BoardOpenViewProps extends HeldBoardViewProps {
  /** In render order: the groups' buckets, then the extra sections. */
  sections: readonly BoardSection[];
  onReviewChanges?: (ref: PullRequestRef, bucketKey: string) => void;
  onConfirmAction?: OnConfirmBoardAction;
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
  onReviewChanges,
  onConfirmAction,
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
      onReviewChanges={onReviewChanges}
      onConfirmAction={onConfirmAction}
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
