import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type { Repository } from "@reviewflow/core";
import type {
  AccountLabels,
  LabelDefinition,
  LabelRole,
} from "@reviewflow/modules";
import {
  isSameLabelName,
  isSyncedRoleDescription,
  toGithubLabelDescription,
} from "@reviewflow/modules";
import type { ProbotEvent } from "../events/probot-types";
import type { RestEndpointMethodTypes } from "../octokit.ts";

export interface LabelResponse {
  id: number;
  node_id: string;
  url: string;
  name: string;
  description?: string | null;
  color: string;
  default: boolean;
}

type LabelData =
  RestEndpointMethodTypes["issues"]["getLabel"]["response"]["data"];

export const toLabelResponse = (label: LabelData): LabelResponse => ({
  ...label,
  id: Number(label.id),
});

export const getLabelsForRepo = async <T extends EmitterWebhookEventName>(
  context: ProbotEvent<T>,
): Promise<LabelResponse[]> => {
  const labels = await context.octokit.paginate(
    context.octokit.rest.issues.listLabelsForRepo,
    context.repo({ per_page: 100 }),
  );
  return labels.map(toLabelResponse);
};

export type LabelsRecord = Partial<Record<LabelRole, LabelResponse>>;

export interface InitRepoLabelsResult {
  labelsRecord: LabelsRecord;
  /** every label of the repository, with the changes made below applied */
  allLabels: LabelResponse[];
}

/** the name a role's label had in older code configs */
const legacyRoleLabelName = (
  role: LabelRole,
  definition: LabelDefinition,
): string | undefined => {
  if (role === "merge/skip-ci") return "automerge/skip-ci";
  if (role.startsWith("checks/")) {
    return definition.name.replace("checks/", "ci/");
  }
  return undefined;
};

interface InitRepoLabelsOptions {
  labels: AccountLabels;
  /** see `Repository.labelRoles` */
  storedLabelRoles: Repository["labelRoles"];
}

/**
 * Deletes the labels to remove, then creates each label of `labels` or brings
 * the repository's up to date. A role's label is found by its name, then by
 * the id it was last synced with, then by the description older syncs wrote:
 * renamed, it keeps its pull requests.
 */
export const initRepoLabels = async <T extends EmitterWebhookEventName>(
  context: ProbotEvent<T>,
  { labels, storedLabelRoles }: InitRepoLabelsOptions,
): Promise<InitRepoLabelsResult> => {
  const repoLabels = await getLabelsForRepo<T>(context);
  const allLabels = new Map<number, LabelResponse>(
    repoLabels.map((label) => [label.id, label]),
  );
  const matchedIds = new Set<number>();
  const findUnmatched = (
    predicate: (label: LabelResponse) => boolean,
  ): LabelResponse | undefined =>
    [...allLabels.values()].find(
      (label) => !matchedIds.has(label.id) && predicate(label),
    );

  for (const name of labels.toRemove) {
    const existingLabel = findUnmatched((label) =>
      isSameLabelName(label.name, name),
    );
    if (existingLabel) {
      await context.octokit.rest.issues.deleteLabel(
        context.repo({ name: existingLabel.name }),
      );
      allLabels.delete(existingLabel.id);
    }
  }

  const syncLabel = async (
    definition: LabelDefinition,
    existingLabel: LabelResponse | undefined,
    role?: LabelRole,
  ): Promise<LabelResponse> => {
    const color = definition.color.slice(1).toLowerCase();
    const description = toGithubLabelDescription(definition, role);

    if (!existingLabel) {
      const result = await context.octokit.rest.issues.createLabel(
        context.repo({ name: definition.name, color, description }),
      );
      return toLabelResponse(result.data);
    }

    if (
      existingLabel.name === definition.name &&
      existingLabel.color.toLowerCase() === color &&
      existingLabel.description === description
    ) {
      return existingLabel;
    }

    context.log.info(
      { existingLabel, name: definition.name, color, description },
      "Needs to update label",
    );
    const result = await context.octokit.rest.issues.updateLabel(
      context.repo({
        name: existingLabel.name,
        new_name: definition.name,
        color,
        description,
      }),
    );
    return toLabelResponse(result.data);
  };

  const record = (label: LabelResponse): LabelResponse => {
    matchedIds.add(label.id);
    allLabels.set(label.id, label);
    return label;
  };

  const labelsRecord: LabelsRecord = {};
  for (const [role, definition] of Object.entries(labels.roles) as [
    LabelRole,
    LabelDefinition,
  ][]) {
    const storedId = storedLabelRoles?.[role];
    const legacyName = legacyRoleLabelName(role, definition);
    const existingLabel =
      findUnmatched((label) => isSameLabelName(label.name, definition.name)) ??
      findUnmatched((label) => label.id === storedId) ??
      findUnmatched((label) =>
        isSyncedRoleDescription(label.description, role),
      ) ??
      findUnmatched((label) => label.name === legacyName);
    labelsRecord[role] = record(
      await syncLabel(definition, existingLabel, role),
    );
  }

  for (const definition of labels.extra) {
    const existingLabel = findUnmatched((label) =>
      isSameLabelName(label.name, definition.name),
    );
    record(await syncLabel(definition, existingLabel));
  }

  return { labelsRecord, allLabels: [...allLabels.values()] };
};

/** see `Repository.labelRoles` */
export const toLabelRoles = (
  labelsRecord: LabelsRecord,
): NonNullable<Repository["labelRoles"]> =>
  Object.fromEntries(
    Object.entries(labelsRecord).map(([role, label]) => [role, label.id]),
  );
