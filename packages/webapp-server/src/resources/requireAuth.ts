import { isOrgInstallationActive } from "@reviewflow/core";
import type { MongoStores, OrgMember, PrBucketAccount } from "@reviewflow/core";
import { ResourcesServerError } from "liwi-resources-server";
import { createRateLimiter } from "../api/rateLimiter.ts";
import { callBotApiForJson } from "../botApi.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

export const requireAuthenticatedUser = (
  loggedInUser: AuthenticatedWsUser | undefined,
): AuthenticatedWsUser => {
  if (!loggedInUser) {
    throw new ResourcesServerError("UNAUTHENTICATED", "Not authenticated");
  }
  return loggedInUser;
};

export const createNotOrgMemberError = (): ResourcesServerError =>
  new ResourcesServerError(
    "FORBIDDEN",
    "You are not a member of this organization",
  );

/**
 * Nothing about an org may be read without proving membership: the client only
 * ever sends an org id, and mongo has no other tenant boundary.
 */
export const requireOrgMember = async (
  mongoStores: MongoStores,
  orgId: number,
  loggedInUser: AuthenticatedWsUser | undefined,
): Promise<{ user: AuthenticatedWsUser; orgMember: OrgMember }> => {
  const user = requireAuthenticatedUser(loggedInUser);
  if (!Number.isSafeInteger(orgId)) {
    throw new ResourcesServerError("BAD_REQUEST", "Invalid organization id");
  }
  const [orgMember, org] = await Promise.all([
    mongoStores.orgMembers.findOne({
      "org.id": orgId,
      "user.id": user.id,
    }),
    mongoStores.orgs.findByKey(orgId),
  ]);

  if (!orgMember) throw createNotOrgMemberError();

  if (org && !isOrgInstallationActive(org)) {
    throw new ResourcesServerError(
      "FORBIDDEN",
      "Reviewflow is suspended or uninstalled on this organization",
    );
  }

  return { user, orgMember };
};

/**
 * Each lookup is a github request of the org's installation, whose quota the
 * bot's webhook handling shares.
 */
const roleLookupLimiter = createRateLimiter({
  capacity: 60,
  refillPerSecond: 1 / 4,
});

const pendingRoleLookups = new Map<string, Promise<boolean>>();

interface OrgMemberRoleResponse {
  role: "admin" | "member" | null;
}

/**
 * Asks github through the bot on every call: the synced members carry no
 * role, and an owner demoted on github must lose access at once. GitHub looks
 * the membership up by login, the one frozen in the jwt: the bot answers only
 * for the account holding `userId`, so a login renamed and taken since cannot
 * lend its role.
 */
export const isOrgOwner = (
  orgId: number,
  user: Pick<AuthenticatedWsUser, "id" | "login">,
): Promise<boolean> => {
  const key = `${orgId}:${user.id}`;
  const pending = pendingRoleLookups.get(key);
  if (pending) return pending;

  const waitSeconds = roleLookupLimiter.consume(key);
  if (waitSeconds !== undefined) {
    return Promise.reject(
      new ResourcesServerError(
        "TOO_MANY_REQUESTS",
        `Too many requests, try again in ${waitSeconds} seconds`,
      ),
    );
  }

  const lookup = callBotApiForJson<OrgMemberRoleResponse>("/org/member-role", {
    orgId,
    userId: user.id,
    userLogin: user.login,
  })
    .then(({ role }) => role === "admin")
    .finally(() => pendingRoleLookups.delete(key));
  pendingRoleLookups.set(key, lookup);
  return lookup;
};

export const requireOrgOwner = async (
  mongoStores: MongoStores,
  orgId: number,
  loggedInUser: AuthenticatedWsUser | undefined,
): Promise<{ user: AuthenticatedWsUser; orgMember: OrgMember }> => {
  const membership = await requireOrgMember(mongoStores, orgId, loggedInUser);

  if (!(await isOrgOwner(orgId, membership.user))) {
    throw new ResourcesServerError(
      "FORBIDDEN",
      `Only an owner of ${membership.orgMember.org.login} can change this`,
    );
  }

  return membership;
};

export interface AuthorizedAccount {
  id: number;
  login: string;
}

/**
 * An account is either the user's own — reviewflow installed on a personal
 * account, authorized by identity alone — or an org they belong to. Everything
 * scoped to an account id goes through here, the client never sends the login.
 */
