import { getRawPrsCollection } from "@reviewflow/core";
import type { MongoStores } from "@reviewflow/core";

export interface BackfillPrStatsWeeksOptions {
  mongoStores: Pick<MongoStores, "connection">;
  dryRun: boolean;
}

export interface BackfillPrStatsWeeksReport {
  /** documents without their weeks, or whose weeks disagree with their dates */
  outdated: number;
  /** always 0 in a dry run */
  updated: number;
}

const isDate = (path: string): object => ({
  $eq: [{ $type: `$${path}` }, "date"],
});

/** same week as `toUtcWeekStart`: `$dateTrunc` is in UTC unless told otherwise */
const weekOf = (path: string): object => ({
  $dateTrunc: { date: `$${path}`, unit: "week", startOfWeek: "monday" },
});

const hasCreatedAt = isDate("flowDates.createdAt");
const hasClosedAt = isDate("flowDates.closedAt");
const openedWeek = weekOf("flowDates.createdAt");
const endedWeek = weekOf("flowDates.closedAt");

/** as `toStatsWeeks`: no week without an opening date */
const hasOpenedWeek = hasCreatedAt;
const hasEndedWeek = { $and: [hasCreatedAt, hasClosedAt] };

const weekOrRemoved = (isExpected: object, week: object): object => ({
  $cond: [isExpected, week, "$$REMOVE"],
});

/** a week that should not be there is outdated even stored as `null` */
const isOutdated = (
  path: string,
  isExpected: object,
  week: object,
): object => ({
  $cond: [
    isExpected,
    { $ne: [`$${path}`, week] },
    { $ne: [{ $type: `$${path}` }, "missing"] },
  ],
});

/**
 * The weeks were first stored nested, as `statsWeeks: { opened, ended }`. That
 * version never shipped, but a database that ran it still holds the field.
 */
const nestedWeeksPath = "statsWeeks";

const outdatedCriteria = {
  $expr: {
    $or: [
      isOutdated("statsOpenedWeek", hasOpenedWeek, openedWeek),
      isOutdated("statsEndedWeek", hasEndedWeek, endedWeek),
      { $ne: [{ $type: `$${nestedWeeksPath}` }, "missing"] },
    ],
  },
};

/**
 * Fills the stats weeks from the flow dates and repairs any that drifted. One
 * `updateMany` on the raw collection: `updated` keeps dating the documents'
 * own activity, which the retention reads, and nothing is relayed to the
 * webapp server. Running it again matches nothing.
 */
export const backfillPrStatsWeeks = async ({
  mongoStores,
  dryRun,
}: BackfillPrStatsWeeksOptions): Promise<BackfillPrStatsWeeksReport> => {
  const prs = await getRawPrsCollection(mongoStores);

  if (dryRun) {
    return { outdated: await prs.countDocuments(outdatedCriteria), updated: 0 };
  }

  const { matchedCount, modifiedCount } = await prs.updateMany(
    outdatedCriteria,
    [
      {
        $set: {
          statsOpenedWeek: weekOrRemoved(hasOpenedWeek, openedWeek),
          statsEndedWeek: weekOrRemoved(hasEndedWeek, endedWeek),
        },
      },
      { $unset: nestedWeeksPath },
    ],
  );
  return { outdated: matchedCount, updated: modifiedCount };
};
