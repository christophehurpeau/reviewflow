import type { MongoStores, UserDmSettings } from "@reviewflow/core";
import type { AccountOptions } from "@reviewflow/modules";
import { defaultDmSettings } from "@reviewflow/modules";
import type { MongoInsertType } from "liwi-mongo";

interface CacheEntry {
  userDmSettings: MongoInsertType<UserDmSettings>;
  expiresAt: number;
}

/**
 * The webapp server writes these settings in another process, so an entry here
 * is only trusted for a short while: nothing tells this process that a user
 * changed a setting until the propagation described in
 * `plans/webapp-server-change-propagation.md` exists.
 */
const cacheDurationMs = 30_000;

const cache = new Map<number, Map<number, CacheEntry>>();

/** `accountDefaultDmSettings`: the `defaultDmSettings` option */
export const withAccountDefaultDmSettings = (
  accountDefaultDmSettings: AccountOptions["defaultDmSettings"] | undefined,
): UserDmSettings["settings"] => ({
  ...defaultDmSettings,
  ...accountDefaultDmSettings,
});

const readOrgDefaultDmSettings = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  orgId: number,
): Promise<UserDmSettings["settings"]> => {
  const document = await mongoStores.accountOptions.findByKey(orgId);
  return withAccountDefaultDmSettings(document?.options.defaultDmSettings);
};

const updateCache = (
  orgId: number,
  userId: number,
  userDmSettings: MongoInsertType<UserDmSettings>,
  orgDefaultDmSettings: UserDmSettings["settings"],
): MongoInsertType<UserDmSettings> => {
  // set defaults to make sure we always have all settings even after an update
  userDmSettings.settings = {
    ...orgDefaultDmSettings,
    ...userDmSettings.settings,
  };

  let orgCache = cache.get(orgId);
  if (!orgCache) {
    orgCache = new Map();
    cache.set(orgId, orgCache);
  }
  orgCache.set(userId, {
    userDmSettings,
    expiresAt: Date.now() + cacheDurationMs,
  });

  return userDmSettings;
};

export const getUserDmSettings = async (
  mongoStores: MongoStores,
  orgId: number,
  userId: number,
): Promise<MongoInsertType<UserDmSettings>> => {
  const cacheEntry = cache.get(orgId)?.get(userId);
  if (cacheEntry && cacheEntry.expiresAt > Date.now()) {
    return cacheEntry.userDmSettings;
  }

  const [userDmSettingsConfig, orgDefaultDmSettings] = await Promise.all([
    mongoStores.userDmSettings.findOne({ orgId, userId }),
    readOrgDefaultDmSettings(mongoStores, orgId),
  ]);

  if (userDmSettingsConfig) {
    return updateCache(
      orgId,
      userId,
      userDmSettingsConfig,
      orgDefaultDmSettings,
    );
  }

  return updateCache(
    orgId,
    userId,
    {
      orgId,
      userId,
      // oxlint-disable-next-line typescript/consistent-type-assertions
      settings: {} as UserDmSettings["settings"],
      silentTeams: [],
    },
    orgDefaultDmSettings,
  );
};
