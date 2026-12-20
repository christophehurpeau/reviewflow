import type {
  RepositorySettings,
  RepositorySettingsQueryResult,
} from "@reviewflow/core";

export function createRepositorySettings({
  repository,
  rulesets,
}: RepositorySettingsQueryResult): RepositorySettings {
  const defaultBranch = repository.defaultBranchRef?.name ?? null;
  const defaultBranchProtectionRules =
    repository.branchProtectionRules.nodes.find((node) =>
      node.matchingRefs.nodes.some(({ name }) => name === defaultBranch),
    );
  return {
    defaultBranch,
    deleteBranchOnMerge: repository.deleteBranchOnMerge,
    allowAutoMerge: repository.autoMergeAllowed,
    allowRebaseMerge: repository.rebaseMergeAllowed,
    allowSquashMerge: repository.squashMergeAllowed,
    allowMergeCommit: repository.mergeCommitAllowed,
    defaultBranchProtectionRules:
      !defaultBranchProtectionRules && !rulesets.requiresConversationResolution
        ? null
        : {
            requiresStatusChecks:
              defaultBranchProtectionRules?.requiresStatusChecks,
            requiresConversationResolution:
              !!defaultBranchProtectionRules?.requiresConversationResolution ||
              rulesets.requiresConversationResolution,
            // requiredStatusChecks:
            //   defaultBranchProtectionRules.requiredStatusChecks,
          },
    lastUpdated: new Date(),
  };
}

export function isSettingsLastUpdatedExpired({
  lastUpdated,
}: RepositorySettings): boolean {
  if (!lastUpdated) return false;

  const date = new Date();
  date.setMinutes(date.getMinutes() - 1);

  return lastUpdated.getTime() < date.getTime();
}
