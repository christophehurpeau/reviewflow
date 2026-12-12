import type { MongoStores, User } from "@reviewflow/core";
import { releaseStaleLogin } from "../../../context/syncAccountLogin.ts";
import type { OctokitRestCompat } from "../../../octokit";

interface UserInfo {
  login: string;
  id: number;
}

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
  });

  return user;
};
