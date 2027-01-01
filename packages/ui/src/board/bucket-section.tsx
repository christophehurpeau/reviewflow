import type { PullRequestRef } from "@reviewflow/sdk";
import { declineReviewUrl } from "@reviewflow/sdk";
import type { Accent, HeldEntry, SVGIconElement } from "alouette";
import { HeldListItem, SectionTitle, Text, View } from "alouette";
import { ArrowsClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowsClockwise";
import { ChatCircleTextRegularIcon } from "alouette-icons/phosphor-icons/ChatCircleText";
import { EyeRegularIcon } from "alouette-icons/phosphor-icons/Eye";
import { GitMergeRegularIcon } from "alouette-icons/phosphor-icons/GitMerge";
import { GitPullRequestRegularIcon } from "alouette-icons/phosphor-icons/GitPullRequest";
import { PencilSimpleLineRegularIcon } from "alouette-icons/phosphor-icons/PencilSimpleLine";
import { UserPlusRegularIcon } from "alouette-icons/phosphor-icons/UserPlus";
import { UsersRegularIcon } from "alouette-icons/phosphor-icons/Users";
import type { ReactNode } from "react";
import { useBoardDataSource } from "./dataSource.ts";
import type { BoardSectionHeading } from "./heldBoard.ts";
import { groupEntriesByPlacement } from "./heldBoard.ts";
import type { BoardRowInfo } from "./pull-request-row.tsx";
import { PullRequestRow } from "./pull-request-row.tsx";
import type { BoardConfirmedAction } from "./rowActions.ts";
import { selectBoardRowActions } from "./rowActions.ts";

/**
 * Glyphs and accents for the buckets reviewflow ships today, in the pull
 * request badge's colours where they mean the same thing. A bucket it adds
 * later gets the generic glyph and no accent — its title is still reviewflow's.
 */
const icons: Partial<Record<string, SVGIconElement>> = {
  "re-requested-reviews": <ArrowsClockwiseRegularIcon />,
  "requested-reviews": <EyeRegularIcon />,
  "ready-to-merge": <GitMergeRegularIcon />,
  "changes-requested": <ChatCircleTextRegularIcon />,
  "opened-missing-review-request": <UserPlusRegularIcon />,
  drafts: <PencilSimpleLineRegularIcon />,
  "waiting-for-review": <UsersRegularIcon />,
};

const accents: Partial<Record<string, Accent>> = {
  "re-requested-reviews": "warning",
  "requested-reviews": "warning",
  "ready-to-merge": "success",
  "changes-requested": "danger",
  "opened-missing-review-request": "warning",
  "waiting-for-review": "info",
};

/** Hands a row to the board, where the dialog outliving it opens. */
export type OnConfirmBoardAction = (
  action: BoardConfirmedAction,
  row: BoardRowInfo,
) => void;

export interface BoardBucketSectionProps {
  bucketKey: string;
  heading: BoardSectionHeading;
  /** The rows as `useHeldList` holds them: a ghost is the row as it was last seen. */
  entries: readonly HeldEntry<BoardRowInfo>[];
  viewer: string | null;
  /** with the `bucketKey` of the section the row was pressed in */
  onOpenPullRequest: (ref: PullRequestRef, bucketKey: string) => void;
  /** as `onOpenPullRequest`, on what changed since the viewer's last review */
  onReviewChanges?: (ref: PullRequestRef, bucketKey: string) => void;
  onConfirmAction?: OnConfirmBoardAction;
  renderRowExtra?: (row: BoardRowInfo) => ReactNode;
  /** Splits the rows under a heading per placement, in their order: the closed view places each row under its day. */
  placementHeadings?: boolean;
}

/**
 * One reviewflow bucket on the screen ground: its title, its rows, and its size
 * in reviewflow when the pages read stop short of it.
 */
export function BoardBucketSection({
  bucketKey,
  heading,
  entries,
  viewer,
  onOpenPullRequest,
  onReviewChanges,
  onConfirmAction,
  renderRowExtra,
  placementHeadings = false,
}: BoardBucketSectionProps): ReactNode {
  const { startReview, useReviewflowStatus, useStartedReviews } =
    useBoardDataSource();
  const startedReviews = useStartedReviews();
  const reviewflowUrl = useReviewflowStatus().value?.url ?? null;
  const openPullRequest = (ref: PullRequestRef): void => {
    onOpenPullRequest(ref, bucketKey);
  };
  // once started on GitHub: a refusal stays on the row, next to its button
  const startReviewAndOpen = async (ref: PullRequestRef): Promise<void> => {
    await startReview(ref);
    openPullRequest(ref);
  };

  const renderEntry = (entry: HeldEntry<BoardRowInfo>): ReactNode => {
    const row = entry.item;
    const { pr } = row;
    const { main, canDecline } = selectBoardRowActions(pr, bucketKey);
    const confirm = (action: BoardConfirmedAction): (() => void) | undefined =>
      main === action && onConfirmAction !== undefined
        ? () => {
            onConfirmAction(action, row);
          }
        : undefined;
    const isStarted = startedReviews.some(
      ({ ownerRepo, number }) =>
        ownerRepo === pr.ownerRepo && number === pr.number,
    );
    return (
      <HeldListItem key={entry.key} entry={entry}>
        <PullRequestRow
          row={row}
          viewer={viewer}
          renderRowExtra={renderRowExtra}
          declineHref={
            canDecline && reviewflowUrl !== null
              ? declineReviewUrl(reviewflowUrl, pr.id)
              : null
          }
          onOpenPullRequest={openPullRequest}
          onStartReview={
            main === "startReview" && !isStarted
              ? startReviewAndOpen
              : undefined
          }
          onReviewChanges={
            main === "reviewChanges" && onReviewChanges !== undefined
              ? (ref) => {
                  onReviewChanges(ref, bucketKey);
                }
              : undefined
          }
          onMerge={confirm("merge")}
          onRequestReview={confirm("requestReview")}
        />
      </HeldListItem>
    );
  };

  return (
    <View className="gap-xs">
      <SectionTitle
        level={3}
        icon={heading.icon ?? icons[bucketKey] ?? <GitPullRequestRegularIcon />}
        accent={heading.accent ?? accents[bucketKey]}
      >
        {heading.title}
      </SectionTitle>
      {placementHeadings ? (
        <View className="gap-m">
          {groupEntriesByPlacement(entries).map(
            ({ placement, entries: ofPlacement }) => (
              <View key={placement} className="gap-xs">
                <Text className="text-xs font-body-bold text-muted">
                  {placement}
                </Text>
                {ofPlacement.map(renderEntry)}
              </View>
            ),
          )}
        </View>
      ) : (
        <View className="gap-xs">{entries.map(renderEntry)}</View>
      )}
      {heading.total > heading.loaded ? (
        <Text className="text-sm text-muted">
          {`Showing ${String(heading.loaded)} of ${String(heading.total)}`}
        </Text>
      ) : null}
    </View>
  );
}
