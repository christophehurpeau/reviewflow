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

const toAxisTicks = (max: number, step: number): number[] => {
  const intervals = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: intervals + 1 }, (_, index) => index * step);
};

/**
 * The values a count axis draws a line at, from 0 to the first one reaching
 * `max`: whole numbers, 1, 2 or 5 times a power of ten apart, 4 intervals at
 * most.
 */
export const getPrStatsAxisTicks = (max: number): number[] => {
  const top = Number.isFinite(max) ? max : 0;
  return toAxisTicks(top, getAxisStep(top));
};

export interface PrDelayAxisTick {
  valueMs: number;
  label: string;
}

const minuteMs = 60 * 1000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;

/** the steps of an axis shorter than days, each dividing the next unit evenly */
const delayAxisSteps = [
  ...[1, 2, 5, 10, 15, 30].map((count) => ({
    count,
    unitMs: minuteMs,
    unit: "m",
  })),
  ...[1, 2, 3, 6, 12].map((count) => ({ count, unitMs: hourMs, unit: "h" })),
];

/**
 * As `getPrStatsAxisTicks` for a duration, in the one unit its step is a whole
 * number of: minutes, hours or days.
 */
export const getPrDelayAxisTicks = (maxMs: number): PrDelayAxisTick[] => {
  const step = delayAxisSteps.find(
    ({ count, unitMs }) => maxMs <= count * unitMs * maxAxisIntervals,
  );
  const { unitMs, unit } = step ?? { unitMs: dayMs, unit: "d" };
  const ticks = step
    ? toAxisTicks(maxMs / unitMs, step.count)
    : getPrStatsAxisTicks(maxMs / unitMs);

  return ticks.map((tick) => ({
    valueMs: tick * unitMs,
    label: tick === 0 ? "0" : `${tick}${unit}`,
  }));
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
