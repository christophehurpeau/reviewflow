import type { MongoStores } from "./mongo.ts";

/** websocket path of the relay, on the bot's internal api listener */
export const STORE_RELAY_PATH = "/api/internal/store-relay";
export const STORE_RELAY_RESOURCE_NAME = "storeRelay";

/** the producer sends a message at least this often, an empty one if idle */
export const STORE_RELAY_HEARTBEAT_INTERVAL_MS = 15_000;

/**
 * The stores the bot writes and the webapp server subscribes to. Both sides
 * take them from here: their names are the relay's wire identifiers.
 */
export const getRelayedStores = (
  mongoStores: MongoStores,
): Pick<
  MongoStores,
  | "accountOptions"
  | "notifications"
  | "orgMembers"
  | "orgs"
  | "prs"
  | "repositories"
  | "users"
> => ({
  accountOptions: mongoStores.accountOptions,
  notifications: mongoStores.notifications,
  orgMembers: mongoStores.orgMembers,
  orgs: mongoStores.orgs,
  prs: mongoStores.prs,
  repositories: mongoStores.repositories,
  users: mongoStores.users,
});

/**
 * Off switch for both processes, for when the relay costs more than it
 * brings: the webapp then only updates live on its own writes.
 */
export const isStoreRelayDisabled = (
  env: NodeJS.ProcessEnv = process.env,
): boolean => env.STORE_RELAY_DISABLED === "true";
