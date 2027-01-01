import type {
  PullRequestRef,
  ReviewflowBoardResponse,
  ReviewflowClosedPullRequestsResponse,
  ReviewflowConnectionStatus,
} from "@reviewflow/sdk";
import { createDoneActionsStore } from "@reviewflow/sdk";
import type { ReactNode } from "react";
import { useState, useSyncExternalStore } from "react";
import { fn } from "storybook/test";
import { DoneActionsContext } from "../services/useDoneActions.ts";
import * as pullRequestFixtures from "../stories/fixtures.ts";
import type { MockDataSourceOptions } from "../stories/mockDataSource.tsx";
import { createMockDataSource } from "../stories/mockDataSource.tsx";
import type {
  BoardDataSource,
  BoardPullRequests,
  BoardReadState,
} from "./dataSource.ts";
import { BoardDataSourceProvider } from "./dataSource.ts";
import * as fixtures from "./fixtures.ts";

export interface MockBoardOptions {
  board?: Partial<BoardReadState<ReviewflowBoardResponse>>;
  status?: ReviewflowConnectionStatus;
  closed?: Partial<BoardReadState<ReviewflowClosedPullRequestsResponse>>;
  startedReviews?: PullRequestRef[];
  pullRequests?: BoardPullRequests;
}

/** Approved on GitHub, over the pull request's own fixture. */
export const createMockBoardPullRequests = (
  options: Pick<MockDataSourceOptions, "detail" | "onEdit"> = {},
): BoardPullRequests => {
  const reviewflowRead = {
    ...pullRequestFixtures.reviewflowPr,
    requestedReviewers: [],
  };
  const source = {
    useReviewflowPr: () => ({
      value: { pr: reviewflowRead },
      cached: false,
      reading: false,
      error: null,
    }),
    ...createMockDataSource({
      ...options,
      reviewflowPr: { pr: reviewflowRead },
    }),
  };
  return { useDataSource: () => source, forget: fn() };
};

/** A board data source over fixtures, no network: what every story renders against. */
export const createMockBoardSource = ({
  board,
  status = fixtures.connectedStatus,
  closed,
  startedReviews = [],
  pullRequests = createMockBoardPullRequests(),
}: MockBoardOptions = {}): BoardDataSource => ({
  useBoard: () => ({
    value: fixtures.boardResponse,
    reading: false,
    error: null,
    ...board,
  }),
  useReviewflowStatus: () => ({
    value: status,
    reading: false,
    error: null,
  }),
  useClosedPullRequests: () => ({
    value: fixtures.closedResponse,
    reading: false,
    error: null,
    ...closed,
  }),
  startReview: fn(() => Promise.resolve()),
  useStartedReviews: () => startedReviews,
  pullRequests,
  refresh: fn(() => Promise.resolve()),
});

export type MockBoardUpdate = (
  board: ReviewflowBoardResponse,
) => ReviewflowBoardResponse;

export interface LiveMockBoard {
  source: BoardDataSource;
  /** What a live event does: the board changes with no gesture from the user. */
  push: (update: MockBoardUpdate) => void;
  /** What a read failing in the background does: the board keeps its last answer. */
  pushError: (error: string | null) => void;
}

/** A board data source whose board is replaced on demand, the way a live source replaces it on an event. */
export const createLiveMockBoard = (
  options: MockBoardOptions = {},
): LiveMockBoard => {
  let state: BoardReadState<ReviewflowBoardResponse> = {
    value:
      options.board?.value === undefined
        ? fixtures.boardResponse
        : options.board.value,
    reading: false,
    error: null,
  };
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const getState = (): BoardReadState<ReviewflowBoardResponse> => state;
  const setState = (next: BoardReadState<ReviewflowBoardResponse>): void => {
    state = next;
    listeners.forEach((listener) => {
      listener();
    });
  };

  return {
    source: {
      ...createMockBoardSource(options),
      useBoard: () => useSyncExternalStore(subscribe, getState, getState),
    },
    push: (update) => {
      setState({
        ...state,
        value: state.value === null ? null : update(state.value),
      });
    },
    pushError: (error) => {
      setState({ ...state, error });
    },
  };
};

interface FreshDoneActionsProps {
  /** how long an action is shown without news from the board */
  lifetimeMs?: number;
  children: ReactNode;
}

/** What one story did shows in no other. */
export function FreshDoneActions({
  lifetimeMs,
  children,
}: FreshDoneActionsProps): ReactNode {
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [store] = useState(() => createDoneActionsStore({ lifetimeMs }));
  return <DoneActionsContext value={store}>{children}</DoneActionsContext>;
}

export function MockBoardSourceProvider({
  children,
  ...options
}: MockBoardOptions & { children: ReactNode }): ReactNode {
  return (
    <FreshDoneActions>
      <BoardDataSourceProvider value={createMockBoardSource(options)}>
        {children}
      </BoardDataSourceProvider>
    </FreshDoneActions>
  );
}
