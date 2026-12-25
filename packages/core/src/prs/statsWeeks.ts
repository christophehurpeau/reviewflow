import { toUtcWeekStart } from "@reviewflow/modules";
import type { ReviewflowPr } from "../mongo.ts";

export type PrFlowDates = NonNullable<ReviewflowPr["flowDates"]>;
export type PrStatsWeeks = Pick<ReviewflowPr, "statsEndedWeek"> &
  Required<Pick<ReviewflowPr, "statsOpenedWeek">>;

export const toStatsWeeks = ({
  createdAt,
  closedAt,
}: Pick<PrFlowDates, "closedAt" | "createdAt">): PrStatsWeeks => ({
  statsOpenedWeek: toUtcWeekStart(createdAt),
  // no `statsEndedWeek: undefined`: the driver would store it as `null`
  ...(closedAt ? { statsEndedWeek: toUtcWeekStart(closedAt) } : {}),
});

/*
 * The stats weeks copy `flowDates.createdAt` and `flowDates.closedAt`: every
 * write of one of these dates is built below, so it carries its week.
 */

export type FlowDatesSet = PrStatsWeeks &
  Required<Pick<ReviewflowPr, "flowDates">>;

/**
 * The whole `flowDates`, as an insert or as a `$set` on a document that has
 * none: it has no week either, so none is left behind when `closedAt` is absent.
 */
export const toFlowDatesSet = (flowDates: PrFlowDates): FlowDatesSet => ({
  flowDates,
  ...toStatsWeeks(flowDates),
});

export interface ClosedAtSet {
  "flowDates.closedAt": Date;
  statsEndedWeek: Date;
}

/** a `$set`, on a document that already has `flowDates` */
export const toClosedAtSet = (closedAt: Date): ClosedAtSet => ({
  "flowDates.closedAt": closedAt,
  statsEndedWeek: toUtcWeekStart(closedAt),
});

/** an `$unset` */
export const closedAtUnset = {
  "flowDates.closedAt": true,
  statsEndedWeek: true,
} as const;
