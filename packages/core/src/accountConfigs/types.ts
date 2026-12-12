import type { MessageCategory } from "@reviewflow/modules";
import type { Options } from "../prOptions.ts";

export interface StatusInfo {
  type: "failure" | "pending" | "success";
  inBody?: true;
  url?: string;
  title: string;
  summary: string;
  details?: string;
}

export type Group = Record<string, string | null>;

export interface Team {
  githubTeamName?: string;
  labels?: string[];
}

interface PrInfo {
  title: string;
}

export interface ParsePRRule {
  bot?: false;
  excludeRepositoryNames?: string[];
  regExp: RegExp;
  status?: string;
  createStatusInfo: (
    match: RegExpMatchArray | null,
    prInfo: PrInfo,
    isPrFromBot: boolean,
    repositoryName: string,
  ) => StatusInfo | null;
}

export interface ParsePR {
  title?: ParsePRRule[];
  body?: ParsePRRule[];
  head?: ParsePRRule[];
  base?: ParsePRRule[];
}

export interface LabelDescriptor {
  name: string;
  description?: string;
  color: string;
}

export type ReviewLabels =
  | "approved"
  | "changesRequested"
  | "needsReview"
  | "requested";

export type ReviewConfig = Record<ReviewLabels, string>;

export type LabelList = Record<string, LabelDescriptor>;

export interface LabelsConfig {
  legacyToRemove?: LabelList;
  list: LabelList;
  review?: ReviewConfig;
}

interface ExperimentalFeatures {
  conventionalCommitBangBreakingChange?: true;
  betterSlackify?: true;
  autoCloseAbandonedPrs?: true;
}

interface WarnOnForcePushAfterReviewStarted {
  repositoryNames?: string[];
  message: string;
}

/**
 * Makes the bot approve a pull request of one of `repositoryNames` when anyone
 * adds one of `labelNames`, its author included: only configure a label whoever
 * can add it is trusted to. Does not enable automerge. Once all of them are
 * removed, the bot requests changes, waiting for a human review, and approves
 * again when one is added back. A human approval in the meantime makes it
 * dismiss its own review instead, so that it does not count as a second
 * approval.
 */
export interface ApproveOnLabel<TeamNames extends string = any> {
  labelNames: string[];
  repositoryNames: string[];
  /**
   * When set, the label approves only while every commit is authored by a
   * member of one of these teams (or by this bot, updating the branch), and
   * only they pushed to the branch since it was last created or force-pushed:
   * a commit or a push by anyone else makes the bot request changes, as
   * removing the label does.
   */
  commitAuthorsTeams?: TeamNames[];
}

/**
 * Restricts what the auto-approve label (`review/auto-approve`) approves, and
 * lets that approval satisfy `restrictAutoMergeTo`, for the head commit it was
 * given on only. The bot approves only a pull request opened by one of
 * `authors` on the default branch, made of a single commit of theirs (and of
 * the commits of this bot, updating the branch), all signed by GitHub, whose
 * branch only they pushed to since it was last created or force-pushed, and
 * whose changes stay within `allowedFiles`. A changed `package.json` may only move existing
 * `devDependencies` within their major (0.x: within their minor), and none of
 * them may be a runtime or peer dependency of a `package.json` of the
 * repository, nor the `@types` package of one. Once that no longer holds, the
 * bot requests changes, waiting for a human review.
 */
export interface AutoApproveLabel {
  /** logins of the bots whose pull requests the label approves, such as `renovate[bot]` */
  authors: string[];
  /**
   * glob patterns (`path.matchesGlob`) of the files the pull request may
   * change; default: `package.json` files and the npm, yarn, pnpm and bun
   * lockfiles
   */
  allowedFiles?: string[];
}

export interface Config<TeamNames extends string = any> {
  autoAssignToCreator?: boolean;
  autoReviewers?: string[];
  cleanTitle?: boolean | "conventionalCommit";
  lintPullRequestTitleWithConventionalCommit?: RegExp | boolean;
  ignoreRepoPattern?: string;
  requiresReviewRequest?: boolean;
  approveOnLabel?: ApproveOnLabel<TeamNames>;
  autoApproveLabel?: AutoApproveLabel;
  autoMergeRenovateWithSkipCi?: boolean;
  disableAutoMerge?: boolean;
  restrictAutoMergeTo?: string[];
  disableBypassMergeFor?: RegExp;
  warnOnForcePushAfterReviewStarted?: WarnOnForcePushAfterReviewStarted;
  checksAllowedToFail?: string[];
  onlyEnforceProgressWhenAutomergeEnabled?: boolean;
  experimentalFeatures?: ExperimentalFeatures;
  parsePR?: ParsePR;
  prDefaultOptions: Options;

  /**
   * Accounts treated as bots. Without `autoApproveLabel`, the auto-approve
   * label approves their pull requests, as it does a GitHub App's.
   */
  botUsers?: string[];
  /**
   * Logins (`<app-slug>[bot]`) of the GitHub apps the maintainers installed
   * whose approval counts. No other app's approval does, except reviewflow's.
   */
  trustedApprovalApps?: string[];
  teams: Record<TeamNames, Team>;

  labels: LabelsConfig;
  defaultDmSettings?: Partial<Record<MessageCategory, boolean>>;
}
