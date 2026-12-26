import type { PrOutcome } from "./StatsService.ts";
import { prOutcomes } from "./toPrStatsSeries.ts";
import type { PrStatsCountView } from "./toPrStatsSeries.ts";
import type { UrlParam } from "./urlParams.ts";
import { allUrlValuesOf, firstUrlValueOf } from "./urlParams.ts";

/** `cycle`: how long the pull requests merged took, by merge date */
export type PrStatsView = PrStatsCountView | "cycle";

const prStatsViews: readonly PrStatsView[] = ["merged", "opened", "cycle"];

/** `merged`, the default, for a view no longer understood */
export const parsePrStatsView = (value: string | undefined): PrStatsView =>
  prStatsViews.find((view) => view === value) ?? "merged";

/**
 * What the stats screen shows, kept in its url. The `merged` and `opened`
 * views show the same points: switching between them opens no query.
 */
export interface PrStatsDisplay {
  view: PrStatsView;
  /** counted in the `opened` view, in the order of `prOutcomes`; none is a choice */
  outcomes: PrOutcome[];
}

/** a display counting pull requests, the `cycle` view timing them instead */
export interface PrStatsCountDisplay extends PrStatsDisplay {
  view: PrStatsCountView;
}

export const defaultPrStatsDisplay: PrStatsDisplay = {
  view: "merged",
  outcomes: [...prOutcomes],
};

/** `outcome` left out is every outcome, the default: selecting none has to be written */
const noOutcomeParam = "none";

export interface PrStatsDisplayParams {
  view?: UrlParam;
  outcome?: UrlParam;
}

/** in the order of `prOutcomes`, whatever the order given: a bar always stacks them the same */
export const selectPrOutcomes = (values: readonly string[]): PrOutcome[] =>
  prOutcomes.filter((outcome) => values.includes(outcome));

/** a value no longer understood falls back to the default, so a stale link still shows something */
export const parsePrStatsDisplay = (
  params: PrStatsDisplayParams,
): PrStatsDisplay => {
  const asked = allUrlValuesOf(params.outcome);
  const outcomes = selectPrOutcomes(asked);
  const asksForNone = outcomes.length === 0 && asked.includes(noOutcomeParam);

  return {
    view: parsePrStatsView(firstUrlValueOf(params.view)),
    outcomes:
      outcomes.length > 0 || asksForNone
        ? outcomes
        : defaultPrStatsDisplay.outcomes,
  };
};

const toOutcomeParam = (
  outcomes: readonly PrOutcome[],
): string[] | string | undefined => {
  if (outcomes.length === 0) return noOutcomeParam;
  return outcomes.length === prOutcomes.length
    ? undefined
    : selectPrOutcomes(outcomes);
};

/**
 * The display written as url parameters. A default is `undefined` rather than
 * left out: `setParams` merges into the url, so a parameter no longer set has
 * to be unset. The outcomes stay in the url in the other views, which do not
 * use them: they are there again on coming back to the `opened` one.
 */
export const toPrStatsDisplayParams = ({
  view,
  outcomes,
}: PrStatsDisplay): Record<
  keyof PrStatsDisplayParams,
  string[] | string | undefined
> => ({
  view: view === defaultPrStatsDisplay.view ? undefined : view,
  outcome: toOutcomeParam(outcomes),
});

const mergedOnly: readonly PrOutcome[] = ["merged"];

/** what a series of the display counts, and a bar stacks: the `merged` view only ever has `merged` */
export const getPrStatsShownOutcomes = ({
  view,
  outcomes,
}: PrStatsCountDisplay): readonly PrOutcome[] =>
  view === "merged" ? mergedOnly : outcomes;

const outcomePhrases: Record<PrOutcome, string> = {
  merged: "merged",
  closed: "closed",
  open: "still open",
};

/** what the total of the display counts, after it: "pull requests opened, merged or still open" */
export const formatPrStatsTotalLabel = (
  display: PrStatsCountDisplay,
): string => {
  if (display.view === "merged") return "pull requests merged";

  const outcomes = getPrStatsShownOutcomes(display);
  return outcomes.length === prOutcomes.length
    ? "pull requests opened"
    : `pull requests opened, ${outcomes.map((outcome) => outcomePhrases[outcome]).join(" or ")}`;
};
