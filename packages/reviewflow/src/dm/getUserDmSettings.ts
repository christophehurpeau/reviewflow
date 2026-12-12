import type { MongoStores, UserDmSettings } from "@reviewflow/core";
import {
  accountConfigs,
  defaultConfig,
  defaultDmSettings,
} from "@reviewflow/core";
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

const getDefaultDmSettings = (orgId: number): UserDmSettings["settings"] => {
  const accountConfig = accountConfigs[orgId] || defaultConfig;
  return accountConfig.defaultDmSettings
    ? { ...defaultDmSettings, ...accountConfig.defaultDmSettings }
    : defaultDmSettings;
};

export const updateCache = (
  orgId: number,
  userId: number,
  userDmSettings: MongoInsertType<UserDmSettings>,
): MongoInsertType<UserDmSettings> => {
  const orgDefaultDmSettings = getDefaultDmSettings(orgId);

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

  const userDmSettingsConfig = await mongoStores.userDmSettings.findOne({
    orgId,
    userId,
  });

  if (userDmSettingsConfig) {
    return updateCache(orgId, userId, userDmSettingsConfig);
  }

  return updateCache(orgId, userId, {
    orgId,
    userId,
    // oxlint-disable-next-line typescript/consistent-type-assertions
    settings: {} as UserDmSettings["settings"],
    silentTeams: [],
  });
};
