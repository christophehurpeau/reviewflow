import type {
  MyPrsList,
  PrBucket,
  PrFilters,
  PrSummary,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-client";
import type {
  PrBucketEntry,
  PrBucketResource,
  PrBucketRow,
} from "./prBucketRows.ts";
import { prBucketRowKey, selectPrBucketRows } from "./prBucketRows.ts";

/** the viewer of the stories */
export const currentUser = { _id: 1, login: "chris" };

export const buildPr = (
  number: number,
  title: string,
  creatorLogin = "frank",
): PrSummary => ({
  _id: `pr-${number}`,
  orgLogin: "reviewflow",
  repoName: "reviewflow",
  number,
  title,
  url: `https://github.com/reviewflow/reviewflow/pull/${number}`,
  headRef: `feat/${number}`,
  headSha: "0123abc",
  isDraft: false,
  checks: { conclusion: "passed", runningCount: 0, failedNames: [] },
  lintFailed: false,
  statusLinks: [],
  labels: [],
  reviewState: "requested",
  approvedBy: [],
  changesRequestedBy: [],
  requestedReviewers: [],
  requestedTeams: [],
  reRequestedReviewers: [],
  assignees: [],
  creator: {
    id: creatorLogin === currentUser.login ? currentUser._id : 9,
    login: creatorLogin,
  },
  changes: { changedFiles: 5, additions: 120, deletions: 8, commits: 3 },
  unresolvedThreads: null,
  canEnableAutoMerge: false,
  autoMergeSkipCi: null,
  isReadyToMerge: false,
  reviewersToAskAgain: [],
  openedAt: new Date("2026-01-05T15:04:00Z"),
});

type WithoutQuery<Resource> = Resource extends unknown
  ? Omit<Resource, "query" | "queryInfo">
  : never;

/** the resource the screen hands down, less the two fields only a websocket builds */
const fakeResource = (
  resource: WithoutQuery<PrBucketResource>,
): PrBucketResource => resource as PrBucketResource;

export const loaded = (
  data: PrSummary[],
  total = data.length,
): PrBucketResource =>
  fakeResource({
    initialLoading: false,
    initialError: false,
    fetched: true,
    fetching: false,
    data,
    meta: { total },
    error: undefined,
  });

/** a bucket left out is empty */
export const loadedBuckets = (
  feed: Partial<Record<PrBucket, PrSummary[]>>,
): Record<PrBucket, PrBucketResource> => ({
  "re-requested-reviews": loaded(feed["re-requested-reviews"] ?? []),
  "requested-reviews": loaded(feed["requested-reviews"] ?? []),
  "ready-to-merge": loaded(feed["ready-to-merge"] ?? []),
  "changes-requested": loaded(feed["changes-requested"] ?? []),
  "opened-missing-review-request": loaded(
    feed["opened-missing-review-request"] ?? [],
  ),
  drafts: loaded(feed.drafts ?? []),
  "waiting-for-review": loaded(feed["waiting-for-review"] ?? []),
});

export const loading = fakeResource({
  initialLoading: true,
  initialError: false,
  fetched: false,
  fetching: true,
  data: undefined,
  meta: undefined,
  error: undefined,
});

export const failed = fakeResource({
  initialLoading: false,
  initialError: true,
  fetched: false,
  fetching: false,
  data: undefined,
  meta: undefined,
  error: new ResourcesServerError("UNEXPECTED_ERROR", "Could not load"),
});

interface EntriesOfParams {
  bucket: MyPrsList;
  prs: PrBucketResource;
  filters?: PrFilters;
  status?: PrBucketEntry["status"];
  /** the bucket without it */
  placementOf?: (row: PrBucketRow) => string;
}

/** A bucket's rows as `useHeldList` hands them over, all in one status. */
export const entriesOf = ({
  bucket,
  prs,
  filters = {},
  status = "live",
  placementOf,
}: EntriesOfParams): PrBucketEntry[] =>
  selectPrBucketRows({ bucket, prs, pending: false, filters }).map((row) => ({
    key: prBucketRowKey(row),
    item: row,
    placement: placementOf?.(row) ?? bucket,
    status,
  }));
