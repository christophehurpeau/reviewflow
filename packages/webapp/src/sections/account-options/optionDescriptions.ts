import { reviewflowName } from "#/reviewflowName.ts";

export const autoAssignDescription =
  "Assigns a pull request opened without assignee to its author, except from a fork.";

export const requiresReviewRequestDescription =
  "Every pull request waits in the code review step until approved, even when no review is requested.";

export const approveOnLabelDescription = `${reviewflowName} approves a pull request of a rule's repositories as soon as anyone, its author included, adds one of the rule's labels, and requests changes once no rule holds anymore: whoever can add a label is trusted to approve.`;

export const commitAuthorsTeamsDescription =
  "The rule then holds only while every commit is authored, and every push made, by a member of these teams.";

export const autoApproveLabelDescription = `The review/auto-approve label makes ${reviewflowName} approve a pull request of one of these authors on the default branch, only while it is a single signed commit of theirs changing the allowed files alone, package.json files moving devDependencies within their major: whoever can add the label is trusted to request that approval.`;

export const defaultAllowedFilesDescription =
  "package.json files and the npm, yarn, pnpm and bun lockfiles";

export const savesBlockedText = (reason: string): string =>
  `Saves are blocked: the repository's reviewflow.json diverged from these options (${reason}). An owner's push that applies, or overwriting the repository from the repository sync, lifts it.`;

export const labelsDescription = `${reviewflowName} creates these labels in every repository of the account and keeps their name, color and description: a label changed on GitHub is set back at the next sync of its repository. A change here syncs the repositories one at a time.`;

export const extraLabelsDescription =
  "Labels without behavior, kept in every repository by name: renaming one here creates the new label, and the old one stays until it is added to the labels to remove.";

export const labelsToRemoveDescription = `${reviewflowName} deletes the labels with these names from every repository, removing them from their issues and pull requests.`;

export const prDefaultOptionsDescription = `Whether each option of the ${reviewflowName} comment of a new pull request starts checked. Adding the automerge or skip-ci label checks its option whatever its default.`;

export const prDefaultAutoMergeLabel = "Automerge";

export const prDefaultAutoMergeWithSkipCiLabel =
  "Skip the CI of the automerge commit";

export const prDefaultDeleteAfterMergeLabel =
  "Delete the branch once merged, unless it comes from a fork";

export const namePatternDescription =
  "`*` stands for any characters, none included: `infra-*` matches infra-api and infra-, not old-infra-api. A pattern without `*` matches that name only. Case does not matter.";

export const ignoredRepositoriesDescription = `${reviewflowName} leaves the repositories with these names alone: no label, no status, no comment.`;

export const autoReviewersDescription =
  "Requested as reviewers of a pull request opened without any, its author excepted.";

export const disableAutoMergeDescription = `${reviewflowName} never merges a pull request, nor turns on GitHub's auto-merge.`;

export const restrictAutoMergeToDescription =
  "Automerge waits for the approval of one of these accounts, requested as reviewers. Their own pull requests need none.";

export const autoMergeRenovateWithSkipCiDescription =
  "Renovate adding the automerge label adds the skip-ci label too.";

export const onlyEnforceProgressDescription = `The ${reviewflowName} status passes whatever the steps while automerge is off: it only holds back a pull request waiting to be merged.`;

export const disableBypassMergeForDescription =
  "The bypass progress label is removed as soon as it is added in the repositories with these names.";

export const forcePushWarningDescription =
  "Comments this message, mentioning the pusher, when a pull request is force-pushed once its review started.";

export const checksAllowedToFailDescription =
  "Checks and statuses with these names do not hold a pull request back when they fail: `codecov/*` covers codecov/patch and codecov/project.";

export const botUsersDescription =
  "Accounts treated as bots, as GitHub Apps are: the auto-approve label approves their pull requests without the auto-approve label option.";

export const trustedApprovalAppsDescription = `GitHub Apps (\`<app-slug>[bot]\`) whose approval counts. No other app's approval does, ${reviewflowName}'s excepted.`;

export const defaultDmSettingsDescription =
  "The direct messages a member gets until they choose in their preferences.";

export const conventionalCommitBangDescription =
  "A breaking change announced in a commit adds `!` to a conventional commit title, so that a squash merge keeps it.";

export const autoCloseAbandonedPrsDescription =
  "Closes the pull requests renovate titles ` - abandoned`.";

export const titleTicketDescription =
  "The title of a pull request ends with a ticket key (letters, a dash, digits: GEN-123) or a marker saying there is none. A commit status reports it, and the ticket is linked in the pull request's comment. Bots' pull requests pass.";

export const ticketLinksDescription =
  "The first link whose key prefix the key starts with is used; an empty prefix matches every key. `{key}` in the URL is replaced by the key.";

export const requireDescriptionDescription =
  "A person's pull request whose body holds nothing but headings and comments fails the lint.";

export const suggestBranchNameDescription =
  "A branch-name status suggests the branch name matching the title, as type/scope/subject: `feat(api): add x` gives feat/api/add-x.";

export const allowedBaseBranchesDescription =
  "A pull request targeting another branch fails the lint.";
