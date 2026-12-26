/**
 * The indexes of `prs` the stats pipelines (`prStats.ts`) are answered from,
 * without fetching a document: one by ending week, one by opening week. The
 * week comes right after the account so a range of weeks is one stretch of the
 * index; the keys after it are only there to be filtered and counted. They
 * only change when a pull request is opened, closed or reopened.
 */
export const prStatsIndexes = {
  ended: {
    "account.id": 1,
    statsEndedWeek: 1,
    "repo.id": 1,
    "creator.id": 1,
    "creator.type": 1,
    isMerged: 1,
    "flowDates.closedAt": 1,
  },
  opened: {
    "account.id": 1,
    statsOpenedWeek: 1,
    "repo.id": 1,
    "creator.id": 1,
    "creator.type": 1,
    isClosed: 1,
    isMerged: 1,
    "flowDates.createdAt": 1,
  },
} as const;

/** what `prCycleTimesIndex` holds: a query has to include it to be answered from it */
export const mergedPrsFilter = { isMerged: true } as const;

/**
 * The index the cycle times (`prCycleTimes.ts`) are answered from, without
 * fetching a document. Partial, so a review only writes to it once its pull
 * request is merged.
 */
export const prCycleTimesIndex = {
  "account.id": 1,
  statsEndedWeek: 1,
  "repo.id": 1,
  "creator.id": 1,
  "creator.type": 1,
  isMerged: 1,
  "flowDates.closedAt": 1,
  "flowDates.readyAt": 1,
  "flowDates.firstReviewedAt": 1,
  "flowDates.approvedAt": 1,
} as const;
