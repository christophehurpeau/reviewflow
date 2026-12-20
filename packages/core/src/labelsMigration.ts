import type { AccountLabels, LabelDefinition } from "@reviewflow/modules";
import { defaultAccountLabels } from "@reviewflow/modules";
import type { AccountOptionsDocument, MongoStores } from "./mongo.ts";

const green = "#238636";
const red = "#da3633";
const amber = "#9e6a03";
const blue = "#1f6feb";
const lightBlue = "#a5d6ff";
const gray = "#57606a";

const checksFailed: LabelDefinition = {
  name: ":green_heart: checks/fail",
  color: red,
};
const checksPassed: LabelDefinition = {
  name: ":green_heart: checks/passed",
  color: green,
};
const breakingChanges: LabelDefinition = {
  name: ":warning: Breaking Changes",
  color: amber,
};
const botApproval: LabelDefinition = {
  name: ":white_check_mark: bot approval",
  color: green,
};
const automerge: LabelDefinition = {
  name: ":vertical_traffic_light: automerge",
  color: green,
};
const skipCi: LabelDefinition = {
  name: ":vertical_traffic_light: skip-ci",
  color: lightBlue,
};
const updateBranch: LabelDefinition = {
  name: ":arrows_counterclockwise: update branch",
  color: blue,
};
const featureBranch: LabelDefinition = { name: "feature-branch", color: blue };

const christophehurpeauLabels: AccountLabels = {
  roles: {
    "review/auto-approve": botApproval,
    "checks/failed": checksFailed,
    "checks/passed": checksPassed,
    "code/needs-review": { name: ":ok_hand: code/needs-review", color: amber },
    "code/review-requested": {
      name: ":ok_hand: code/review-requested",
      color: gray,
    },
    "code/changes-requested": {
      name: ":ok_hand: code/changes-requested",
      color: red,
    },
    "code/approved": { name: ":ok_hand: code/approved", color: green },
    "merge/automerge": automerge,
    "merge/skip-ci": skipCi,
    "merge/update-branch": updateBranch,
    "breaking-changes": breakingChanges,
  },
  extra: [featureBranch],
  toRemove: [":green_heart: checks/in-progress"],
};

const ornikarLabels: AccountLabels = {
  roles: {
    "review/auto-approve": {
      ...botApproval,
      description:
        "Adding this label will trigger reviewflow approval for PRs opened by bots",
    },
    "merge/automerge": { name: ":soon: automerge", color: green },
    "merge/skip-ci": skipCi,
    "merge/update-branch": updateBranch,
    "merge/bypass-progress": { name: ":soon: bypass progress", color: red },
    "breaking-changes": {
      ...breakingChanges,
      description: "This issue or pull request will need a new major version",
    },
  },
  extra: [
    featureBranch,
    {
      name: "duplicate",
      description: "This issue or pull request already exists",
      color: "#dbd6f9",
    },
    {
      name: "documentation",
      description: "Improvements or additions to documentation",
      color: "#d6baf9",
    },
    { name: "RFC", description: "Request For Comments", color: "#705de6" },
    { name: "bug", description: "Something isn't working", color: "#d44148" },
    {
      name: "enhancement",
      description: "New feature or request",
      color: "#89bddd",
    },
    {
      name: "help wanted",
      description: "Extra attention is needed",
      color: "#f8c583",
    },
    {
      name: "question",
      description: "Further information is requested",
      color: "#9485ec",
    },
    {
      name: "wontfix",
      description: "This will not be worked on",
      color: "#dbd6f9",
    },
  ],
  toRemove: [
    ":green_heart: checks/in-progress",
    ":green_heart: checks/fail",
    ":green_heart: checks/passed",
    ":ok_hand: code/needs-review",
    ":ok_hand: code/review-requested",
    ":ok_hand: code/changes-requested",
    ":ok_hand: code/approved",
    ":art: design/needs-review",
    ":art: design/review-requested",
    ":art: design/changes-requested",
    ":art: design/approved",
    "ops",
    "backend",
    "frontend",
  ],
};

/**
 * The labels of the accounts that had them in their code config, frozen as
 * they were, keyed by account id. Every other account had the default config.
 */
const migratedLabels: ReadonlyMap<number, AccountLabels> = new Map([
  [
    82_395_650,
    {
      roles: {
        "checks/failed": checksFailed,
        "checks/passed": checksPassed,
        "breaking-changes": breakingChanges,
        "review/auto-approve": botApproval,
        "merge/automerge": automerge,
        "merge/skip-ci": skipCi,
        "merge/update-branch": updateBranch,
      },
      extra: [],
      toRemove: [],
    },
  ],
  [14_105_587, ornikarLabels],
  [302_891, christophehurpeauLabels],
  [15_292_532, christophehurpeauLabels],
  [64_312_233, christophehurpeauLabels],
]);

type LabelsPath = "options.labels" | "repositorySync.pending.options.labels";

const hasLabels = (options: unknown): boolean =>
  (options as { labels?: unknown } | undefined)?.labels !== undefined;

const findLabelsUpdates = (
  document: AccountOptionsDocument,
): Partial<Record<LabelsPath, AccountLabels>> => {
  const labels = structuredClone(
    migratedLabels.get(document._id) ?? defaultAccountLabels,
  );
  const updates: Partial<Record<LabelsPath, AccountLabels>> = {};
  if (!hasLabels(document.options)) updates["options.labels"] = labels;
  const pendingOptions = document.repositorySync?.pending?.options;
  if (pendingOptions && !hasLabels(pendingOptions)) {
    updates["repositorySync.pending.options.labels"] = labels;
  }
  return updates;
};

/**
 * Gives the stored options without labels, and the options pending a commit,
 * the labels the account had in its code config. Idempotent: labels stored
 * since are kept.
 */
export const migrateAccountLabels = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
): Promise<void> => {
  const documents = await mongoStores.accountOptions.findAll({
    $or: [
      { "options.labels": { $exists: false } },
      {
        "repositorySync.pending": { $exists: true },
        "repositorySync.pending.options.labels": { $exists: false },
      },
    ],
  });
  for (const document of documents) {
    const updates = findLabelsUpdates(document);
    if (Object.keys(updates).length === 0) continue;
    await mongoStores.accountOptions.partialUpdateByKey(document._id, {
      $set: updates,
    });
  }
};
