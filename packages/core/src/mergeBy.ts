import type { MergeBy } from "@reviewflow/modules";
import type { AccountEmbed, MongoStores } from "./mongo.ts";

export interface ResolveMergeByParams {
  account: Pick<AccountEmbed, "id" | "type">;
  userId: number;
}

/**
 * Who merges a pull request of `account` whose merge `userId` decides, from
 * the most specific choice to the least: the member's choice in the org, the
 * user's own choice, the org's default. Undefined = nothing chosen anywhere,
 * reviewflow merges in its own name.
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
  return (
    orgMember?.mergeBy ??
    user?.mergeBy ??
    // `syncOrg` upserts orgs without a config
    org?.config?.mergeBy
  );
};