export const requireAccount = async (
  mongoStores: MongoStores,
  accountId: number,
  loggedInUser: AuthenticatedWsUser | undefined,
): Promise<{ user: AuthenticatedWsUser; account: AuthorizedAccount }> => {
  const user = requireAuthenticatedUser(loggedInUser);

  if (accountId === user.id) {
    return { user, account: { id: user.id, login: user.login } };
  }

  await requireOrgMember(mongoStores, accountId, user);
  const org = await mongoStores.orgs.findByKey(accountId);
  if (!org) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown organization");
  }

  return { user, account: { id: org._id, login: org.login } };
};

const toPrBucketAccount = (orgMember: OrgMember): PrBucketAccount => ({
  accountId: orgMember.org.id,
  teams: orgMember.teams,
});

/**
 * The user's own account holds no org membership document — reviewflow installed
 * on a personal account stores it in `users` — so it is scoped by identity
 * alone, and never needs a lookup to be authorized.
 */
const ownAccount = (user: AuthenticatedWsUser): PrBucketAccount => ({
  accountId: user.id,
  teams: [],
});

/**
 * One screen opens a query per pull request bucket at once, and they all resolve
 * the same memberships. The window is deliberately short: this gates
 * authorization, so a membership revoked in mongo has to stop the next screen.
 */
const membershipsTtlMs = 5000;

/** the account the query selected, `every` for the unscoped read spanning them all */
type AccountsCacheKey = number | "every";

/** the pending lookup, not its result: the bucket queries all arrive before any resolves */
interface CachedAccounts {
  accounts: Promise<PrBucketAccount[]>;
  expiresAt: number;
}

/**
 * Keyed by the user object the websocket resolved once at the upgrade, so an
 * entry cannot outlive the connection it was read for, nor reach another one.
 */
const accountsByUser = new WeakMap<
  AuthenticatedWsUser,
  Map<AccountsCacheKey, CachedAccounts>
>();

export const forgetAccounts = (user: AuthenticatedWsUser): void => {
  accountsByUser.delete(user);
};

/** a rejected lookup is dropped rather than held, so a failure is retried at once */
const cachedAccounts = (
  user: AuthenticatedWsUser,
  key: AccountsCacheKey,
  lookup: () => Promise<PrBucketAccount[]>,
): Promise<PrBucketAccount[]> => {
  const byKey =
    accountsByUser.get(user) ?? new Map<AccountsCacheKey, CachedAccounts>();
  accountsByUser.set(user, byKey);

  const cached = byKey.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.accounts;

  const accounts = lookup().catch((error: unknown) => {
    byKey.delete(key);
    throw error;
  });
  byKey.set(key, { accounts, expiresAt: Date.now() + membershipsTtlMs });
  return accounts;
};

const findInactiveOrgIds = async (
  mongoStores: MongoStores,
  orgIds: number[],
): Promise<Set<number>> => {
  const orgs = await mongoStores.orgs.findAll({ _id: { $in: orgIds } });
  return new Set(
    orgs.filter((org) => !isOrgInstallationActive(org)).map(({ _id }) => _id),
  );
};

/**
 * `accountId: null` spans the user's own account and every org they belong to.
 * Identity and memberships stay the only things bounding the query, so an
 * unscoped read can never widen past them.
 */
export const requireAccounts = async (
  mongoStores: MongoStores,
  accountId: number | null,
  loggedInUser: AuthenticatedWsUser | undefined,
): Promise<{ user: AuthenticatedWsUser; accounts: PrBucketAccount[] }> => {
  const user = requireAuthenticatedUser(loggedInUser);

  if (accountId === user.id) {
    return { user, accounts: [ownAccount(user)] };
  }

  if (accountId !== null) {
    return {
      user,
      accounts: await cachedAccounts(user, accountId, async () => {
        const { orgMember } = await requireOrgMember(
          mongoStores,
          accountId,
          user,
        );
        return [toPrBucketAccount(orgMember)];
      }),
    };
  }

  return {
    user,
    accounts: await cachedAccounts(user, "every", async () => {
      const orgMembers = await mongoStores.orgMembers.findAll({
        "user.id": user.id,
      });
      const inactiveOrgIds = await findInactiveOrgIds(
        mongoStores,
        orgMembers.map(({ org }) => org.id),
      );
      return [
        ownAccount(user),
        ...orgMembers
          .filter(({ org }) => !inactiveOrgIds.has(org.id))
          .map(toPrBucketAccount),
      ];
    }),
  };
};
