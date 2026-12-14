import type { ApproveOnLabel } from "@reviewflow/modules";

/** by id: a repository can be renamed, and its old name taken by another one */
export const isApproveOnLabelRepository = (
  approveOnLabel: ApproveOnLabel | undefined,
  repositoryId: number,
): approveOnLabel is ApproveOnLabel =>
  approveOnLabel?.repositories.some(({ id }) => id === repositoryId) === true;

interface IsApproveOnLabelParams {
  approveOnLabel: ApproveOnLabel | undefined;
  labelName: string | undefined;
  repositoryId: number;
}

export const isApproveOnLabel = ({
  approveOnLabel,
  labelName,
  repositoryId,
}: IsApproveOnLabelParams): boolean =>
  labelName !== undefined &&
  isApproveOnLabelRepository(approveOnLabel, repositoryId) &&
  approveOnLabel.labelNames.includes(labelName);
