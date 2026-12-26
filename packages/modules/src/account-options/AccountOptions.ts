import type { MessageCategory } from "../dm/MessageCategory.ts";
import type { AccountLabels } from "./AccountLabels.ts";
import { defaultAccountLabels } from "./AccountLabels.ts";

/** matched by `id`: a repository can be renamed, `name` is for display */
export interface RepositoryRef {
  id: number;
  name: string;
}

/** a GitHub team of the org, matched by `id`: `name` is for display */
export interface TeamRef {
  id: number;
  name: string;
}

/** matched by `id`: a login can be renamed, then registered by another account */
export interface UserRef {
  id: number;
  login: string;
}

/**
 * A rule making the bot approve a pull request of one of `repositories` when
 * anyone adds one of `labelNames`, its author included: only configure a label
 * whoever can add it is trusted to. Does not enable automerge. Once none of
 * the rules of the repository whose label is on the pull request holds (all
 * their labels removed, or their commit authors check failing), the bot
 * requests changes, waiting for a human review, and approves again when one
 * holds. A human approval in the meantime makes it dismiss its own review
 * instead, so that it does not count as a second approval.
 */
export interface ApproveOnLabel {
  labelNames: string[];
  repositories: RepositoryRef[];
  /**
   * Orgs only. When set, the rule holds only while every commit is
   * authored by a member of one of these teams (or by this bot, updating the
   * branch), and only they pushed to the branch since it was last created or
   * force-pushed: a commit or a push by anyone else makes the bot request
   * changes, as removing the label does.
   */
  commitAuthorsTeams?: TeamRef[];
  /**
   * The id of a Slack channel (`C0123ABCD`) where the bot posts once a pull request of the rule's
   * repositories is merged carrying one of its labels. The account's Slack bot must be a member
   * of the channel.
   */
  slackChannelOnMerge?: string;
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
  /** the bots whose pull requests the label approves, such as `renovate[bot]` */
  authors: UserRef[];
  /**
   * glob patterns (`path.matchesGlob`) of the files the pull request may
   * change; default: `package.json` files and the npm, yarn, pnpm and bun
   * lockfiles
   */
  allowedFiles?: string[];
}

/**
 * Whether each option of the reviewflow comment of a pull request is checked
 * until someone changes it. The automerge and skip-ci labels check their
 * option whatever their default.
 */
export interface PullRequestDefaultOptions {
  autoMerge: boolean;
  autoMergeWithSkipCi: boolean;
  /** the branch is deleted once merged, unless it comes from a fork */
  deleteAfterMerge: boolean;
}

/** Warns in a comment whoever force-pushes once a review started. */
export interface ForcePushWarning {
  /** name patterns, see `matchesNamePattern`; absent: every repository */
  repositories?: string[];
  message: string;
}

export interface ExperimentalFeatures {
  /**
   * A breaking change announced in a commit adds `!` to a conventional
   * commit title, so that a squash merge keeps it.
   */
  conventionalCommitBangBreakingChange: boolean;
  /** closes the pull requests renovate titles ` - abandoned` */
  autoCloseAbandonedPrs: boolean;
}

/** The link of a ticket key starting with `keyPrefix`. */
export interface TicketLink {
  /** empty: any key */
  keyPrefix: string;
  /** `{key}` is replaced by the key */
  url: string;
}

/**
 * A ticket key (`GEN-123`, letters, a dash, digits) or a marker ends the title
 * of a pull request: a commit status says whether it does, and links the
 * ticket in the pull request's comment. The pull requests of bots pass.
 */
export interface TitleTicket {
  /** the name of the commit status, such as `notion-ticket` */
  statusName: string;
  /** the tool, shown in the status: `Notion`, `Jira` */
  toolName: string;
  /** what a ticket is called there: `ticket`, `issue` */
  noun: string;
  /** shown in the failure: `GEN-0000` */
  exampleKey: string;
  /** written instead of a key when there is no ticket: `[no ticket]` */
  noTicketMarkers: string[];
  /** the first whose prefix the key starts with links it; none: no link */
  links: TicketLink[];
  /** name patterns, see `matchesNamePattern`: not checked there */
  excludedRepositories: string[];
}

/** The branches a pull request should target; any other fails the lint. */
export interface AllowedBaseBranches {
  /** name patterns, see `matchesNamePattern` */
  patterns: string[];
  /** linked from the failure, to explain why */
  helpUrl?: string;
}

