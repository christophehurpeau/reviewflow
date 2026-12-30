import type { MessageCategory } from "../dm/MessageCategory.ts";
import type {
  AccountLabels,
  LabelDefinition,
  LabelRole,
} from "./AccountLabels.ts";
import type {
  AllowedBaseBranches,
  AutoApproveLabel,
  ExperimentalFeatures,
  ForcePushWarning,
  PullRequestDefaultOptions,
  TicketLink,
  TitleTicket,
} from "./AccountOptions.ts";
import type {
  AccountOptionsFile,
  ApproveOnLabelInFile,
} from "./accountOptionsFile.ts";

/**
 * The documentation of one option, the single source of the webapp's labels
 * and descriptions, of `reviewflow.schema.json` and of
 * `docs/account-options.md`.
 */
export interface OptionDoc {
  /** the label of its field in the webapp */
  title: string;
  /** markdown limited to `code` spans: the webapp shows it as plain text */
  description: string;
  /** what only a reader of the file needs, after the description */
  inFile?: string;
}

export type FieldDocs<T> = { [Key in keyof T]-?: OptionDoc };

export interface AccountOptionsDocs {
  options: FieldDocs<AccountOptionsFile>;
  approveOnLabel: FieldDocs<ApproveOnLabelInFile>;
  autoApproveLabel: FieldDocs<AutoApproveLabel>;
  labels: FieldDocs<AccountLabels>;
  labelDefinition: FieldDocs<LabelDefinition>;
  labelRoles: Record<LabelRole, OptionDoc>;
  prDefaultOptions: FieldDocs<PullRequestDefaultOptions>;
  warnOnForcePushAfterReviewStarted: FieldDocs<ForcePushWarning>;
  experimentalFeatures: FieldDocs<ExperimentalFeatures>;
  messageCategories: Record<MessageCategory, string>;
  titleTicket: FieldDocs<TitleTicket>;
  ticketLink: FieldDocs<TicketLink>;
  allowedBaseBranches: FieldDocs<AllowedBaseBranches>;
  /** how an entry naming a repository, a team or an account is matched */
  refs: { repository: string; team: string; user: string };
  namePattern: string;
}

export const defaultAllowedFilesDescription =
  "package.json files and the npm, yarn, pnpm and bun lockfiles";

