import type { PrStatsGranularity } from "./StatsService.ts";
import { parseUtcDay } from "./utcPeriods.ts";

const maxAxisIntervals = 4;
const axisStepFactors = [1, 2, 5];

const getAxisStep = (max: number): number => {
  for (let magnitude = 1; ; magnitude *= 10) {
    const factor = axisStepFactors.find(
      (candidate) => max <= candidate * magnitude * maxAxisIntervals,
    );
    if (factor !== undefined) return factor * magnitude;
  }
};

/**
 * The values a count axis draws a line at, from 0 to the first one reaching
 * `max`: whole numbers, 1, 2 or 5 times a power of ten apart, 4 intervals at
 * most.
 */
export const getPrStatsAxisTicks = (max: number): number[] => {
  const top = Number.isFinite(max) ? max : 0;
  const step = getAxisStep(top);
  const intervals = Math.max(1, Math.ceil(top / step));
  return Array.from({ length: intervals + 1 }, (_, index) => index * step);
};

export interface PrStatsAxisLabel {
  /** the period the label names: the first of those it stands under */
  start: string;
  /** how many periods it stands under, up to the next label */
  span: number;
}

/** the share of the others' room a last label needs not to be cut on a phone */
const minLastLabelRoom = 0.75;

/**
 * The periods named under the chart, evenly apart. A last label without
 * enough room is left out, the one before it standing under its periods too.
 */
export const getPrStatsAxisLabels = (
  starts: readonly string[],
  maxLabels: number,
): PrStatsAxisLabel[] => {
  const span = Math.ceil(starts.length / maxLabels);
  const labels: PrStatsAxisLabel[] = [];

  starts.forEach((start, index) => {
    if (index % span !== 0) return;

    const left = starts.length - index;
    const last = labels.at(-1);
    if (last && left < span * minLastLabelRoom) {
      last.span += left;
    } else {
      labels.push({ start, span: Math.min(span, left) });
    }
  });

  return labels;
};

/** `Dec 7`, of a `YYYY-MM-DD` UTC day */
export const formatPrStatsDay = (start: string): string =>
  parseUtcDay(start)?.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }) ?? start;

/** `Dec 7, 2026`, or `week of Dec 7, 2026` for the week starting on that Monday */
export const formatPrStatsPeriod = (
  start: string,
  granularity: PrStatsGranularity,
): string => {
  const day =
    parseUtcDay(start)?.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }) ?? start;
  return granularity === "week" ? `week of ${day}` : day;
};
