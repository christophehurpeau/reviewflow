import type { LabelRole } from "@reviewflow/modules";
import { reviewflowName } from "#/reviewflowName.ts";

const labelRoleTitles: Record<LabelRole, string> = {
  "review/auto-approve": "Auto-approve",
  "checks/in-progress": "Checks in progress",
  "checks/failed": "Checks failed",
  "checks/passed": "Checks passed",
  "code/needs-review": "Needs review",
  "code/review-requested": "Review requested",
  "code/changes-requested": "Changes requested",
  "code/approved": "Approved",
  "merge/automerge": "Automerge",
  "merge/skip-ci": "Skip CI",
  "merge/update-branch": "Update branch",
  "merge/bypass-progress": "Bypass progress",
  "breaking-changes": "Breaking changes",
};

export const labelRoleTitle = (role: LabelRole): string =>
  labelRoleTitles[role];

const labelRoleDescriptions: Record<LabelRole, string> = {
  "review/auto-approve": `Added, ${reviewflowName} approves the pull request as the auto-approve label option allows.`,
  "checks/in-progress": `${reviewflowName} adds it while checks run.`,
  "checks/failed": `${reviewflowName} adds it while a check fails.`,
  "checks/passed": `${reviewflowName} adds it once every check passed.`,
  "code/needs-review": `${reviewflowName} adds it while the pull request misses a review.`,
  "code/review-requested": `${reviewflowName} adds it while a review is requested.`,
  "code/changes-requested": `${reviewflowName} adds it while changes are requested.`,
  "code/approved": `${reviewflowName} adds it once the pull request is approved.`,
  "merge/automerge": `Added, ${reviewflowName} merges the pull request once it is ready.`,
  "merge/skip-ci": "Added, the automerge commit skips the CI.",
  "merge/update-branch": `Added, ${reviewflowName} updates the branch with its base, then removes it.`,
  "merge/bypass-progress": `Added, the ${reviewflowName} status passes whatever the steps, letting the pull request be merged.`,
  "breaking-changes": `${reviewflowName} adds it when a commit announces a breaking change.`,
};

export const labelRoleDescription = (role: LabelRole): string =>
  labelRoleDescriptions[role];
