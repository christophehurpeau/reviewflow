import type { MongoStores, User } from "@reviewflow/core";
import { checkSyncRepositoryFile } from "../../../account-options/checkSyncRepositoryFile.ts";
import { releaseStaleLogin } from "../../../context/syncAccountLogin.ts";
import type { OctokitRestCompat } from "../../../octokit";

interface UserInfo {
  login: string;
  id: number;
}

/** a change of the options file missed meanwhile records a divergence */
export const syncUser = async (
  mongoStores: MongoStores,
  github: OctokitRestCompat,
  installationId: number | undefined,
  userInfo: UserInfo,
): Promise<User> => {
  await releaseStaleLogin(mongoStores.users, userInfo);
  const user = await mongoStores.users.upsertOne({
    _id: userInfo.id,
    login: userInfo.login,
    type: "User",
    installationId,
    status: "active",
  });

  await checkSyncRepositoryFile({
    mongoStores,
    octokit: { rest: github },
    accountId: userInfo.id,
  });

  return user;
};
