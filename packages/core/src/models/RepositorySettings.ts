export interface RepositorySettingsQueryResult {
  repository: {
    autoMergeAllowed: boolean;
    deleteBranchOnMerge: boolean;
    /** null for an empty repository, which has no branch yet */
    defaultBranchRef: {
      name: string;
    } | null;
    mergeCommitAllowed: boolean;
    rebaseMergeAllowed: boolean;
    squashMergeAllowed: boolean;
    branchProtectionRules: {
      nodes: {
        matchingRefs: { nodes: { name: string }[] };
        requiresStatusChecks: boolean;
        requiresConversationResolution: boolean;
        // requiredStatusChecks: {
        //   app: { id: string; name: string } | null;
        //   context: string;
        // }[];
      }[];
    };
  };
  rulesets: { requiresConversationResolution: boolean };
}

export interface RepositorySettings {
  /** null for an empty repository, which has no branch yet */
  defaultBranch: string | null;
  deleteBranchOnMerge?: boolean;
  allowAutoMerge?: boolean;
  allowRebaseMerge?: boolean;
  allowSquashMerge?: boolean;
  allowMergeCommit?: boolean;
  defaultBranchProtectionRules?: {
    // requiredStatusChecks: RepositorySettingsQueryResult["repository"]["branchProtectionRules"]["nodes"][number]["requiredStatusChecks"];
    requiresStatusChecks?: RepositorySettingsQueryResult["repository"]["branchProtectionRules"]["nodes"][number]["requiresStatusChecks"];
    requiresConversationResolution?: boolean;
  } | null;
  lastUpdated?: Date;
}
