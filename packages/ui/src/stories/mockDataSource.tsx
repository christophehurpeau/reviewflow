import type {
  DiffReadingOrderResponse,
  DiffWalkthrough,
  PullRequestDetailResponse,
  PullRequestDiffResponse,
  PullRequestEdit,
  PullRequestPartResponses,
  PullRequestQuestion,
  PullRequestQuestionRequest,
  PullRequestSummary,
  PullRequestViewerLastReview,
  ReviewflowPrResponse,
} from "@reviewflow/sdk";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { fn } from "storybook/test";
import type {
  PullRequestDataSource,
  PullRequestDiffState,
  PullRequestImpactsState,
  PullRequestReadState,
  RepositoryAttachment,
} from "../dataSource.ts";
import { PullRequestDataSourceProvider } from "../dataSource.ts";
import * as fixtures from "./fixtures.ts";

const answered = <T,>(value: T): PullRequestReadState<T> => ({
  value,
  cached: false,
  reading: false,
  error: null,
});

const pending = <T,>(): PullRequestReadState<T> => ({
  value: null,
  cached: false,
  reading: true,
  error: null,
});

const idleDiff: PullRequestDiffState = {
  ...answered(fixtures.diff),
  step: null,
  refused: null,
};

export interface MockDataSourceOptions {
  /** defaults to the fixture's, read by a viewer who is not its author */
  detail?: PullRequestDetailResponse;
  /** the diff state the mock answers; defaults to the fixture's diff */
  diff?: Partial<PullRequestDiffState>;
  /** the pull request is still being read: no part has answered */
  loading?: boolean;
  /** whether a checkout is attached, as `useRepositoryAttachment` answers it; absent: no such hook */
  attachment?: RepositoryAttachment | null;
  /** the source has no checkout and reads GitHub alone */
  readsFromGitHubOnly?: boolean;
  /** a summary the source holds, as `useSummary` answers it; absent: no `useSummary` */
  summary?: PullRequestSummary | null;
  /** the reading order `useReadingOrder` answers once asked; defaults to the fixture's */
  readingOrder?: DiffReadingOrderResponse;
  /** the impacts state `useImpacts` answers once asked, over an answer with the fixture's impacts */
  impacts?: Partial<PullRequestImpactsState>;
  /** the diff of a range by its head, over `diff` */
  diffsByHead?: Record<string, PullRequestDiffResponse>;
  /** reviewflow's copy, as `useReviewflowPr` answers it; absent: no such hook */
  reviewflowPr?: ReviewflowPrResponse;
  /** reviewflow's copy still being read, over `reviewflowPr` */
  reviewflowPrArrival?: Promise<ReviewflowPrResponse>;
  /** the questions asked to the agent; absent: no agent to ask */
  questions?: PullRequestQuestion[];
  /** told of each question asked */
  onAsk?: (question: PullRequestQuestionRequest) => void;
  /** told of each edit sent; they all succeed */
  onEdit?: (edit: PullRequestEdit) => void;
  /** the viewer's last review, over the fixture's files; absent: none */
  viewerLastReview?: PullRequestViewerLastReview;
  /** how the detail is being read, over the answered fixture */
  detailRead?: Partial<PullRequestReadState<PullRequestDetailResponse>>;
  /** GitHub refused the reviews the last one is read from */
  lastReviewUnread?: boolean;
  /** the walkthrough `useWalkthrough` answers; absent: no such hook */
  walkthrough?: DiffWalkthrough;
}

const useArrival = <T,>(arrival: Promise<T>): PullRequestReadState<T> => {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    // a story's arrival is never rejected
    arrival.then(setValue, () => {});
  }, [arrival]);
  return value === null ? pending() : answered(value);
};

/** A data source over fixtures, no network: what every story renders against. */
export const createMockDataSource = ({
  detail = fixtures.detail,
  diff,
  loading = false,
  attachment,
  readsFromGitHubOnly = false,
  summary,
  readingOrder = fixtures.readingOrder,
  impacts,
  diffsByHead = {},
  reviewflowPr,
  reviewflowPrArrival,
  questions,
  onAsk,
  onEdit,
  viewerLastReview = fixtures.files.viewerLastReview ?? undefined,
  walkthrough,
  lastReviewUnread,
  detailRead,
}: MockDataSourceOptions = {}): PullRequestDataSource => {
  const parts: PullRequestPartResponses = {
    detail,
    checks: fixtures.checks,
    timeline: fixtures.timeline,
    commits: fixtures.commits,
    files: {
      ...fixtures.files,
      viewerLastReview: viewerLastReview ?? null,
      lastReviewUnread,
    },
  };
  return {
    readsFromGitHubOnly,
    ...(summary === undefined ? {} : { useSummary: () => summary }),
    ...(attachment === undefined
      ? {}
      : { useRepositoryAttachment: () => attachment }),
    ...(reviewflowPr === undefined
      ? {}
      : {
          useReviewflowPr: () => (loading ? pending() : answered(reviewflowPr)),
        }),
    ...(reviewflowPrArrival === undefined
      ? {}
      : { useReviewflowPr: () => useArrival(reviewflowPrArrival) }),
    usePart: (_ref, part) => {
      if (loading) return pending();
      const state = answered(parts[part] as never);
      return part === "detail" ? Object.assign(state, detailRead) : state;
    },
    useCandidates: () => (loading ? pending() : answered(fixtures.candidates)),
    useRevisions: () =>
      answered({
        revisionsTotal: 1,
        revisions: [
          {
            editedAt: "2026-11-05T08:00:00.000Z",
            editor: fixtures.ada,
            original: true,
            body: "First version",
            deletedBy: null,
            changes: null,
          },
        ],
      }),
    useDiff: (_ref, range) => {
      if (range === null) return { ...idleDiff, value: null };
      const ofHead = diffsByHead[range.head];
      return ofHead === undefined
        ? { ...idleDiff, ...diff }
        : { ...idleDiff, value: ofHead };
    },
    useDiffs: (_ref, ranges) => ({
      ...answered(
        ranges?.map(({ head }) => diffsByHead[head] ?? fixtures.diff) ?? null,
      ),
      refused: null,
    }),
    useReadingOrder: (_ref, range) => ({
      ...answered(range === null ? null : readingOrder),
      refused: null,
    }),
    useImpacts: (_ref, range) => ({
      ...answered(range === null ? null : fixtures.impacts),
      refused: null,
      ...impacts,
    }),
    ...(questions === undefined
      ? {}
      : {
          useQuestions: () => answered({ questions }),
          askQuestion: (_ref, question) => {
            onAsk?.(question);
            return Promise.resolve();
          },
        }),
    ...(walkthrough === undefined
      ? {}
      : {
          useWalkthrough: () =>
            answered({ walkthrough, requestedAt: null, older: null }),
        }),
    readFileAtSha: () => Promise.resolve(""),
    edit: fn((_ref, edit) => {
      onEdit?.(edit);
      return Promise.resolve({ edited: edit.kind, followUpError: null });
    }),
    reload: fn(() => Promise.resolve()),
  };
};

interface MockDataSourceProviderProps extends MockDataSourceOptions {
  children: ReactNode;
}

export function MockDataSourceProvider({
  children,
  ...options
}: MockDataSourceProviderProps): ReactNode {
  // a module-level object per render would remount nothing, but keep one per story
  const source = createMockDataSource(options);
  return (
    <PullRequestDataSourceProvider value={source}>
      {children}
    </PullRequestDataSourceProvider>
  );
}
