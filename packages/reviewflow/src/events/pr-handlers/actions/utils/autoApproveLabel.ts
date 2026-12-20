import type { ApproveOnLabel } from "@reviewflow/modules";

/** by id: a repository can be renamed, and its old name taken by another one */
export const getRepositoryApproveOnLabelRules = (
  approveOnLabel: ApproveOnLabel[] | undefined,
  repositoryId: number,
): ApproveOnLabel[] =>
  (approveOnLabel ?? []).filter(({ repositories }) =>
    repositories.some(({ id }) => id === repositoryId),
  );

export const getLabeledApproveOnLabelRules = (
  rules: ApproveOnLabel[],
  labelNames: string[],
): ApproveOnLabel[] =>
  rules.filter((rule) =>
    rule.labelNames.some((name) => labelNames.includes(name)),
  );

interface IsApproveOnLabelParams {
  approveOnLabel: ApproveOnLabel[] | undefined;
  labelName: string | undefined;
  repositoryId: number;
}

export const isApproveOnLabel = ({
  approveOnLabel,
  labelName,
  repositoryId,
}: IsApproveOnLabelParams): boolean =>
  labelName !== undefined &&
  getRepositoryApproveOnLabelRules(approveOnLabel, repositoryId).some((rule) =>
    rule.labelNames.includes(labelName),
  );
