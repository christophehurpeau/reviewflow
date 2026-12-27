import { describe, expect, it } from "vitest";
import {
  defaultPrStatsFilters,
  getPrStatsRangeFrom,
  isPrStatsPerDayAvailable,
  isPrStatsPerWeekAvailable,
  parsePrStatsFilters,
  prStatsFiltersForAccount,
  prStatsFiltersForRange,
  prStatsRanges,
  toPrStatsFilterParams,
} from "./prStatsFilters.ts";
import type { PrStatsFilters } from "./prStatsFilters.ts";
import { clampPrStatsFrom } from "./prStatsRange.ts";

const now = new Date("2026-12-10T15:42:00.000Z");

describe("getPrStatsRangeFrom", () => {
  it("goes back by days or by months, to a UTC midnight", () => {
    expect(getPrStatsRangeFrom("7d", now)).toEqual(
      new Date("2026-12-03T00:00:00.000Z"),
    );
    expect(getPrStatsRangeFrom("30d", now)).toEqual(
      new Date("2026-11-10T00:00:00.000Z"),
    );
    expect(getPrStatsRangeFrom("90d", now)).toEqual(
      new Date("2026-09-11T00:00:00.000Z"),
    );
    expect(getPrStatsRangeFrom("6m", now)).toEqual(
      new Date("2026-06-10T00:00:00.000Z"),
    );
    expect(getPrStatsRangeFrom("12m", now)).toEqual(
      new Date("2025-12-10T00:00:00.000Z"),
    );
  });

  it("never asks for more than the server reads per week", () => {
    for (const range of prStatsRanges) {
      const from = getPrStatsRangeFrom(range, now);
      expect(clampPrStatsFrom({ from, granularity: "week", now })).toEqual(
        from,
      );
    }
  });
});

describe("isPrStatsPerDayAvailable", () => {
  it("is what the server reads per day without clamping", () => {
    for (const range of prStatsRanges) {
      const from = getPrStatsRangeFrom(range, now);
      const readInFull =
        clampPrStatsFrom({ from, granularity: "day", now }).getTime() ===
        from.getTime();
      expect(isPrStatsPerDayAvailable(range)).toBe(readInFull);
    }
  });

  it("stops at 90 days", () => {
    expect(prStatsRanges.filter(isPrStatsPerDayAvailable)).toEqual([
      "7d",
      "30d",
      "90d",
    ]);
  });
});

describe("isPrStatsPerWeekAvailable", () => {
  it("starts at 30 days", () => {
    expect(prStatsRanges.filter(isPrStatsPerWeekAvailable)).toEqual([
      "30d",
      "90d",
      "6m",
      "12m",
    ]);
  });
});

describe("parsePrStatsFilters", () => {
  it("defaults to the user's own pull requests per week over 90 days", () => {
    expect(parsePrStatsFilters({})).toEqual(defaultPrStatsFilters);
    expect(defaultPrStatsFilters).toEqual({
      scope: "me",
      repos: [],
      granularity: "week",
      range: "90d",
      includeBots: false,
      workingDaysOnly: true,
    });
  });

  it("reads every filter", () => {
    expect(
      parsePrStatsFilters({
        scope: "team",
        team: "frontend",
        repo: ["api", "web"],
        by: "day",
        range: "30d",
        bots: "1",
        days: "all",
      }),
    ).toEqual({
      scope: "team",
      team: "frontend",
      repos: ["api", "web"],
      granularity: "day",
      range: "30d",
      includeBots: true,
      workingDaysOnly: false,
    });
  });

  it("reads a single repository, and each repository once", () => {
    expect(parsePrStatsFilters({ repo: "api" }).repos).toEqual(["api"]);
    expect(parsePrStatsFilters({ repo: ["api", "", "api"] }).repos).toEqual([
      "api",
    ]);
  });

  it("falls back to the default for a value it does not know", () => {
    expect(
      parsePrStatsFilters({
        scope: "everyone",
        by: "month",
        range: "5y",
        bots: "yes",
        days: "none",
      }),
    ).toEqual(defaultPrStatsFilters);
  });

  it("needs a team for the team scope, and forgets a team without it", () => {
    expect(parsePrStatsFilters({ scope: "team" }).scope).toBe("me");
    expect(parsePrStatsFilters({ scope: "team", team: "" }).scope).toBe("me");
    expect(parsePrStatsFilters({ scope: "account", team: "frontend" })).toEqual(
      { ...defaultPrStatsFilters, scope: "account" },
    );
  });

  it("goes back to per week over a range per day cannot show", () => {
    expect(parsePrStatsFilters({ by: "day", range: "12m" }).granularity).toBe(
      "week",
    );
    expect(parsePrStatsFilters({ by: "day", range: "90d" }).granularity).toBe(
      "day",
    );
  });

  it("is per day over 7 days, whatever is asked", () => {
    expect(parsePrStatsFilters({ range: "7d" })).toEqual({
      ...defaultPrStatsFilters,
      granularity: "day",
      range: "7d",
    });
    expect(parsePrStatsFilters({ by: "week", range: "7d" }).granularity).toBe(
      "day",
    );
  });

  it("takes the first value of a parameter written twice", () => {
    expect(
      parsePrStatsFilters({ scope: ["account", "me"], range: ["6m", "30d"] }),
    ).toEqual({ ...defaultPrStatsFilters, scope: "account", range: "6m" });
  });
});

