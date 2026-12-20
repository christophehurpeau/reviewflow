import type { ApproveOnLabel } from "@reviewflow/modules";
import type { AccountOptionsDocument, MongoStores } from "./mongo.ts";

type StoredApproveOnLabel = ApproveOnLabel | ApproveOnLabel[] | undefined;

const toRules = (stored: StoredApproveOnLabel): ApproveOnLabel[] | undefined =>
  stored === undefined || Array.isArray(stored) ? undefined : [stored];

const readStored = (options: unknown): StoredApproveOnLabel =>
  (options as { approveOnLabel?: StoredApproveOnLabel } | undefined)
    ?.approveOnLabel;

type RulesPath =
  | "options.approveOnLabel"
  | "repositorySync.pending.options.approveOnLabel";

const findSingleRuleUpdates = (
  document: AccountOptionsDocument,
): Partial<Record<RulesPath, ApproveOnLabel[]>> => {
  const updates: Partial<Record<RulesPath, ApproveOnLabel[]>> = {};
  const rules = toRules(readStored(document.options));
  if (rules) updates["options.approveOnLabel"] = rules;
  const pendingRules = toRules(
    readStored(document.repositorySync?.pending?.options),
  );
  if (pendingRules) {
    updates["repositorySync.pending.options.approveOnLabel"] = pendingRules;
  }
  return updates;
};

/**
 * Turns the single `approveOnLabel` rule stored as an object into a list of
 * one, in the options and in the options pending a commit. Idempotent.
 */
export const migrateApproveOnLabelRules = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
): Promise<void> => {
  const documents = await mongoStores.accountOptions.findAll({
    $or: [
      { "options.approveOnLabel": { $exists: true } },
      { "repositorySync.pending.options.approveOnLabel": { $exists: true } },
    ],
  });
  for (const document of documents) {
    const updates = findSingleRuleUpdates(document);
    if (Object.keys(updates).length === 0) continue;
    await mongoStores.accountOptions.partialUpdateByKey(document._id, {
      $set: updates,
    });
  }
};
