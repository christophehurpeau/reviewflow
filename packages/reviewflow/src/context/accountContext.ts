import type {
  AccountEmbed,
  AccountEmbedWithoutType,
  AccountInfo,
  AccountType,
  Config,
  Org,
  OrgMember,
  User,
} from "@reviewflow/core";
import { getTeams } from "@reviewflow/core";
import { Lock } from "lock";
import type { EventsWithOrganisation } from "../events/account-handlers/utils/createHandlerOrgChange";
import type { ProbotEvent } from "../events/probot-types";
import type { AppContext } from "./AppContext.ts";
import { getOrCreateAccount } from "./getOrCreateAccount.ts";
import type { EventsWithRepository } from "./repoContext.ts";
import type { TeamSlack } from "./slack/initTeamSlack.ts";
import { initTeamSlack } from "./slack/initTeamSlack.ts";
import { syncAccountLogin } from "./syncAccountLogin.ts";

export interface AccountContext<TeamNames extends string = any> {
  config: Config<TeamNames>;
  accountEmbed: AccountEmbed;
  slack: TeamSlack;
  /** init slack after installation in webapp */
  initSlack: () => Promise<void>;
  getMembersForTeams: (teamIds: number[]) => Promise<AccountEmbedWithoutType[]>;
  getGithubTeamsForMember: (memberId: number) => Promise<OrgMember["teams"]>;
  getTeamsForUser: (githubUserId: number) => TeamNames[];
  updateGithubTeamMembers: () => Promise<void>;
  lock: (callback: () => Promise<void> | void) => Promise<void>;
}

const initAccountContext = async <
  EventName extends EventsWithOrganisation | EventsWithRepository,
>(
  appContext: AppContext,
  context: ProbotEvent<EventName>,
  config: Config,
  accountInfo: AccountInfo,
): Promise<AccountContext> => {
  const account = await getOrCreateAccount(
    appContext,
    context.octokit,
    "installation" in context.payload
      ? context.payload.installation?.id
      : undefined,
    accountInfo,
  );
  const initSlack = (account: Org | User): ReturnType<typeof initTeamSlack> =>
    initTeamSlack(appContext, context, config, account);
  const slackPromise = initSlack(account);

  // keyed by the immutable user id: a login can be renamed, then registered by
  // another account
  let githubUserIdToTeams = new Map<number, string[]>();

  const updateGithubTeamMembers = async (): Promise<void> => {
    if (accountInfo.type !== "Organization") {
      return;
    }

    const members = await appContext.mongoStores.orgMembers.findAll({
      "org.id": accountInfo.id,
    });

    // rebuilt rather than updated, so a member who left the org loses their teams
    githubUserIdToTeams = new Map(
      members.map((member) => [member.user.id, getTeams(config, member)]),
    );
  };

  await updateGithubTeamMembers();

  const lock = Lock();

  return {
    config,
    accountEmbed: {
      id: accountInfo.id,
      login: accountInfo.login,
      type: accountInfo.type as AccountType,
    },
    lock: (callback: () => Promise<void> | void): Promise<void> => {
      return new Promise((resolve, reject) => {
        const logInfos = { account: accountInfo.login };
        context.log.info(logInfos, "lock: try to lock account");
        // oxlint-disable-next-line typescript/no-misused-promises
        lock("_", async (createReleaseCallback) => {
          const release = createReleaseCallback(() => {});
          context.log.info(logInfos, "lock: lock account acquired");
          try {
            await callback();
          } catch (error) {
            context.log.info(logInfos, "lock: release account (with error)");
            release();
            // oxlint-disable-next-line typescript/prefer-promise-reject-errors
            reject(error);
            return;
          }
          context.log.info(logInfos, "lock: release account");
          release();
          resolve();
        });
      });
    },

    getTeamsForUser: (githubUserId): string[] =>
      githubUserIdToTeams.get(githubUserId) || [],

    getMembersForTeams: async (teamIds): Promise<AccountEmbedWithoutType[]> => {
      if (!teamIds || teamIds.length === 0) return [];
      if (accountInfo.type !== "Organization") {
        throw new Error(
          `Invalid account type "${accountInfo.type}" for getMembersForTeam`,
        );
      }
      const cursor = await appContext.mongoStores.orgMembers.cursor<
        Pick<OrgMember, "user">
      >({
        "org.id": account._id,
        "teams.id": { $in: teamIds },
      });
      await cursor.limit(100);
      const orgMembers = await cursor.toArray();
      return orgMembers.map((member) => member.user);
    },
    getGithubTeamsForMember: async (memberId): Promise<OrgMember["teams"]> => {
      if (accountInfo.type !== "Organization") {
        throw new Error(
          `Invalid account type "${accountInfo.type}" for getGithubTeamsForMember`,
        );
      }
      const orgMember = await appContext.mongoStores.orgMembers.findOne({
        "org.id": account._id,
        "user.id": memberId,
      });
      return orgMember ? orgMember.teams : [];
    },
    updateGithubTeamMembers,

    slack: await slackPromise,

    async initSlack(): Promise<void> {
      // get latest account
      const account = await getOrCreateAccount(
        appContext,
        context.octokit,
        context.payload.installation?.id,
        accountInfo,
      );
      const slack = await initSlack(account);
      (this as AccountContext).slack = slack;
    },
  };
};

// keyed by the immutable account id: a login can be renamed, then registered
// by another account
const accountContextsPromise = new Map<number, Promise<AccountContext>>();
const accountContexts = new Map<number, AccountContext>();

export const getExistingAccountContext = (
  accountInfo: AccountInfo,
): Promise<AccountContext> | null => {
  const existingAccountContext = accountContexts.get(accountInfo.id);
  if (existingAccountContext) return Promise.resolve(existingAccountContext);

  const existingPromise = accountContextsPromise.get(accountInfo.id);
  if (existingPromise) return existingPromise;

  return null;
};

/**
 * The next event of the account then rebuilds it through `getOrCreateAccount`,
 * which resyncs an account reinstalled meanwhile.
 */
export const deleteAccountContext = (accountId: number): void => {
  accountContextsPromise.delete(accountId);
  accountContexts.delete(accountId);
};

export const obtainAccountContext = <
  EventName extends EventsWithOrganisation | EventsWithRepository,
>(
  appContext: AppContext,
  context: ProbotEvent<EventName>,
  config: Config,
  accountInfo: AccountInfo,
): Promise<AccountContext> => {
  const existingAccountContext = accountContexts.get(accountInfo.id);
  if (existingAccountContext) {
    if (existingAccountContext.accountEmbed.login === accountInfo.login) {
      return Promise.resolve(existingAccountContext);
    }
    // follows a rename, once stored so that a failure is retried on the next
    // event: the embed is shared by the account's repo contexts and copied into
    // the documents they write
    return syncAccountLogin(appContext.mongoStores, accountInfo).then(() => {
      existingAccountContext.accountEmbed.login = accountInfo.login;
      return existingAccountContext;
    });
  }

  const existingPromise = accountContextsPromise.get(accountInfo.id);
  if (existingPromise) return existingPromise;

  const promise = initAccountContext(
    appContext,
    context,
    config,
    accountInfo,
  ).then(
    (accountContext) => {
      accountContextsPromise.delete(accountInfo.id);
      accountContexts.set(accountInfo.id, accountContext);
      return accountContext;
    },
    (error: unknown) => {
      // otherwise every next event of this account replays the same error
      accountContextsPromise.delete(accountInfo.id);
      throw error;
    },
  );
  accountContextsPromise.set(accountInfo.id, promise);

  return promise;
};