describe("toPrStatsFilterParams", () => {
  it("unsets every default", () => {
    expect(toPrStatsFilterParams(defaultPrStatsFilters)).toEqual({
      scope: undefined,
      team: undefined,
      repo: undefined,
      by: undefined,
      range: undefined,
      bots: undefined,
      days: undefined,
    });
  });

  it("keeps the bots with the scope of the user: they may review a bot's pull request", () => {
    expect(
      toPrStatsFilterParams({ ...defaultPrStatsFilters, includeBots: true })
        .bots,
    ).toBe("1");
  });

  it("writes what parsePrStatsFilters reads back", () => {
    const filters: PrStatsFilters[] = [
      defaultPrStatsFilters,
      {
        scope: "team",
        team: "frontend",
        repos: ["api", "web"],
        granularity: "day",
        range: "30d",
        includeBots: true,
        workingDaysOnly: true,
      },
      {
        scope: "account",
        repos: ["api"],
        granularity: "week",
        range: "12m",
        includeBots: false,
        workingDaysOnly: false,
      },
    ];
    for (const each of filters) {
      expect(parsePrStatsFilters(toPrStatsFilterParams(each))).toEqual(each);
    }
  });
});

describe("prStatsFiltersForAccount", () => {
  const filters: PrStatsFilters = {
    scope: "team",
    team: "frontend",
    repos: ["api"],
    granularity: "day",
    range: "30d",
    includeBots: true,
    workingDaysOnly: true,
  };

  it("forgets the team and the repositories of the account left", () => {
    expect(prStatsFiltersForAccount(filters, "reviewflow")).toEqual({
      scope: "me",
      repos: [],
      granularity: "day",
      range: "30d",
      includeBots: true,
      workingDaysOnly: true,
    });
  });

  it("keeps everyone's pull requests from an account to another", () => {
    expect(
      prStatsFiltersForAccount({ ...filters, scope: "account" }, "reviewflow")
        .scope,
    ).toBe("account");
  });

  it("only has the user's own pull requests across accounts", () => {
    expect(
      prStatsFiltersForAccount({ ...filters, scope: "account" }, undefined)
        .scope,
    ).toBe("me");
  });
});

describe("prStatsFiltersForRange", () => {
  it("keeps per day while the range can show it", () => {
    expect(
      prStatsFiltersForRange(
        { ...defaultPrStatsFilters, granularity: "day" },
        "30d",
      ),
    ).toEqual({ ...defaultPrStatsFilters, granularity: "day", range: "30d" });
  });

  it("goes to per day over 7 days", () => {
    expect(prStatsFiltersForRange(defaultPrStatsFilters, "7d")).toEqual({
      ...defaultPrStatsFilters,
      granularity: "day",
      range: "7d",
    });
  });

  it("goes back to per week over a longer range", () => {
    expect(
      prStatsFiltersForRange(
        { ...defaultPrStatsFilters, granularity: "day" },
        "6m",
      ),
    ).toEqual({ ...defaultPrStatsFilters, granularity: "week", range: "6m" });
  });
});
