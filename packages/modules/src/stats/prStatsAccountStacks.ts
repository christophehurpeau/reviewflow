import type { PrStatsAccount } from "./prStatsSelection.ts";
import type { PrStatsSeriesPoint } from "./toPrStatsSeries.ts";

/** as many colors as stay told apart, whichever two of them touch */
export const prStatsMaxAccountStacks = 4;

/** What a bar stacks for an account, or for all those left without a color. */
export interface PrStatsAccountStack {
  /** absent: the other accounts together */
  login?: string;
  accountIds: number[];
  /** which color it has; absent for the other accounts together */
  slot?: number;
}

export const countPrStatsAccountStack = (
  { accounts }: PrStatsSeriesPoint,
  { accountIds }: PrStatsAccountStack,
): number => accountIds.reduce((total, id) => total + (accounts[id] ?? 0), 0);

/**
 * The accounts a bar of the `merged` view is stacked by, in the order given.
 * Up to `prStatsMaxAccountStacks` accounts each keep their color whatever they
 * merged. With more, only those that merged something are kept, the smallest
 * ones together when they are still too many. A single account has nothing to
 * be split by: no stack.
 */
export const toPrStatsAccountStacks = (
  accounts: readonly Pick<PrStatsAccount, "id" | "login">[],
  series: readonly PrStatsSeriesPoint[],
): PrStatsAccountStack[] => {
  if (accounts.length < 2) return [];

  const toStacks = (
    stacked: readonly Pick<PrStatsAccount, "id" | "login">[],
  ): PrStatsAccountStack[] =>
    stacked.map(({ id, login }, slot) => ({ login, accountIds: [id], slot }));

  if (accounts.length <= prStatsMaxAccountStacks) return toStacks(accounts);

  const counted = accounts
    .map((account) => ({
      account,
      count: series.reduce(
        (total, point) => total + (point.accounts[account.id] ?? 0),
        0,
      ),
    }))
    .filter(({ count }) => count > 0);
  const largestIds = new Set(
    counted
      .toSorted((a, b) => b.count - a.count)
      .slice(0, prStatsMaxAccountStacks)
      .map(({ account }) => account.id),
  );
  const mergedIn = counted.map(({ account }) => account);
  const others = mergedIn.filter(({ id }) => !largestIds.has(id));

  return [
    ...toStacks(mergedIn.filter(({ id }) => largestIds.has(id))),
    ...(others.length > 0 ? [{ accountIds: others.map(({ id }) => id) }] : []),
  ];
};
