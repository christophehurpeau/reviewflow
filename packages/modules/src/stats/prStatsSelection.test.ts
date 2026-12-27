import { describe, expect, it } from "vitest";
import type { OrgSummary } from "../orgs/Org.ts";
import { defaultPrStatsFilters } from "./prStatsFilters.ts";
import type { PrStatsFilters } from "./prStatsFilters.ts";
import {
  buildPrStatsAccounts,
  getPrStatsReach,
  resolvePrStatsQuery,
} from "./prStatsSelection.ts";
import type { PrStatsAccount } from "./prStatsSelection.ts";

const now = new Date("2026-12-10T15:42:00.000Z");

const org = (_id: number, login: string, paidEnabled = true): OrgSummary => ({
  _id,
  login,
  status: "active",
  allowPersonalTokens: true,
  paidEnabled,
});

const account = (
  id: number,
  login: string,
  overrides: Partial<PrStatsAccount> = {},
): PrStatsAccount => ({
  id,
  login,
  paidEnabled: true,
  isOrg: true,
  ...overrides,
});

describe("buildPrStatsAccounts", () => {
  it("lists the user's own account when installed, then their orgs", () => {
    expect(
      buildPrStatsAccounts(
        { _id: 1, login: "ada", installed: true, paidEnabled: false },
        [org(2, "octo-org")],
      ),
    ).toEqual([
      { id: 1, login: "ada", paidEnabled: false, isOrg: false },
      { id: 2, login: "octo-org", paidEnabled: true, isOrg: true },
    ]);
  });

  it("leaves out an account reviewflow is not installed on", () => {
    expect(
      buildPrStatsAccounts(
        { _id: 1, login: "ada", installed: false, paidEnabled: true },
        [org(2, "octo-org")],
      ).map(({ login }) => login),
    ).toEqual(["octo-org"]);
    expect(buildPrStatsAccounts(undefined, [])).toEqual([]);
  });
});

describe("getPrStatsReach", () => {
  const octoOrg = account(2, "octo-org");
  const reviewflow = account(3, "reviewflow", { paidEnabled: false });
  const ada = account(1, "ada", { isOrg: false, paidEnabled: false });

  it("reads the account selected when it is enabled", () => {
    expect(getPrStatsReach([ada, octoOrg, reviewflow], "octo-org")).toEqual({
      account: octoOrg,
      enabled: true,
      notEnabledLogins: [],
    });
  });

  it("does not read a selected account that is not enabled", () => {
    expect(getPrStatsReach([ada, octoOrg, reviewflow], "reviewflow")).toEqual({
      account: reviewflow,
      enabled: false,
      notEnabledLogins: ["reviewflow"],
    });
  });

  it("counts the enabled accounts and names the others when none is selected", () => {
    expect(getPrStatsReach([ada, octoOrg, reviewflow], undefined)).toEqual({
      account: undefined,
      enabled: true,
      notEnabledLogins: ["ada", "reviewflow"],
    });
  });

  it("reads nothing when no account is enabled", () => {
    expect(getPrStatsReach([ada, reviewflow], undefined)).toEqual({
      account: undefined,
      enabled: false,
      notEnabledLogins: ["ada", "reviewflow"],
    });
  });

  it("drops a login the user has no account for", () => {
    expect(getPrStatsReach([octoOrg, reviewflow], "gone").account).toBe(
      undefined,
    );
  });

  it("selects an only account, whatever the login asked", () => {
    expect(getPrStatsReach([octoOrg], undefined).account).toBe(octoOrg);
    expect(getPrStatsReach([reviewflow], "gone")).toEqual({
      account: reviewflow,
      enabled: false,
      notEnabledLogins: ["reviewflow"],
    });
  });

  it("has nothing to read without an account", () => {
    expect(getPrStatsReach([], undefined)).toEqual({
      account: undefined,
      enabled: false,
      notEnabledLogins: [],
    });
  });
});

