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
}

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
});