/** `reviewflowName`: the GitHub App's name, which differs on a dev app */
export const createAccountOptionsDocs = (
  reviewflowName: string,
): AccountOptionsDocs => ({
  options: {
    autoAssignToCreator: {
      title: "Assign to the author",
      description:
        "Assigns a pull request opened without assignee to its author, except from a fork. The pull request of a bot is assigned to the first person who approves it or requests changes.",
    },
    cleanTitle: {
      title: "Clean titles",
      description:
        '`true` normalizes the issue reference at the end of a pull request\'s title (`abc 123` becomes `ABC-123`), `"conventionalCommit"` also turns prefixes into conventional commit types (`Feat/` becomes `feat:`), `false` keeps titles as written.',
    },
    lintPullRequestTitleWithConventionalCommit: {
      title: "Lint titles with conventional commit",
      description:
        "A commit status checks that the title of a pull request is a conventional commit: `true` in every repository, `false` in none, a list of repositories in those only.",
    },
    requiresReviewRequest: {
      title: "Require a review on every pull request",
      description:
        "Every pull request waits in the code review step until approved, even when no review is requested.",
    },
    approveOnLabel: {
      title: "Approve on label",
      description: `${reviewflowName} approves a pull request of a rule's repositories as soon as anyone, its author included, adds one of the rule's labels, and requests changes once no rule holds anymore: whoever can add a label is trusted to approve. Each rule approves on its own: one holding is enough.`,
    },
    autoApproveLabel: {
      title: "Auto-approve label",
      description: `The review/auto-approve label makes ${reviewflowName} approve a pull request of one of these authors on the default branch, only while it is a single signed commit of theirs changing the allowed files alone, package.json files moving devDependencies within their major: whoever can add the label is trusted to request that approval. Without this option, the label approves the pull requests of bots (GitHub Apps, github-actions[bot] excepted, and the bot accounts) without these conditions. ${reviewflowName} requests the reviewers of these authors' pull requests only once the checks of their head end without that approval, and withdraws the requests it made once the approval holds again: those made by a person stay.`,
    },
    labels: {
      title: "Labels",
      description: `${reviewflowName} creates these labels in every repository of the account and keeps their name, color and description: a label changed on GitHub is set back at the next sync of its repository. A change syncs the repositories one at a time.`,
      inFile: "Absent: the stored labels are kept.",
    },
    prDefaultOptions: {
      title: "Pull request comment",
      description: `Whether each option of the ${reviewflowName} comment of a new pull request starts checked. Adding the automerge or skip-ci label checks its option whatever its default.`,
    },
    ignoredRepositories: {
      title: "Ignored repositories",
      description: `${reviewflowName} leaves the repositories with these names alone: no label, no status, no comment.`,
    },
    autoReviewers: {
      title: "Reviewers",
      description:
        "Requested as reviewers of a pull request opened without any, its author excepted.",
    },
    disableAutoMerge: {
      title: "Turn automerge off",
      description: `${reviewflowName} never merges a pull request, nor turns on GitHub's auto-merge.`,
    },
    restrictAutoMergeTo: {
      title: "Wait for the approval of some accounts",
      description:
        "Automerge waits for the approval of one of these accounts, requested as reviewers. Their own pull requests need none. A push of any other account asks for it again; on their own pull request, pushing over it is enough. Without this option, anyone's approval does.",
    },
    autoMergeRenovateWithSkipCi: {
      title: "Skip the CI of renovate's automerge",
      description:
        "Renovate adding the automerge label adds the skip-ci label too.",
    },
    disableBypassMergeFor: {
      title: "Repositories without bypass",
      description:
        "The bypass progress label is removed as soon as it is added in the repositories with these names.",
    },
    warnOnForcePushAfterReviewStarted: {
      title: "Warn on a force-push after the review started",
      description:
        "Comments this message, mentioning the pusher, when a pull request is force-pushed once its review started.",
    },
    checksAllowedToFail: {
      title: "Checks allowed to fail",
      description:
        "Checks and statuses with these names do not hold a pull request back when they fail: `codecov/*` covers codecov/patch and codecov/project.",
    },
    onlyEnforceProgressWhenAutomergeEnabled: {
      title: "Enforce the progress only while automerge is on",
      description: `The ${reviewflowName} status passes whatever the steps while automerge is off: it only holds back a pull request waiting to be merged.`,
    },
    experimentalFeatures: {
      title: "Experimental features",
      description: "Features that may change or go away.",
    },
    botUsers: {
      title: "Bot accounts",
      description:
        "Accounts treated as bots, as GitHub Apps are: the auto-approve label approves their pull requests without the auto-approve label option.",
    },
    trustedApprovalApps: {
      title: "Trusted approval apps",
      description: `GitHub Apps (\`<app-slug>[bot]\`) whose approval and requests for changes count. No other app's do, ${reviewflowName}'s excepted.`,
    },
    defaultDmSettings: {
      title: "Direct messages",
      description:
        "The Slack direct messages, and the notifications of the webapp, a member gets until they choose in their preferences.",
      inFile: "By category: a category left out takes its default.",
    },
    titleTicket: {
      title: "Require a ticket at the end of titles",
      description:
        "The title of a pull request ends with a ticket key (letters, a dash, digits: GEN-123) or a marker saying there is none. A commit status reports it, and the ticket is linked in the pull request's comment. Bots' pull requests pass.",
    },
    requireDescription: {
      title: "Require a description",
      description:
        "A person's pull request whose body holds nothing but headings and comments fails the lint.",
    },
    suggestBranchName: {
      title: "Suggest the branch name",
      description:
        "A branch-name status suggests the branch name matching the title, as type/scope/subject: `feat(api): add x` gives feat/api/add-x.",
    },
    allowedBaseBranches: {
      title: "Restrict the base branches",
      description: "A pull request targeting another branch fails the lint.",
    },
    publicHolidays: {
      title: "Public holidays",
      description:
        "The delays of the stats leave out weekends and the public holidays of this country, in its time zone. Absent: weekends only, in UTC.",
      inFile:
        "An ISO 3166 country code, such as FR, or FR-57 for a region having holidays of its own.",
    },
  },
  approveOnLabel: {
    labelNames: {
      title: "Labels",
      description: "Adding any of these labels approves.",
    },
    repositories: {
      title: "Repositories",
      description: "The repositories the rule applies to.",
    },
    commitAuthorsTeams: {
      title: "Only commits of members of some teams",
      description:
        "The rule then holds only while every commit is authored, and every push made, by a member of these teams.",
      inFile: "Orgs only.",
    },
    slackChannelOnMerge: {
      title: "Slack channel on merge",
      description: `The id of a Slack channel, such as C0123ABCD, where ${reviewflowName} posts once a pull request carrying one of the rule's labels is merged. Invite the ${reviewflowName} bot to the channel first.`,
    },
  },
  autoApproveLabel: {
    authors: {
      title: "Approve the pull requests of these authors",
      description: "GitHub accounts, such as renovate[bot].",
    },
    allowedFiles: {
      title: "Allowed files",
      description: `Glob patterns of the files the pull request may change. Absent: ${defaultAllowedFilesDescription}.`,
    },
  },
  labels: {
    roles: {
      title: "Labels with a behavior",
      description: `The label behind each behavior of ${reviewflowName}, by role. Without a role's label, ${reviewflowName} does not do what it stands for.`,
    },
    extra: {
      title: "Extra labels",
      description:
        "Labels without behavior, kept in every repository by name: renaming one creates the new label, and the old one stays until it is added to the labels to remove.",
    },
    toRemove: {
      title: "Labels to remove",
      description: `${reviewflowName} deletes the labels with these names from every repository, removing them from their issues and pull requests.`,
    },
  },
  labelDefinition: {
    name: {
      title: "Name",
      description:
        "At most 50 characters, without leading or trailing spaces, unique among the labels case aside. GitHub emoji codes such as `:warning:` are allowed.",
    },
    color: {
      title: "Color",
      description: "Written `#rrggbb`.",
    },
    description: {
      title: "Description",
      description: `Shown on GitHub, followed by a mark of ${reviewflowName}.`,
    },
  },
  labelRoles: {
    "review/auto-approve": {
      title: "Auto-approve",
      description: `Added, ${reviewflowName} approves the pull request as the auto-approve label option allows.`,
    },
    "checks/in-progress": {
      title: "Checks in progress",
      description: `${reviewflowName} adds it while checks run.`,
    },
    "checks/failed": {
      title: "Checks failed",
      description: `${reviewflowName} adds it while a check fails.`,
    },
    "checks/passed": {
      title: "Checks passed",
      description: `${reviewflowName} adds it once every check passed.`,
    },
    "code/needs-review": {
      title: "Needs review",
      description: `${reviewflowName} adds it while the pull request misses a review.`,
    },
    "code/review-requested": {
      title: "Review requested",
      description: `${reviewflowName} adds it while a review is requested.`,
    },
    "code/changes-requested": {
      title: "Changes requested",
      description: `${reviewflowName} adds it while changes are requested.`,
    },
    "code/approved": {
      title: "Approved",
      description: `${reviewflowName} adds it once the pull request is approved.`,
    },
    "merge/automerge": {
      title: "Automerge",
      description: `Added, ${reviewflowName} merges the pull request once it is ready.`,
    },
    "merge/skip-ci": {
      title: "Skip CI",
      description: "Added, the automerge commit skips the CI.",
    },
    "merge/update-branch": {
      title: "Update branch",
      description: `Added, ${reviewflowName} updates the branch with its base, then removes it.`,
    },
    "merge/bypass-progress": {
      title: "Bypass progress",
      description: `Added, the ${reviewflowName} status passes whatever the steps, letting the pull request be merged.`,
    },
    "breaking-changes": {
      title: "Breaking changes",
      description: `${reviewflowName} adds it when a commit announces a breaking change.`,
    },
  },
  prDefaultOptions: {
    autoMerge: { title: "Automerge", description: "Merge once ready." },
    autoMergeWithSkipCi: {
      title: "Skip the CI of the automerge commit",
      description: "The merge commit skips the CI.",
    },
    deleteAfterMerge: {
      title: "Delete the branch once merged, unless it comes from a fork",
      description:
        "The branch is deleted once merged, unless it comes from a fork.",
    },
  },
  warnOnForcePushAfterReviewStarted: {
    message: {
      title: "Message",
      description: "The comment, after the mention of the pusher.",
    },
    repositories: {
      title: "Repositories warned",
      description: "Name patterns. Absent: every repository.",
    },
  },
  experimentalFeatures: {
    conventionalCommitBangBreakingChange: {
      title: "Mark breaking changes in conventional commit titles",
      description:
        "A breaking change announced in a commit adds `!` to a conventional commit title, so that a squash merge keeps it.",
    },
    autoCloseAbandonedPrs: {
      title: "Close abandoned renovate pull requests",
      description: "Closes the pull requests renovate titles ` - abandoned`.",
    },
  },
  messageCategories: {
    "pr-checksAndStatuses": "Your PR has failed checks or statuses",
    "pr-lifecycle": "Your PR is closed, merged, reopened",
    "pr-lifecycle-follow":
      "Someone closed, merged, reopened a PR you're reviewing",
    "pr-review": "You are assigned to a review, someone reviewed your PR",
    "pr-review-follow": "Someone reviewed a PR you're also reviewing",
    "pr-comment": "Someone commented on your PR",
    "pr-comment-bots": "A bot commented on your PR",
    "pr-comment-follow": "Someone commented on a PR you're reviewing",
    "pr-comment-follow-bots": "A bot commented on a PR you're reviewing",
    "pr-comment-mention": "Someone mentioned you in a PR",
    "pr-comment-thread": "Someone replied to a discussion you're in",
    "pr-merge-conflicts": "Your PR has a merge conflict",
    "commit-comment": "Someone commented on your commit",
    "commit-comment-bots": "A bot commented on your commit",
    "commit-comment-follow": "Someone commented on a commit you also commented",
    "commit-comment-follow-bots":
      "A bot commented on a commit you also commented",
    "commit-comment-mention": "Someone mentioned you in a commit comment",
    "issue-comment-mention": "Someone mentioned you in an issue comment",
  },
  titleTicket: {
    toolName: {
      title: "Tool",
      description: "The ticket tool, shown in the status: Notion, Jira.",
    },
    noun: {
      title: "What a ticket is called",
      description: "What a ticket is called in the tool: ticket, issue.",
    },
    exampleKey: {
      title: "Example key",
      description: "Shown in the failure: GEN-0000.",
    },
    statusName: {
      title: "Status name",
      description: "The name of the commit status, such as notion-ticket.",
    },
    noTicketMarkers: {
      title: "Markers of no ticket",
      description:
        "Written at the end of the title instead of a key: `[no ticket]`.",
    },
    links: {
      title: "Links",
      description:
        "The first link whose key prefix the key starts with is used; an empty prefix matches every key. `{key}` in the URL is replaced by the key. None: the ticket is not linked.",
    },
    excludedRepositories: {
      title: "Repositories without ticket",
      description: "Name patterns of the repositories not checked.",
    },
  },
  ticketLink: {
    keyPrefix: {
      title: "Key prefix",
      description: "Empty: any key.",
    },
    url: {
      title: "URL",
      description: "`{key}` is replaced by the key.",
    },
  },
  allowedBaseBranches: {
    patterns: {
      title: "Allowed base branches",
      description: "Name patterns of the branches a pull request may target.",
    },
    helpUrl: {
      title: "Help link (optional)",
      description: "Linked from the failure, to explain why.",
    },
  },
  refs: {
    repository:
      'A repository of the account, `{ "id": 123, "name": "api" }`. It is matched by its id, the name kept for reading: a repository can be renamed. Written by hand, the name alone is enough: the id is looked up on the next push and written back.',
    team: 'A team of the org, `{ "id": 123, "name": "backend" }`, matched by its id like a repository. Written by hand, the name alone is enough.',
    user: 'A GitHub account, `{ "id": 123, "login": "octocat" }`. It is matched by its id: a login can be renamed, then registered by another account. Written by hand, the login alone is enough: the id is looked up on the next push and written back.',
  },
  namePattern:
    "`*` stands for any characters, none included: `infra-*` matches infra-api and infra-, not old-infra-api. A pattern without `*` matches that name only. Case does not matter.",
});
