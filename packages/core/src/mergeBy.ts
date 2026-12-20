import type { MergeBy } from "@reviewflow/modules";
import { pickMergeBy } from "@reviewflow/modules";
import type { AccountEmbed, MongoStores } from "./mongo.ts";

export interface ResolveMergeByParams {
  account: Pick<AccountEmbed, "id" | "type">;
  userId: number;
}

/**
 * Who merges a pull request of `account` whose merge `userId` decides. In an
 * org, `pickMergeBy` orders the choices, as it does for the webapp, which
 * shows the one that applies. Undefined = nothing chosen anywhere, reviewflow
 * merges in its own name.
 */
export const resolveMergeBy = async (
  mongoStores: Pick<MongoStores, "orgMembers" | "orgs" | "users">,
  { account, userId }: ResolveMergeByParams,
): Promise<MergeBy | undefined> => {
  if (account.type !== "Organization") {
    const user = await mongoStores.users.findByKey(userId);
    return user?.mergeBy;
  }

  const [orgMember, user, org] = await Promise.all([
    mongoStores.orgMembers.findOne({
      "org.id": account.id,
      "user.id": userId,
    }),
    mongoStores.users.findByKey(userId),
    mongoStores.orgs.findByKey(account.id),
  ]);
  return pickMergeBy({
    orgMember: orgMember?.mergeBy,
    user: user?.mergeBy,
    // `syncOrg` upserts orgs without a config
    orgDefault: org?.config?.mergeBy,
  })?.mergeBy;
};
