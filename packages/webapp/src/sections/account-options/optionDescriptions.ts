import { reviewflowName } from "#/reviewflowName.ts";

export const autoAssignDescription =
  "Assigns a pull request opened without assignee to its author, except from a fork.";

export const requiresReviewRequestDescription =
  "Every pull request waits in the code review step until approved, even when no review is requested.";

export const approveOnLabelDescription = `${reviewflowName} approves a pull request of the selected repositories as soon as anyone, its author included, adds one of these labels, and requests changes once they are all removed: whoever can add the label is trusted to approve.`;

export const commitAuthorsTeamsDescription =
  "The label then approves only while every commit is authored, and every push made, by a member of these teams.";

export const autoApproveLabelDescription = `The review/auto-approve label makes ${reviewflowName} approve a pull request of one of these authors on the default branch, only while it is a single signed commit of theirs changing the allowed files alone, package.json files moving devDependencies within their major: whoever can add the label is trusted to request that approval.`;

export const defaultAllowedFilesDescription =
  "package.json files and the npm, yarn, pnpm and bun lockfiles";

export const savesBlockedText = (reason: string): string =>
  `Saves are blocked: the repository's reviewflow.json diverged from these options (${reason}). An owner's push that applies, or overwriting the repository from the repository sync, lifts it.`;
