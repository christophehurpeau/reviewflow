import type {
  MyPrsList,
  PrFilters,
  PrSummary,
  QueryMyPrsParams,
} from "@reviewflow/modules";
import { formatDay, matchesPrFilters } from "@reviewflow/modules";
import type { HeldEntry } from "alouette";
import type { ResourceResult } from "react-liwi";

export type PrBucketResource = ResourceResult<PrSummary[], QueryMyPrsParams>;

/** One row of the screen: a pull request listed by two buckets is two rows. */
export interface PrBucketRow {
  pr: PrSummary;
  bucket: MyPrsList;
}

export type PrBucketEntry = HeldEntry<PrBucketRow>;

const rowsByPr = new WeakMap<
  PrSummary,
  Partial<Record<MyPrsList, PrBucketRow>>
>();

/**
 * `useHeldList` applies again as soon as one of its items is another object:
 * a row is built once per pull request object, which liwi keeps until the pull
 * request changes.
 */
const prBucketRow = (pr: PrSummary, bucket: MyPrsList): PrBucketRow => {
  let rows = rowsByPr.get(pr);
  if (rows === undefined) {
    rows = {};
    rowsByPr.set(pr, rows);
  }
  rows[bucket] ??= { pr, bucket };
  return rows[bucket];
};

export const prBucketRowKey = ({ pr, bucket }: PrBucketRow): string =>
  `${bucket}/${pr._id}`;

/** The day `groupByDay` files a closed pull request under: its placement in the closed list. */
export const closedDayOfRow = ({ pr }: PrBucketRow): string =>
  formatDay(pr.closedAt);

interface SelectPrBucketRowsParams {
  bucket: MyPrsList;
  prs: PrBucketResource;
  pending: boolean;
  filters: PrFilters;
}

/** The rows a bucket lists under these filters: none until it is read. */
export const selectPrBucketRows = ({
  bucket,
  prs,
  pending,
  filters,
}: SelectPrBucketRowsParams): PrBucketRow[] =>
  pending || !prs.fetched
    ? []
    : prs.data
        .filter((pr) => matchesPrFilters(pr, filters))
        .map((pr) => prBucketRow(pr, bucket));

/**
 * A bucket is only worth a section while it can still show something: rows, a
 * skeleton or an error. An empty bucket leaves the page instead of stating it
 * is empty.
 */
export const hasBucketContent = (
  prs: PrBucketResource,
  pending: boolean,
  filters: PrFilters = {},
): boolean => {
  if (pending || !prs.fetched) return true;
  return (
    prs.error !== undefined ||
    prs.data.some((pr) => matchesPrFilters(pr, filters))
  );
};

/**
 * {@link hasBucketContent} for a section on screen, from the rows it holds
 * rather than the ones liwi lists: a bucket emptied while held keeps its
 * heading over its ghosts, and one filled while held stays out until applied.
 */
export const isBucketSectionShown = (
  prs: PrBucketResource,
  pending: boolean,
  entries: readonly PrBucketEntry[],
): boolean =>
  pending || !prs.fetched || prs.error !== undefined || entries.length > 0;
