import type {
  AccountLabels,
  LabelDefinition,
  LabelRole,
} from "../account-options/AccountLabels.ts";
import {
  isSameLabelName,
  toGithubLabelDescription,
} from "../account-options/AccountLabels.ts";

/** how the account's labels configure a label of the repository */
export type RepositoryLabelConfig =
  | {
      kind: "role";
      role: LabelRole;
      /** the next sync renames or recolors it otherwise */
      upToDate: boolean;
    }
  | { kind: "extra"; upToDate: boolean }
  | { kind: "toRemove" };

export interface RepositoryLabel {
  id: number;
  name: string;
  /** `#rrggbb` */
  color: string;
  description: string | null;
  /** `null`: not in the account's labels, the bot leaves it as it is */
  config: RepositoryLabelConfig | null;
}

/** a label of the account the repository does not have: its next sync creates it */
export interface MissingRepositoryLabel {
  definition: LabelDefinition;
  role?: LabelRole;
}

export interface RepositoryLabels {
  /** by name */
  labels: RepositoryLabel[];
  missing: MissingRepositoryLabel[];
  /** a sync of the repository's labels with the account's is waiting to run */
  syncPending: boolean;
}

export interface StoredRepositoryLabel {
  id: number;
  name: string;
  /** as GitHub writes it, without `#` */
  color: string;
  description?: string | null;
}

interface DescribeRepositoryLabelsParams {
  labels: StoredRepositoryLabel[];
  /** see `Repository.labelRoles` */
  labelRoles: Partial<Record<LabelRole, number>> | undefined;
  accountLabels: AccountLabels;
  syncPending: boolean;
}

const isUpToDate = (
  label: StoredRepositoryLabel,
  definition: LabelDefinition,
  role?: LabelRole,
): boolean =>
  label.name === definition.name &&
  label.color.toLowerCase() === definition.color.slice(1).toLowerCase() &&
  label.description === toGithubLabelDescription(definition, role);

/**
 * Tells, for each label of the repository, whether the account's labels
 * configure it, matched as the bot matches them: each role, then each extra
 * label, takes the label with its name, a role otherwise the label it was last
 * synced with.
 */
export const describeRepositoryLabels = ({
  labels,
  labelRoles,
  accountLabels,
  syncPending,
}: DescribeRepositoryLabelsParams): RepositoryLabels => {
  const configByLabelId = new Map<number, RepositoryLabelConfig>();
  const findUnmatched = (
    predicate: (label: StoredRepositoryLabel) => boolean,
  ): StoredRepositoryLabel | undefined =>
    labels.find((label) => !configByLabelId.has(label.id) && predicate(label));
  const missing: MissingRepositoryLabel[] = [];

  for (const [role, definition] of Object.entries(accountLabels.roles) as [
    LabelRole,
    LabelDefinition,
  ][]) {
    const label =
      findUnmatched((candidate) =>
        isSameLabelName(candidate.name, definition.name),
      ) ?? findUnmatched((candidate) => candidate.id === labelRoles?.[role]);
    if (label) {
      configByLabelId.set(label.id, {
        kind: "role",
        role,
        upToDate: isUpToDate(label, definition, role),
      });
    } else {
      missing.push({ definition, role });
    }
  }

  for (const definition of accountLabels.extra) {
    const label = findUnmatched((candidate) =>
      isSameLabelName(candidate.name, definition.name),
    );
    if (label) {
      configByLabelId.set(label.id, {
        kind: "extra",
        upToDate: isUpToDate(label, definition),
      });
    } else {
      missing.push({ definition });
    }
  }

  const isToRemove = (label: StoredRepositoryLabel): boolean =>
    accountLabels.toRemove.some((name) => isSameLabelName(name, label.name));

  return {
    labels: labels
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map((label): RepositoryLabel => ({
        id: label.id,
        name: label.name,
        color: `#${label.color.toLowerCase()}`,
        description: label.description ?? null,
        config:
          configByLabelId.get(label.id) ??
          (isToRemove(label) ? { kind: "toRemove" } : null),
      })),
    missing,
    syncPending,
  };
};
