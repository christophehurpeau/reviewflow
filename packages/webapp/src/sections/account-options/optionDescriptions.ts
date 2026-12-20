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
