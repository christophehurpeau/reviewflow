import type {
  PullRequestRef,
  ReviewflowBoardResponse,
  ReviewflowClosedPullRequestsResponse,
  ReviewflowConnectionStatus,
} from "@reviewflow/sdk";
import { createContext, use } from "react";
import type { PullRequestConfirmDataSource } from "../components/use-pull-request-to-confirm.ts";

/**
 * Where a read is at: `value` is the newest answer held, `null` until the
 * first; `cached` says it is older than the request being answered; `reading`
 * that the source is reading now; `error` why the last read failed (`value`
 * may still hold an older answer).
 */
export interface BoardReadState<T> {
  value: T | null;
  reading: boolean;
  error: string | null;
  cached?: boolean;
}

/** What the actions of the rows are confirmed and made through, on GitHub. */
export interface BoardPullRequests {
  /** a hook; not `isReading`: nothing is read any more, what was read stays */
  useDataSource: (options: {
    isReading: boolean;
  }) => PullRequestConfirmDataSource;
  /** Drops what is held of it: it is read again when shown. */
  forget: (ref: PullRequestRef) => void;
}

/**
 * What the board reads through. The app provides one with
 * {@link BoardDataSourceProvider}; the components never reach for a network or
 * a cache themselves. Hooks follow the rules of hooks.
 */
export interface BoardDataSource {
  /**
   * The board; the source keeps it current (live events) and re-renders on
   * change. A pull request keeps its object until it changes: the board tells
   * that its rows changed by their identity.
   */
  useBoard: () => BoardReadState<ReviewflowBoardResponse>;
  /** Whether a reviewflow token is configured. `value` is null until known. */
  useReviewflowStatus: () => BoardReadState<ReviewflowConnectionStatus>;
  /** The closed pull requests of one account, or of them all with `account` null; read only while `enabled`. */
  useClosedPullRequests: (params: {
    account: string | null;
    enabled: boolean;
  }) => BoardReadState<ReviewflowClosedPullRequestsResponse>;
  /** Rejects when GitHub refuses: the button pressed renders the message. */
  startReview: (ref: PullRequestRef) => Promise<void>;
  /**
   * The reviews `startReview` started: the board hears of one only once GitHub's
   * webhook went through reviewflow, and a second press would comment again.
   */
  useStartedReviews: () => PullRequestRef[];
  /** Without it, the rows offer neither to merge nor to ask again for a review. */
  pullRequests?: BoardPullRequests;
  /** Reads the board from reviewflow again; never rejects, a failure is `useBoard().error`. */
  refresh: () => Promise<void>;
}

const BoardDataSourceContext = createContext<BoardDataSource | null>(null);

export const BoardDataSourceProvider = BoardDataSourceContext.Provider;

export const useBoardDataSource = (): BoardDataSource => {
  const source = use(BoardDataSourceContext);
  if (source === null) {
    throw new Error("useBoardDataSource needs a BoardDataSourceProvider");
  }
  return source;
};
