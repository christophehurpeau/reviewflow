import type { ApproveOnLabel } from "@reviewflow/core";

interface IsApproveOnLabelParams {
  approveOnLabel: ApproveOnLabel | undefined;
  labelName: string | undefined;
  repositoryName: string;
}

export const isApproveOnLabel = ({
  approveOnLabel,
  labelName,
  repositoryName,
}: IsApproveOnLabelParams): boolean =>
  approveOnLabel !== undefined &&
  labelName !== undefined &&
  approveOnLabel.labelNames.includes(labelName) &&
  approveOnLabel.repositoryNames.includes(repositoryName);
