import { isDeepStrictEqual } from "node:util";
import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type { AccountEmbed, Repository } from "@reviewflow/core";
import type { AccountLabels } from "@reviewflow/modules";
import type { ProbotEvent } from "../events/probot-types";
import type { AppContext } from "./AppContext.ts";
import type { LabelsRecord } from "./initRepoLabels.ts";
import { initRepoLabels, toLabelRoles } from "./initRepoLabels.ts";
import { syncRepositoryLabels } from "./syncRepositoryLabels.ts";

interface SyncRepoLabelsOptions<T extends EmitterWebhookEventName> {
  appContext: AppContext;
  context: ProbotEvent<T>;
  account: AccountEmbed;
  repo: { id: number; name: string };
  storedLabelRoles: Repository["labelRoles"];
  labels: AccountLabels;
}

/**
 * Brings the labels of the repository in line with `labels`, then records
 * them in the `labels` collection and the id of each role's label.
 */
export const syncRepoLabels = async <T extends EmitterWebhookEventName>({
  appContext,
  context,
  account,
  repo,
  storedLabelRoles,
  labels,
}: SyncRepoLabelsOptions<T>): Promise<LabelsRecord> => {
  const { labelsRecord, allLabels } = await initRepoLabels(context, {
    labels,
    storedLabelRoles,
  });

  await syncRepositoryLabels({
    mongoStores: appContext.mongoStores,
    account,
    repo,
    labels: allLabels,
  });

  const labelRoles = toLabelRoles(labelsRecord);
  if (!isDeepStrictEqual(labelRoles, storedLabelRoles ?? {})) {
    await appContext.mongoStores.repositories.partialUpdateByKey(
      repo.id,
      { $set: { labelRoles } },
      undefined,
      { touchUpdated: false },
    );
  }

  return labelsRecord;
};

/** the review labels: only the bot adds or removes them */
export const toProtectedLabelIds = (labelsRecord: LabelsRecord): number[] =>
  [
    labelsRecord["code/needs-review"]?.id,
    labelsRecord["code/review-requested"]?.id,
    labelsRecord["code/changes-requested"]?.id,
    labelsRecord["code/approved"]?.id,
  ].filter((labelId) => labelId !== undefined);
