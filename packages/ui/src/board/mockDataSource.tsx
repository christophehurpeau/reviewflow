import type {
  PullRequestRef,
  ReviewflowBoardResponse,
  ReviewflowClosedPullRequestsResponse,
  ReviewflowConnectionStatus,
} from "@reviewflow/sdk";
import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { fn } from "storybook/test";
import type { BoardDataSource, BoardReadState } from "./dataSource.ts";
import { BoardDataSourceProvider } from "./dataSource.ts";
import * as fixtures from "./fixtures.ts";

export interface MockBoardOptions {
  board?: Partial<BoardReadState<ReviewflowBoardResponse>>;
  status?: ReviewflowConnectionStatus;
  closed?: Partial<BoardReadState<ReviewflowClosedPullRequestsResponse>>;
  startedReviews?: PullRequestRef[];
}

/** A board data source over fixtures, no network: what every story renders against. */
export const createMockBoardSource = ({
  board,
  status = fixtures.connectedStatus,
  closed,
  startedReviews = [],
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
  refresh: fn(() => Promise.resolve()),
});

export type MockBoardUpdate = (
  board: ReviewflowBoardResponse,
) => ReviewflowBoardResponse;

export interface LiveMockBoard {
  source: BoardDataSource;
  /** What a live event does: the board changes with no gesture from the user. */
  push: (update: MockBoardUpdate) => void;
}

/** A board data source whose board is replaced on demand, the way a live source replaces it on an event. */
export const createLiveMockBoard = (
  options: MockBoardOptions = {},
): LiveMockBoard => {
  let value = options.board?.value ?? fixtures.boardResponse;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const getValue = (): ReviewflowBoardResponse => value;

  return {
    source: {
      ...createMockBoardSource(options),
      useBoard: () => ({
        value: useSyncExternalStore(subscribe, getValue, getValue),
        reading: false,
        error: null,
      }),
    },
    push: (update) => {
      value = update(value);
      listeners.forEach((listener) => {
        listener();
      });
    },
  };
};

export function MockBoardSourceProvider({
  children,
  ...options
}: MockBoardOptions & { children: ReactNode }): ReactNode {
  return (
    <BoardDataSourceProvider value={createMockBoardSource(options)}>
      {children}
    </BoardDataSourceProvider>
  );
}
