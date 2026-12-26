import type { WaitingPr } from "./StatsService.ts";

/** more than anyone reads: the total says how many there are */
export const maxWaitingPrs = 100;

/** how long a pull request has waited for its first review, as of `now` */
export const getPrWaitMs = (
  { readyAt, daysOffMs }: Pick<WaitingPr, "daysOffMs" | "readyAt">,
  now: Date,
): number => Math.max(0, now.getTime() - readyAt.getTime() - daysOffMs);
