import type { LabelRole } from "@reviewflow/modules";

export type ActionKeys = "updateBranch" | "updateChecks";

export const actions: ActionKeys[] = ["updateChecks", "updateBranch"];
export const actionRegexps: {
  key: ActionKeys;
  regexp: RegExp;
}[] = actions.map((action) => ({
  key: action,
  regexp: new RegExp(`\\[([ xX]?)]\\s*<!-- reviewflow-${action} -->`),
}));

interface ActionDisplay {
  key: ActionKeys;
  labelKey?: LabelRole;
  icon?: string;
  description: string;
}

export const actionDescriptions: ActionDisplay[] = [
  {
    key: "updateChecks",
    icon: ":bug:",
    description:
      "Refresh the reviewflow checks of this PR, when they are missing or stuck.",
  },
  {
    key: "updateBranch",
    labelKey: "merge/update-branch",
    description:
      "Merge the base branch into this PR's branch. Only works without conflicts.",
  },
];
