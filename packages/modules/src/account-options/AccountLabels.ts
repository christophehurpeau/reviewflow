/** the labels the bot reads or applies, each behind its own behavior */
export const labelRoles = [
  "review/auto-approve",
  "checks/in-progress",
  "checks/failed",
  "checks/passed",
  "code/needs-review",
  "code/review-requested",
  "code/changes-requested",
  "code/approved",
  "merge/automerge",
  "merge/skip-ci",
  "merge/update-branch",
  "merge/bypass-progress",
  "breaking-changes",
] as const;

export type LabelRole = (typeof labelRoles)[number];

export const isLabelRole = (value: string): value is LabelRole =>
  (labelRoles as readonly string[]).includes(value);

export interface LabelDefinition {
  name: string;
  /** `#rrggbb` */
  color: string;
  description?: string;
}

/**
 * The labels the bot creates and keeps up to date in every repository of the
 * account. Without a role's label, the bot does not do what it stands for.
 */
export interface AccountLabels {
  roles: Partial<Record<LabelRole, LabelDefinition>>;
  /** labels without behavior, matched by name */
  extra: LabelDefinition[];
  /** names of the labels the bot deletes from every repository */
  toRemove: string[];
}

export const defaultAccountLabels: Readonly<AccountLabels> = Object.freeze({
  roles: {
    "checks/failed": { name: ":green_heart: checks/fail", color: "#da3633" },
    "breaking-changes": {
      name: ":warning: Breaking Changes",
      color: "#9e6a03",
    },
  },
  extra: [],
  toRemove: [":green_heart: checks/in-progress", ":green_heart: checks/passed"],
});

/** GitHub's limits */
export const LABEL_NAME_MAX_LENGTH = 50;
export const LABEL_DESCRIPTION_MAX_LENGTH = 100;

const SYNCED_MARK = "Synced by reviewflow";
const DESCRIPTION_SEPARATOR = " - ";

/**
 * The description written on GitHub. A role's without a description of its
 * own names its role: labels written so before roles were stored are found
 * again by it.
 */
export const toGithubLabelDescription = (
  definition: LabelDefinition,
  role?: LabelRole,
): string => {
  if (definition.description) {
    return `${definition.description}${DESCRIPTION_SEPARATOR}${SYNCED_MARK}`;
  }
  return role ? `${SYNCED_MARK} for ${role}` : SYNCED_MARK;
};

export const isSyncedRoleDescription = (
  description: string | null | undefined,
  role: LabelRole,
): boolean => description === `${SYNCED_MARK} for ${role}`;

export const LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH =
  LABEL_DESCRIPTION_MAX_LENGTH -
  DESCRIPTION_SEPARATOR.length -
  SYNCED_MARK.length;

const COLOR_REGEXP = /^#[\dA-F]{6}$/i;

/** names of labels on GitHub are case-insensitive */
export const isSameLabelName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();

const checkDefinition = (
  definition: LabelDefinition,
  path: string,
): string | null => {
  if (definition.name.trim() !== definition.name) {
    return `\`${path}.name\` must not start or end with spaces`;
  }
  if (definition.name.length > LABEL_NAME_MAX_LENGTH) {
    return `\`${path}.name\` must be at most ${LABEL_NAME_MAX_LENGTH} characters`;
  }
  if (!COLOR_REGEXP.test(definition.color)) {
    return `\`${path}.color\` must be a color written #rrggbb`;
  }
  if (
    definition.description !== undefined &&
    definition.description.length > LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH
  ) {
    return `\`${path}.description\` must be at most ${LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH} characters`;
  }
  return null;
};

/** the first rule the labels break, `null` when they hold */
export const checkAccountLabels = (
  labels: AccountLabels,
  path = "labels",
): string | null => {
  const named: { name: string; path: string }[] = [];
  for (const [role, definition] of Object.entries(labels.roles) as [
    LabelRole,
    LabelDefinition,
  ][]) {
    const definitionPath = `${path}.roles.${role}`;
    const refusal = checkDefinition(definition, definitionPath);
    if (refusal) return refusal;
    named.push({ name: definition.name, path: definitionPath });
  }
  for (const [index, definition] of labels.extra.entries()) {
    const definitionPath = `${path}.extra[${index}]`;
    const refusal = checkDefinition(definition, definitionPath);
    if (refusal) return refusal;
    named.push({ name: definition.name, path: definitionPath });
  }
  for (const [index, entry] of named.entries()) {
    const duplicate = named
      .slice(index + 1)
      .find(({ name }) => isSameLabelName(name, entry.name));
    if (duplicate) {
      return `\`${duplicate.path}\` has the name of \`${entry.path}\`: \`${entry.name}\``;
    }
  }
  for (const [index, name] of labels.toRemove.entries()) {
    const kept = named.find((entry) => isSameLabelName(entry.name, name));
    if (kept) {
      return `\`${path}.toRemove[${index}]\` is the name of \`${kept.path}\`: \`${name}\``;
    }
  }
  return null;
};
