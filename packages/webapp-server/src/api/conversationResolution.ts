import type { Repository } from "@reviewflow/core";

/**
 * Whether a merge into `baseRef` waits on every review conversation being
 * resolved, from the branch protection and rulesets the bot last read. Those
 * describe the default branch only: null for another base, and before the bot
 * has read them.
 */
export const conversationResolutionRequired = (
  settings: Repository["settings"] | undefined,
  baseRef: string | null,
): boolean | null => {
  if (settings?.defaultBranchProtectionRules === undefined) return null;
  if (baseRef !== settings.defaultBranch) return null;
  return (
    settings.defaultBranchProtectionRules?.requiresConversationResolution ===
    true
  );
};
