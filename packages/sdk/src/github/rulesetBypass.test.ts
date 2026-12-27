import { describe, expect, it, vi } from "vitest";
import type { GhBranchRule, GhMergeProtections } from "./rulesetBypass.ts";
import { canBypassRulesets, rulesetsHoldingMerge } from "./rulesetBypass.ts";
import type { GitHubTransport } from "./transport.ts";

const rule = (
  type: string,
  databaseId: number,
  enforcement = "ACTIVE",
): GhBranchRule => ({ type, repositoryRuleset: { databaseId, enforcement } });

const protections = (
  overrides: Partial<GhMergeProtections> = {},
  rules: GhBranchRule[] = [rule("PULL_REQUEST", 1)],
): GhMergeProtections => ({
  state: "OPEN",
  isDraft: false,
  mergeStateStatus: "BLOCKED",
  viewerCanMergeAsAdmin: false,
  baseRef: { branchProtectionRule: null, rules: { nodes: rules } },
  ...overrides,
});

describe("rulesetsHoldingMerge", () => {
  it("names once each active ruleset that can hold a merge", () => {
    expect(
      rulesetsHoldingMerge(
        protections({}, [
          rule("DELETION", 3),
          rule("NON_FAST_FORWARD", 3),
          rule("COPILOT_CODE_REVIEW", 4),
          rule("PULL_REQUEST", 5, "EVALUATE"),
          rule("PULL_REQUEST", 1),
          rule("REQUIRED_STATUS_CHECKS", 1),
          rule("REQUIRED_SIGNATURES", 2),
        ]),
      ),
    ).toEqual([1, 2]);
  });

  it("asks nothing when GitHub's field settles it or nothing is blocked", () => {
    const nothingToAsk: Partial<GhMergeProtections>[] = [
      { viewerCanMergeAsAdmin: true },
      { state: "MERGED" },
      { isDraft: true },
      { mergeStateStatus: "CLEAN" },
      { mergeStateStatus: "DIRTY" },
      { baseRef: null },
      {
        baseRef: {
          branchProtectionRule: { id: "BPR" },
          rules: { nodes: [rule("PULL_REQUEST", 1)] },
        },
      },
    ];
    for (const overrides of nothingToAsk) {
      expect(rulesetsHoldingMerge(protections(overrides))).toEqual([]);
    }
  });
});

describe("canBypassRulesets", () => {
  const repo = { owner: "reviewflow", name: "app" };

  const transportAnswering = (bypassById: Record<string, string>) => {
    const text = vi.fn<GitHubTransport["text"]>(({ path }) => {
      const bypass = bypassById[path.split("/").at(-1) ?? ""];
      return bypass === undefined
        ? Promise.reject(new Error("HTTP 502"))
        : Promise.resolve(JSON.stringify({ current_user_can_bypass: bypass }));
    });
    const transport: GitHubTransport = {
      graphql: vi.fn(),
      rest: vi.fn(),
      text,
    };
    return { transport, text };
  };

  it("needs a bypass of every ruleset", async () => {
    const { transport } = transportAnswering({
      1: "pull_requests_only",
      2: "exempt",
      3: "always",
      4: "never",
    });
    expect(await canBypassRulesets(transport, repo, [1, 2, 3])).toBe(true);
    expect(await canBypassRulesets(transport, repo, [1, 4])).toBe(false);
  });

  it("asks GitHub once per ruleset, but again after a failure", async () => {
    const answers: Record<string, string> = { 1: "always" };
    const { transport, text } = transportAnswering(answers);
    await canBypassRulesets(transport, repo, [1]);
    await canBypassRulesets(transport, repo, [1]);
    expect(text).toHaveBeenCalledTimes(1);
    expect(text).toHaveBeenCalledWith({
      path: "repos/reviewflow/app/rulesets/1",
      accept: "application/vnd.github+json",
    });

    expect(await canBypassRulesets(transport, repo, [2])).toBe(false);
    answers["2"] = "always";
    expect(await canBypassRulesets(transport, repo, [2])).toBe(true);
  });
});
