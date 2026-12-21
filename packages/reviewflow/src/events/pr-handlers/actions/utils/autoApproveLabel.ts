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

export interface SlackChannelOnMerge {
  channel: string;
  labelNames: string[];
}

export const getSlackChannelsOnMerge = (
  approveOnLabel: ApproveOnLabel[] | undefined,
  repositoryId: number,
  labelNames: string[],
): SlackChannelOnMerge[] => {
  const channels = new Map<string, Set<string>>();
  for (const rule of getLabeledApproveOnLabelRules(
    getRepositoryApproveOnLabelRules(approveOnLabel, repositoryId),
    labelNames,
  )) {
    if (!rule.slackChannelOnMerge) continue;
    const matched = channels.get(rule.slackChannelOnMerge) ?? new Set<string>();
    for (const name of rule.labelNames) {
      if (labelNames.includes(name)) matched.add(name);
    }
    channels.set(rule.slackChannelOnMerge, matched);
  }
  return [...channels].map(([channel, matched]) => ({
    channel,
    labelNames: [...matched],
  }));
};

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
