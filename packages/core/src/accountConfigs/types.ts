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

export interface Config<TeamNames extends string = any> {
  autoReviewers?: string[];
  ignoreRepoPattern?: string;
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
