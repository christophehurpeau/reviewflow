/**
 * Node-only surface: reads a pull request diff from a local git checkout.
 * Import it as `@reviewflow/sdk/git`; the root entry stays browser-safe.
 */
export { setAnalysisProcessStarter } from "./git/bindingsParser.ts";
export type { AnalysisProcess } from "./git/bindingsParser.ts";
export type { AnalysisAnswer, AnalysisJob } from "./git/analysisProtocol.ts";
export {
  ensureGitOnPath,
  git,
  gitFailedCode,
  gitOrNull,
  reasonLine,
  uninterruptibleGitSettled,
} from "./git/run.ts";
export { toNativePath } from "./git/nativePath.ts";
export type { GitOptions } from "./git/run.ts";
export { ownerRepoOfRemote, readOriginUrl } from "./git/originRemote.ts";
export type { OriginUrl } from "./git/originRemote.ts";
export {
  defaultDiffLimits,
  parseNumstat,
  readBranchDiff,
} from "./git/readBranchDiff.ts";
export type { BranchDiffScope } from "./diff/types.ts";
export type {
  BranchDiff,
  BranchDiffEnd,
  DiffLimits,
  NumstatEntry,
} from "./git/readBranchDiff.ts";
export {
  readCheckoutBranchDiff,
  readDefaultBranch,
  readHeadBranch,
  readHeadSha,
  resolveDiffBase,
} from "./git/checkoutBranchDiff.ts";
export type {
  CheckoutBranchDiffParams,
  ResolvedDiffBase,
} from "./git/checkoutBranchDiff.ts";
export {
  defaultRecentCommits,
  readCommitDiff,
  readRecentCommits,
} from "./git/checkoutCommits.ts";
export type {
  CommitDiffParams,
  RecentCommitsParams,
} from "./git/checkoutCommits.ts";
export { filterIgnoredPaths, readGitCommonDir } from "./git/ignoredPaths.ts";
export {
  isGitPath,
  isRefChange,
  watchCheckout,
  watchRepo,
} from "./git/repoWatch.ts";
export type {
  RepoChange,
  RepoWatchParams,
  WatchCheckoutParams,
} from "./git/repoWatch.ts";
export { linkBranchPullRequests } from "./git/branchPullRequests.ts";
export type { LinkBranchPullRequestsParams } from "./git/branchPullRequests.ts";
export {
  parseTrack,
  listWorktrees,
  parseWorktreeList,
  readBranches,
  readWorktreeStatuses,
} from "./git/checkoutBranches.ts";
export type { ReadBranchesParams } from "./git/checkoutBranches.ts";
export { createWorktree } from "./git/worktreeCreation.ts";
export type {
  CreateWorktreeParams,
  WorktreeSource,
} from "./git/worktreeCreation.ts";
export { commitFiles } from "./git/commitFiles.ts";
export type { CommitFilesParams } from "./git/commitFiles.ts";
export {
  countUnsavedCommits,
  deleteBranchAt,
  restoreBranchAt,
} from "./git/branchDeletion.ts";
export type {
  BranchAtCommit,
  CountUnsavedCommitsParams,
} from "./git/branchDeletion.ts";
export {
  completeWorktreeRemoval,
  listProcessesInside,
  prepareWorktreeRemoval,
  readWorktreeRemovalStatus,
} from "./git/worktreeRemoval.ts";
export type {
  PrepareWorktreeRemovalParams,
  ReadWorktreeRemovalStatusParams,
  WorktreeRemovalPlan,
} from "./git/worktreeRemoval.ts";
export {
  parseStatusV2,
  pullCheckout,
  pushCheckout,
  readCheckoutStatus,
  readCheckoutSync,
} from "./git/checkoutSync.ts";
export type {
  CheckoutFetch,
  ReadCheckoutSyncParams,
  StatusV2,
} from "./git/checkoutSync.ts";
export { groupDiffPaths, noPackages } from "./diff/groupDiffPaths.ts";
export type { IsPackage } from "./diff/groupDiffPaths.ts";
export { packagesAtTree, packagesOnDisk } from "./git/packages.ts";
export { readFileAtSha, readPullRequestDiff } from "./git/pullRequestDiff.ts";
export type { PullRequestDiffRequest } from "./git/pullRequestDiff.ts";
export { readReadingOrder } from "./git/readingOrder.ts";
export type { ReadingOrderRequest } from "./git/readingOrder.ts";
export { readWalkthroughDiff } from "./git/walkthrough.ts";
export type {
  WalkthroughDiff,
  WalkthroughDiffRequest,
} from "./git/walkthrough.ts";
export {
  createBindingsCache,
  maxTypescriptFiles,
  readImpacts,
} from "./git/readImpacts.ts";
export type { BindingsCache, ImpactsRequest } from "./git/readImpacts.ts";
export type { ModuleSummary } from "./git/moduleBindings.ts";
