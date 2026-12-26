import { toPrStatsPeriodStart, toUtcDayString } from "@reviewflow/modules";
import type { PrStatsGranularity } from "@reviewflow/modules";

export interface PeriodItems<Item> {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  items: Item[];
}

/** One entry per period having an item, oldest first. */
export const groupByPeriod = <Item>(
  items: readonly Item[],
  granularity: PrStatsGranularity,
  dateOf: (item: Item) => Date,
): PeriodItems<Item>[] => {
  const itemsByStart = Map.groupBy(items, (item) =>
    toUtcDayString(toPrStatsPeriodStart(dateOf(item), granularity)),
  );
  return [...itemsByStart]
    .map(([start, ofPeriod]) => ({ start, items: ofPeriod }))
    .toSorted((a, b) => a.start.localeCompare(b.start));
};
