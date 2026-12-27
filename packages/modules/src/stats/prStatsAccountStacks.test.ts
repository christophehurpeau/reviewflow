import { describe, expect, it } from "vitest";
import {
  countPrStatsAccountStack,
  toPrStatsAccountStacks,
} from "./prStatsAccountStacks.ts";
import type { PrStatsSeriesPoint } from "./toPrStatsSeries.ts";

const point = (accounts: Record<number, number>): PrStatsSeriesPoint => {
  const total = Object.values(accounts).reduce((sum, count) => sum + count, 0);
  return {
    start: "2026-12-07",
    total,
    outcomes: { merged: total, closed: 0, open: 0 },
    accounts,
  };
};

const accounts = [1, 2, 3, 4, 5, 6].map((id) => ({ id, login: `org-${id}` }));

describe("toPrStatsAccountStacks", () => {
  it("has no stack for a single account", () => {
    expect(toPrStatsAccountStacks(accounts.slice(0, 1), [])).toEqual([]);
  });

  it("keeps the color of each account, whatever they merged", () => {
    const expected = [
      { login: "org-1", accountIds: [1], slot: 0 },
      { login: "org-2", accountIds: [2], slot: 1 },
      { login: "org-3", accountIds: [3], slot: 2 },
    ];
    const three = accounts.slice(0, 3);
    expect(toPrStatsAccountStacks(three, [point({ 3: 4 })])).toEqual(expected);
    expect(toPrStatsAccountStacks(three, [point({ 1: 1, 2: 9 })])).toEqual(
      expected,
    );
  });

  it("leaves out those that merged nothing when there are too many", () => {
    expect(
      toPrStatsAccountStacks(accounts, [point({ 2: 1 }), point({ 6: 3 })]),
    ).toEqual([
      { login: "org-2", accountIds: [2], slot: 0 },
      { login: "org-6", accountIds: [6], slot: 1 },
    ]);
  });

  it("puts the smallest ones together when there are still too many", () => {
    expect(
      toPrStatsAccountStacks(accounts, [
        point({ 1: 1, 2: 5, 3: 6 }),
        point({ 4: 7, 5: 2, 6: 8 }),
      ]),
    ).toEqual([
      { login: "org-2", accountIds: [2], slot: 0 },
      { login: "org-3", accountIds: [3], slot: 1 },
      { login: "org-4", accountIds: [4], slot: 2 },
      { login: "org-6", accountIds: [6], slot: 3 },
      { accountIds: [1, 5] },
    ]);
  });
});

describe("countPrStatsAccountStack", () => {
  it("adds up the accounts of the stack, one without any at zero", () => {
    expect(
      countPrStatsAccountStack(point({ 1: 2, 5: 3, 6: 9 }), {
        accountIds: [1, 4, 5],
      }),
    ).toBe(5);
  });
});