describe("resolvePrStatsQuery", () => {
  const octoOrg = account(2, "octo-org");
  const teams = [
    { _id: 10, name: "Frontend", slug: "frontend" },
    { _id: 11, name: "Backend", slug: "backend" },
  ];
  const repositories = [
    { _id: 100, name: "api" },
    { _id: 101, name: "web" },
  ];
  const teamFilters: PrStatsFilters = {
    ...defaultPrStatsFilters,
    scope: "team",
    team: "frontend",
    includeBots: true,
  };

  it("reads the user's own pull requests across accounts when none is selected", () => {
    expect(
      resolvePrStatsQuery({
        account: undefined,
        filters: { ...teamFilters, repos: ["api"] },
        teams: undefined,
        repositories: undefined,
        now,
      }),
    ).toEqual({
      filters: { ...defaultPrStatsFilters, includeBots: true },
      from: new Date("2026-09-11T00:00:00.000Z"),
      params: {
        accountId: null,
        scope: "me",
        includeBots: true,
        granularity: "week",
        from: "2026-09-11",
      },
    });
  });

  it("names the team and the repositories by id", () => {
    expect(
      resolvePrStatsQuery({
        account: octoOrg,
        filters: { ...teamFilters, repos: ["web", "api"] },
        teams,
        repositories,
        now,
      }),
    ).toEqual({
      filters: { ...teamFilters, repos: ["api", "web"] },
      from: new Date("2026-09-11T00:00:00.000Z"),
      params: {
        accountId: 2,
        scope: "team",
        teamId: 10,
        repoIds: [100, 101],
        includeBots: true,
        granularity: "week",
        from: "2026-09-11",
      },
    });
  });

  it("asks for every repository when none is selected", () => {
    const { params } = resolvePrStatsQuery({
      account: octoOrg,
      filters: { ...defaultPrStatsFilters, scope: "account" },
      teams,
      repositories,
      now,
    });
    expect(params).toEqual({
      accountId: 2,
      scope: "account",
      includeBots: false,
      granularity: "week",
      from: "2026-09-11",
    });
  });

  it("waits for the teams before reading a team", () => {
    const resolved = resolvePrStatsQuery({
      account: octoOrg,
      filters: teamFilters,
      teams: undefined,
      repositories,
      now,
    });
    expect(resolved.params).toBe(undefined);
    expect(resolved.filters).toEqual(teamFilters);
  });

  it("waits for the repositories before reading some of them", () => {
    expect(
      resolvePrStatsQuery({
        account: octoOrg,
        filters: { ...defaultPrStatsFilters, repos: ["api"] },
        teams,
        repositories: undefined,
        now,
      }).params,
    ).toBe(undefined);
  });

  it("waits for neither when the filters name none", () => {
    expect(
      resolvePrStatsQuery({
        account: octoOrg,
        filters: defaultPrStatsFilters,
        teams: undefined,
        repositories: undefined,
        now,
      }).params,
    ).toEqual({
      accountId: 2,
      scope: "me",
      includeBots: false,
      granularity: "week",
      from: "2026-09-11",
    });
  });

  it("falls back to the user's own pull requests for a team the org does not have", () => {
    const resolved = resolvePrStatsQuery({
      account: octoOrg,
      filters: { ...teamFilters, team: "gone" },
      teams,
      repositories,
      now,
    });
    expect(resolved.filters).toEqual({
      ...defaultPrStatsFilters,
      includeBots: true,
    });
    expect(resolved.params).toMatchObject({ scope: "me", includeBots: true });
    expect(resolved.params).not.toHaveProperty("teamId");
  });

  it("has no team on the user's own account, whose teams are never read", () => {
    const resolved = resolvePrStatsQuery({
      account: account(1, "ada", { isOrg: false }),
      filters: teamFilters,
      teams: undefined,
      repositories,
      now,
    });
    expect(resolved.filters.scope).toBe("me");
    expect(resolved.params).toMatchObject({ accountId: 1, scope: "me" });
  });

  it("drops a repository the account does not have", () => {
    const resolved = resolvePrStatsQuery({
      account: octoOrg,
      filters: { ...defaultPrStatsFilters, repos: ["gone", "web"] },
      teams,
      repositories,
      now,
    });
    expect(resolved.filters.repos).toEqual(["web"]);
    expect(resolved.params?.repoIds).toEqual([101]);
  });

  it("reads every repository rather than none when all those named are gone", () => {
    const resolved = resolvePrStatsQuery({
      account: octoOrg,
      filters: { ...defaultPrStatsFilters, repos: ["gone"] },
      teams,
      repositories,
      now,
    });
    expect(resolved.filters.repos).toEqual([]);
    expect(resolved.params).not.toHaveProperty("repoIds");
  });

  it("keeps the bots asked for, whatever the scope", () => {
    expect(
      resolvePrStatsQuery({
        account: octoOrg,
        filters: { ...defaultPrStatsFilters, includeBots: true },
        teams,
        repositories,
        now,
      }).params?.includeBots,
    ).toBe(true);
  });

  it("starts where the range and the granularity say", () => {
    const perDay = resolvePrStatsQuery({
      account: octoOrg,
      filters: { ...defaultPrStatsFilters, granularity: "day", range: "30d" },
      teams,
      repositories,
      now,
    });
    expect(perDay.from).toEqual(new Date("2026-11-10T00:00:00.000Z"));
    expect(perDay.params).toMatchObject({
      granularity: "day",
      from: "2026-11-10",
    });

    const overAYear = resolvePrStatsQuery({
      account: octoOrg,
      filters: { ...defaultPrStatsFilters, range: "12m" },
      teams,
      repositories,
      now,
    });
    expect(overAYear.params?.from).toBe("2025-12-10");
  });
});
