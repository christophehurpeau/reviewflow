import type { MongoStores, Org } from "@reviewflow/core";
import { releaseStaleLogin } from "../../../context/syncAccountLogin.ts";
import type { OctokitPaginate, OctokitRestCompat } from "../../../octokit";

interface OrgInfo {
  login: string;
  id: number;
}

export const syncOrg = async (
  mongoStores: MongoStores,
  octokitRest: OctokitRestCompat,
  paginate: OctokitPaginate,
  installationId: number | undefined,
  org: OrgInfo,
): Promise<Org> => {
  await releaseStaleLogin(mongoStores.orgs, org);
  // run from an event or with an installation token, both of which GitHub
  // refuses to a suspended or deleted installation
  const orgInStore = await mongoStores.orgs.upsertOne({
    _id: org.id,
    login: org.login,
    installationId,
    status: "active",
  });

  const orgEmbed = { id: org.id, login: org.login };

  const memberIds: number[] = [];

  for await (const { data } of paginate.iterator(octokitRest.orgs.listMembers, {
    org: org.login,
  })) {
    await Promise.all(
      data.map(async (member) => {
        const memberId = Number(member.id);
        memberIds.push(memberId);
        return Promise.all([
          mongoStores.orgMembers.upsertOne<"teams">(
            {
              _id: `${org.id}_${memberId}`,
              org: orgEmbed,
              user: {
                id: memberId,
                login: member.login,
              },
            },
            {
              teams: [], // teams is synced in syncTeamMembers
            },
          ),
          releaseStaleLogin(mongoStores.users, {
            id: memberId,
            login: member.login,
          }).then(() =>
            mongoStores.users.upsertOne({
              _id: memberId,
              login: member.login,
              type: member.type,
            }),
          ),
        ]);
      }),
    );
  }

  await mongoStores.orgMembers.deleteMany({
    "org.id": org.id,
    "user.id": { $not: { $in: memberIds } },
  });

  return orgInStore;
};
