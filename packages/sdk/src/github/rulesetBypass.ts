import type { GitHubTransport } from "./transport.ts";

export interface GhBranchRule {
  type: string;
  repositoryRuleset: { databaseId: number | null; enforcement: string } | null;
}

/** What `rulesetsHoldingMerge` reads of a pull request. */
export interface GhMergeProtections {
  state: string;
  isDraft: boolean;
  mergeStateStatus: string;
  viewerCanMergeAsAdmin: boolean;
  /** null when the base branch is gone */
  baseRef: {
    /** the classic protection; null too when the viewer may not see it */
    branchProtectionRule: { id: string } | null;
    rules: { nodes: (GhBranchRule | null)[] | null } | null;
  } | null;
}

/** Rules that never hold a merge; one unknown here is taken as holding it. */
const rulesNotHoldingMerge = new Set([
  "COPILOT_CODE_REVIEW",
  "CREATION",
  "DELETION",
  "NON_FAST_FORWARD",
]);

/**
 * The rulesets a viewer has to bypass to merge a blocked pull request, when
 * GitHub's `viewerCanMergeAsAdmin` does not settle it: it is false for who a
 * ruleset lets bypass it on pull requests only. Empty when there is nothing
 * more to ask, a classic protection being what that field does answer for.
 */
export const rulesetsHoldingMerge = ({
  state,
  isDraft,
  mergeStateStatus,
  viewerCanMergeAsAdmin,
  baseRef,
}: GhMergeProtections): number[] => {
  if (
    viewerCanMergeAsAdmin ||
    state !== "OPEN" ||
    isDraft ||
    (mergeStateStatus !== "BLOCKED" && mergeStateStatus !== "BEHIND") ||
    baseRef?.branchProtectionRule !== null
  ) {
    return [];
  }
  const ids = (baseRef.rules?.nodes ?? []).flatMap((rule) => {
    if (rule === null || rulesNotHoldingMerge.has(rule.type)) return [];
    const { repositoryRuleset: ruleset } = rule;
    return ruleset?.enforcement === "ACTIVE" && ruleset.databaseId !== null
      ? [ruleset.databaseId]
      : [];
  });
  return [...new Set(ids)];
};

const bypassTtlMs = 5 * 60 * 1000;

interface CachedBypass {
  readAt: number;
  canBypass: Promise<boolean>;
}

/** Per transport, so per viewer: rulesets hardly change, pull requests are read often. */
const bypassByTransport = new WeakMap<
  GitHubTransport,
  Map<string, CachedBypass>
>();

const bypasses = new Set(["always", "exempt", "pull_requests_only"]);

const readCanBypass = async (
  transport: GitHubTransport,
  path: string,
): Promise<boolean> => {
  const ruleset = JSON.parse(
    await transport.text({ path, accept: "application/vnd.github+json" }),
  ) as { current_user_can_bypass?: string };
  return bypasses.has(ruleset.current_user_can_bypass ?? "never");
};

const canBypassRuleset = (
  transport: GitHubTransport,
  path: string,
): Promise<boolean> => {
  const cache =
    bypassByTransport.get(transport) ?? new Map<string, CachedBypass>();
  bypassByTransport.set(transport, cache);
  const cached = cache.get(path);
  if (cached !== undefined && Date.now() - cached.readAt < bypassTtlMs) {
    return cached.canBypass;
  }
  const canBypass = readCanBypass(transport, path).catch(() => {
    // not offering the bypass is the safe answer; asked again on the next read
    cache.delete(path);
    return false;
  });
  cache.set(path, { readAt: Date.now(), canBypass });
  return canBypass;
};

/** Whether the viewer may bypass every one of these rulesets, on a pull request. */
export const canBypassRulesets = async (
  transport: GitHubTransport,
  { owner, name }: { owner: string; name: string },
  rulesetIds: readonly number[],
): Promise<boolean> => {
  const answers = await Promise.all(
    rulesetIds.map((id) =>
      canBypassRuleset(
        transport,
        `repos/${owner}/${name}/rulesets/${String(id)}`,
      ),
    ),
  );
  return answers.every(Boolean);
};