/** The options of an account its owners edit in reviewflow. */
export interface AccountOptions {
  autoAssignToCreator: boolean;
  cleanTitle: boolean | "conventionalCommit";
  /** `true`: every repository, `false`: none */
  lintPullRequestTitleWithConventionalCommit: boolean | RepositoryRef[];
  requiresReviewRequest: boolean;
  /** each rule approves on its own: a pull request needs only one to hold */
  approveOnLabel?: ApproveOnLabel[];
  autoApproveLabel?: AutoApproveLabel;
  labels: AccountLabels;
  prDefaultOptions: PullRequestDefaultOptions;
  /** name patterns, see `matchesNamePattern`: reviewflow leaves these repositories alone */
  ignoredRepositories: string[];
  /** requested as reviewers of a pull request opened without any, its author excepted */
  autoReviewers: UserRef[];
  /** the bot never merges, nor sets GitHub's auto-merge */
  disableAutoMerge: boolean;
  /**
   * Automerge waits for the approval of one of them, the author's own pull
   * request excepted. Absent: anyone's approval does.
   */
  restrictAutoMergeTo?: UserRef[];
  /** the automerge label added by renovate also adds the skip-ci label */
  autoMergeRenovateWithSkipCi: boolean;
  /** name patterns, see `matchesNamePattern`: the bypass progress label is removed there */
  disableBypassMergeFor: string[];
  warnOnForcePushAfterReviewStarted?: ForcePushWarning;
  /** check and status names, as name patterns, see `matchesNamePattern` */
  checksAllowedToFail: string[];
  /** the progress status passes whatever the steps while automerge is off */
  onlyEnforceProgressWhenAutomergeEnabled: boolean;
  experimentalFeatures: ExperimentalFeatures;
  /** accounts treated as bots, as GitHub Apps are, see `botUsers` in the bot */
  botUsers: UserRef[];
  /**
   * The GitHub Apps (`<app-slug>[bot]`) installed by the maintainers whose
   * approval counts. No other app's approval does, except reviewflow's.
   */
  trustedApprovalApps: UserRef[];
  /** the direct messages a member receives until they choose */
  defaultDmSettings: Partial<Record<MessageCategory, boolean>>;
  titleTicket?: TitleTicket;
  /** a pull request of a person fails the lint with a body empty of anything but headings and comments */
  requireDescription: boolean;
  /**
   * A `branch-name` status suggests the branch name of the title, as
   * `type/scope/subject` (`feat(api): add x` gives `feat/api/add-x`).
   */
  suggestBranchName: boolean;
  allowedBaseBranches?: AllowedBaseBranches;
  /**
   * The public holidays the delays of the stats leave out: an ISO 3166 country
   * (`FR`), with a region having its own when there is one (`FR-57`). Absent:
   * weekends only.
   */
  publicHolidays?: string;
}

/** `FR`, `FR-57`; whether the place exists is checked by the servers */
export const publicHolidaysPattern = "^[A-Z]{2}(?:-[A-Za-z0-9]+)?$";

export const isPublicHolidaysFormat = (value: string): boolean =>
  new RegExp(publicHolidaysPattern).test(value);

/** the ids of the public and private channels of Slack */
export const slackChannelIdPattern = "^[CG][A-Z0-9]+$";

export const isSlackChannelId = (value: string): boolean =>
  new RegExp(slackChannelIdPattern).test(value);

/** the options of an account that has none stored */
export const defaultAccountOptions: Readonly<AccountOptions> = Object.freeze({
  autoAssignToCreator: true,
  cleanTitle: true,
  lintPullRequestTitleWithConventionalCommit: false,
  requiresReviewRequest: false,
  labels: defaultAccountLabels,
  prDefaultOptions: Object.freeze({
    autoMerge: false,
    autoMergeWithSkipCi: false,
    deleteAfterMerge: true,
  }),
  ignoredRepositories: [],
  autoReviewers: [],
  disableAutoMerge: false,
  autoMergeRenovateWithSkipCi: false,
  disableBypassMergeFor: [],
  checksAllowedToFail: [],
  onlyEnforceProgressWhenAutomergeEnabled: false,
  experimentalFeatures: Object.freeze({
    conventionalCommitBangBreakingChange: false,
    autoCloseAbandonedPrs: false,
  }),
  botUsers: [],
  trustedApprovalApps: [],
  defaultDmSettings: {},
  requireDescription: false,
  suggestBranchName: false,
});
