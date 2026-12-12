import type { LabelEmbed, ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../../../context/AppContext.ts";
import type { PullRequestLabels } from "../../../utils/PullRequestData.ts";

export const toLabelEmbeds = (labels: PullRequestLabels): LabelEmbed[] =>
  labels.map(({ id, name, color, description }) => ({
    id: Number(id),
    name,
    ...(color === undefined ? {} : { color }),
    ...(description === undefined ? {} : { description }),
  }));

const embedKey = ({ id, name, color, description }: LabelEmbed): string =>
  JSON.stringify([id, name, color ?? null, description ?? null]);

const hasSameLabels = (
  labels: LabelEmbed[] | undefined,
  otherLabels: LabelEmbed[],
): boolean => {
  if (labels?.length !== otherLabels.length) return false;
  const keys = new Set(labels.map(embedKey));
  return otherLabels.every((label) => keys.has(embedKey(label)));
};

interface UpdateReviewflowPrLabelsOptions {
  appContext: AppContext;
  reviewflowPr: ReviewflowPr;
  labels: PullRequestLabels;
}

export const updateReviewflowPrLabels = async ({
  appContext,
  reviewflowPr,
  labels,
}: UpdateReviewflowPrLabelsOptions): Promise<void> => {
  const labelEmbeds = toLabelEmbeds(labels);
  if (hasSameLabels(reviewflowPr.labels, labelEmbeds)) return;

  reviewflowPr.labels = labelEmbeds;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { labels: labelEmbeds },
  });
};
