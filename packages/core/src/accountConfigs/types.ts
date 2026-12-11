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
 * again when one is added back or a human approves.
 */
export interface ApproveOnLabel<TeamNames extends string = any> {
  labelNames: string[];
  repositoryNames: string[];
  /**
   * When set, the label approves only while every commit is authored by a
   * member of one of these teams (or by this bot, updating the branch): a
   * commit pushed by anyone else makes the bot request changes, as removing
   * the label does.
   */
  commitAuthorsTeams?: TeamNames[];
}

export interface Config<TeamNames extends string = any> {
  autoAssignToCreator?: boolean;
  autoReviewers?: string[];
  cleanTitle?: boolean | "conventionalCommit";
  lintPullRequestTitleWithConventionalCommit?: RegExp | boolean;
  ignoreRepoPattern?: string;
  requiresReviewRequest?: boolean;
  approveOnLabel?: ApproveOnLabel<TeamNames>;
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

  botUsers?: string[];
  teams: Record<TeamNames, Team>;

  labels: LabelsConfig;
  defaultDmSettings?: Partial<Record<MessageCategory, boolean>>;
}
