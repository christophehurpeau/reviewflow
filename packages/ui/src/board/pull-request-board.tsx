import type {
  BoardFilters,
  PullRequestRef,
  ReviewflowBoardPr,
} from "@reviewflow/sdk";
import {
  buildBoardFilterOptions,
  defaultBoardFilters,
  hasActiveBoardFilters,
  matchesBoardFilters,
} from "@reviewflow/sdk";
import type { Accent, SVGIconElement } from "alouette";
import {
  EmptyState,
  IconButton,
  ListHoldScope,
  Text,
  View,
  WarningMessage,
} from "alouette";
import { ArrowsClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowsClockwise";
import { ConfettiRegularIcon } from "alouette-icons/phosphor-icons/Confetti";
import { FunnelRegularIcon } from "alouette-icons/phosphor-icons/Funnel";
import { PlugsRegularIcon } from "alouette-icons/phosphor-icons/Plugs";
import { TrayRegularIcon } from "alouette-icons/phosphor-icons/Tray";
import type { ReactNode } from "react";
import { useState } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";
import { formatDataAge } from "../services/formatDataAge.ts";
import { useRecordDoneAction } from "../services/useDoneActions.ts";
import { BoardFiltersBar } from "./board-filters.tsx";
import { useBoardDataSource } from "./dataSource.ts";
import {
  BoardClosedView,
  BoardOpenView,
  BoardReadError,
} from "./held-board-views.tsx";
import type { BoardSection } from "./heldBoard.ts";
import { extraSectionGroupKey } from "./heldBoard.ts";
import type { BoardList } from "./pull-request-list-navigation.tsx";
import type { BoardRowInfo } from "./pull-request-row.tsx";
import { useBoardRowDialog } from "./use-board-row-dialog.tsx";
import {
  boardDoneActionsScope,
  useGroupsWithDoneActions,
} from "./use-groups-with-done-actions.ts";

/**
 * Pull requests the app lists under reviewflow's own buckets, in the board's
 * layout and row style: those no bucket carries, or all of them while no
 * reviewflow board is stored. A section without rows is not rendered.
 */
export interface PullRequestBoardExtraSection {
  /** Stable across renders; it is the `bucketKey` {@link BoardRowInfo} reports for the section's rows. */
  key: string;
  title: string;
  /**
   * Keep a row's object for as long as its pull request is unchanged: the
   * board tells that its rows changed by their identity, and applies rows
   * built anew on every render on every render.
   */
  rows: ReviewflowBoardPr[];
  /** The title's glyph; a generic pull request glyph without it. */
  icon?: SVGIconElement;
  /** The title's accent; none without it. */
  accent?: Accent;
}

/** The filters are the app's to keep, in its url for instance. */
export interface PullRequestBoardFiltering {
  value: BoardFilters;
  onChange: (filters: BoardFilters) => void;
}

export interface PullRequestBoardProps {
  /**
   * Pressing a row; the app routes to its pull request screen. `list` is
   * where the row was pressed, for `useBoardListNavigation` to walk it.
   */
  onOpenPullRequest: (ref: PullRequestRef, list: BoardList) => void;
  /**
   * Pressing Review changes, which the rows offer only with it; the app routes
   * to its pull request screen, on the Review tab with `openSinceLastReview`.
   */
  onReviewChanges?: (ref: PullRequestRef, list: BoardList) => void;
  /** Shown when no reviewflow token is configured: the app's "connect reviewflow" action. */
  renderConnect?: () => ReactNode;
  /** Extra content under each row's status line, for what an app knows that reviewflow does not. */
  renderRowExtra?: (row: BoardRowInfo) => ReactNode;
  /**
   * Sections rendered after reviewflow's buckets with the same rows, so
   * `renderRowExtra` and `onOpenPullRequest` apply to them. While any has rows,
   * the board shows them instead of its loading, "No board yet" and "Nothing to
   * review" states, so it also renders with no reviewflow board at all; the
   * "Connect reviewflow" prompt and a read error stay above them.
   */
  extraSections?: PullRequestBoardExtraSection[];
  /** Shows the filters and the closed view; without it, the board lists every open pull request. */
  filtering?: PullRequestBoardFiltering;
  /** The screen's own actions, at the end of the board's heading whatever the board's state. */
  actions?: ReactNode;
  /** What the refresh button says it does; `Refresh from reviewflow` by default. */
  refreshLabel?: string;
}

function BoardLoading(): ReactNode {
  return (
    <View role="status" aria-label="Loading pull requests" className="gap-xs">
      <View className="skeleton h-[22px] w-[200px]" />
      <View className="skeleton h-[86px]" />
      <View className="skeleton h-[86px]" />
      <View className="skeleton h-[86px]" />
    </View>
  );
}

/**
 * reviewflow's buckets as it sends them — order, titles, totals, a pull request
 * in two buckets shown in both — under their groups, side by side from `lg`.
 * Reads through the {@link BoardDataSource} of its provider and renders no
 * frame: the app's screen owns the page column and the scrolling.
 *
 * The rows are held still while the pointer is over them, while keyboard
 * focus or a touch is inside them, and while a menu opened from them is open
 * (alouette's `ListHoldScope`), so a press lands on the row aimed at: what the
 * data source sends meanwhile is announced by a notice and applied after.
 * Inside an app's own `ListHoldScope`, the board joins it.
 */
export function PullRequestBoard({
  onOpenPullRequest,
  onReviewChanges,
  renderConnect,
  renderRowExtra,
  extraSections,
  filtering,
  actions,
  refreshLabel = "Refresh from reviewflow",
}: PullRequestBoardProps): ReactNode {
  const source = useBoardDataSource();
  const board = source.useBoard();
  const status = source.useReviewflowStatus();
  const [refreshing, setRefreshing] = useState(false);

  // before the filters and the held rows: the counts and the empty states follow
  const boardGroups = useGroupsWithDoneActions(board.value?.board?.groups);

  const notConfigured = status.value?.configured === false;
  const data = board.value?.board ?? null;
  const filters = filtering?.value ?? defaultBoardFilters;
  const closedView = filters.state === "closed";
  const closed = source.useClosedPullRequests({
    account: filters.account,
    enabled: closedView && !notConfigured,
  });
  const busy = refreshing || board.reading || closed.reading;
  const readError = closedView ? closed.error : board.error;
  const filtersActive = hasActiveBoardFilters(filters);
  const matches = (pr: ReviewflowBoardPr): boolean =>
    matchesBoardFilters(pr, filters);

  const openPullRequest = (ref: PullRequestRef, bucketKey: string): void => {
    onOpenPullRequest(ref, { bucketKey, filters });
  };
  const { dialog, openDialog } = useBoardRowDialog(
    source.pullRequests,
    openPullRequest,
    useRecordDoneAction(boardDoneActionsScope),
  );

  const refresh = (): void => {
    setRefreshing(true);
    source.refresh().finally(() => {
      setRefreshing(false);
    });
  };

  const groups =
    boardGroups
      ?.map((group) => ({
        ...group,
        buckets: group.buckets
          .map((bucket) => ({ ...bucket, prs: bucket.prs.filter(matches) }))
          .filter((bucket) => bucket.prs.length > 0),
      }))
      .filter((group) => group.buckets.length > 0) ?? [];

  const extras = (extraSections ?? [])
    .map((section) => ({ ...section, rows: section.rows.filter(matches) }))
    .filter((section) => section.rows.length > 0);

  const loadedPrs = closedView
    ? (closed.value?.prs ?? [])
    : [
        ...(boardGroups?.flatMap((group) =>
          group.buckets.flatMap((bucket) => bucket.prs),
        ) ?? []),
        ...(extraSections ?? []).flatMap((section) => section.rows),
      ];

  const noMatch = (
    <EmptyState icon={<FunnelRegularIcon />} title="No match">
      No pull request matches these filters.
    </EmptyState>
  );

  const viewer = board.value?.viewer ?? null;
  const extraBoardSections: BoardSection[] = extras.map((section) => ({
    groupKey: extraSectionGroupKey,
    groupTitle: "",
    bucketKey: section.key,
    title: section.title,
    total: section.rows.length,
    prs: section.rows,
    icon: section.icon,
    accent: section.accent,
  }));
  const bucketBoardSections: BoardSection[] = groups.flatMap((group) =>
    group.buckets.map((bucket) => ({
      groupKey: group.key,
      groupTitle: group.title,
      bucketKey: bucket.key,
      title: bucket.title,
      total: bucket.total,
      prs: bucket.prs,
    })),
  );
  const renderOpenView = (sections: BoardSection[]): ReactNode =>
    sections.length === 0 ? null : (
      <BoardOpenView
        // The first board read takes the place of a skeleton: mounted anew, the
        // view shows it at once instead of announcing each row as an arrival
        // among the extra sections already on screen.
        key={data === null ? "extra-sections" : "board"}
        sections={sections}
        viewer={viewer}
        renderRowExtra={renderRowExtra}
        onOpenPullRequest={openPullRequest}
        onReviewChanges={
          onReviewChanges === undefined
            ? undefined
            : (ref, bucketKey) => {
                onReviewChanges(ref, { bucketKey, filters });
              }
        }
        onConfirmAction={
          source.pullRequests === undefined
            ? undefined
            : (action, { pr, bucketKey }) => {
                openDialog({ action, pr, bucketKey });
              }
        }
      />
    );

  // Which state shows is decided from what the data source sends, never from
  // the held rows: ghosts over "Nothing to review" would contradict it.
  const body = ((): ReactNode => {
    if (notConfigured) {
      return (
        <View className="gap-xl">
          <View className="items-center gap-m">
            <EmptyState icon={<PlugsRegularIcon />} title="Connect reviewflow">
              Your pull requests are listed here once a reviewflow token is
              saved.
            </EmptyState>
            {renderConnect?.()}
          </View>
          {renderOpenView(extraBoardSections)}
        </View>
      );
    }
    if (closedView) {
      if (closed.value === null) {
        return closed.error === null ? <BoardLoading /> : null;
      }
      const closedRows = closed.value.prs.filter(matches);
      if (closedRows.length === 0) {
        return filtersActive ? (
          noMatch
        ) : (
          <EmptyState
            icon={<TrayRegularIcon />}
            title="No closed pull requests"
          >
            The pull requests you created, are assigned to or reviewed are
            listed here once closed.
          </EmptyState>
        );
      }
      return (
        <BoardClosedView
          prs={closedRows}
          total={closed.value.total}
          viewer={closed.value.viewer}
          renderRowExtra={renderRowExtra}
          onOpenPullRequest={openPullRequest}
        />
      );
    }
    const openSections = [...bucketBoardSections, ...extraBoardSections];
    if (extras.length > 0 && groups.length === 0) {
      return renderOpenView(openSections);
    }
    if (board.value === null) {
      if (board.error !== null) return null;
      return <BoardLoading />;
    }
    if (data === null) {
      return (
        <EmptyState icon={<TrayRegularIcon />} title="No board yet">
          reviewflow has not been read yet: refresh to read it.
        </EmptyState>
      );
    }
    if (groups.length === 0) {
      if (filtersActive) return noMatch;
      return (
        <EmptyState icon={<ConfettiRegularIcon />} title="Nothing to review">
          Nothing is waiting for you, and none of your pull requests are in
          progress.
        </EmptyState>
      );
    }
    return renderOpenView(openSections);
  })();

  const readErrorMessage =
    notConfigured || readError === null ? null : errorToMessage(readError);
  const readErrorBanner = ((): ReactNode => {
    // held with the rows it would push down; with none, shown at once
    if (body !== null) return <BoardReadError message={readErrorMessage} />;
    if (readErrorMessage === null) return null;
    return <WarningMessage>{readErrorMessage}</WarningMessage>;
  })();

  return (
    <View className="gap-l">
      <View className="flex-row flex-wrap items-center gap-m">
        <Text
          role="heading"
          aria-level={1}
          className="min-w-0 flex-1 font-heading-extrabold text-3xl xl:text-4xl"
        >
          Pull requests
        </Text>
        <View className="flex-row items-center gap-xs">
          {notConfigured || closedView || data === null ? null : (
            <Text className="text-xs text-muted">
              {`${board.cached === true ? "Cached, updated" : "Updated"} ${formatDataAge(data.fetchedAt)}`}
            </Text>
          )}
          {notConfigured ? null : (
            <IconButton
              icon={<ArrowsClockwiseRegularIcon />}
              size="sm"
              variant="soft"
              accent="neutral"
              aria-label={refreshLabel}
              disabledReason={busy ? "Refreshing…" : null}
              onPress={refresh}
            />
          )}
          {actions}
        </View>
      </View>
      {filtering === undefined || notConfigured ? null : (
        <BoardFiltersBar
          filters={filters}
          accounts={status.value?.accounts ?? []}
          options={buildBoardFilterOptions(loadedPrs, filters)}
          onChange={filtering.onChange}
        />
      )}
      <ListHoldScope>
        <View className="gap-l">
          {readErrorBanner}
          {body}
        </View>
      </ListHoldScope>
      {dialog}
    </View>
  );
}
