import {
  arePublicHolidaysKnown,
  listPublicHolidaysCountries,
} from "@reviewflow/core";
import type { AccountOptionsDocument, MongoStores } from "@reviewflow/core";
import {
  defaultAccountOptions,
  parseAccountOptionsFile,
} from "@reviewflow/modules";
import type {
  AccountOptionsAccountType,
  AccountOptionsFile,
  AccountOptionsInput,
  AccountOptionsService,
  AccountOptionsSummary,
  ApproveOnLabel,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";
import type { ServiceResource } from "liwi-resources-server";
import { ResourcesServerError } from "liwi-resources-server";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import { callBotApi } from "../botApi.ts";
import { createComputedQuery } from "./computedQuery.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import { githubIdSchema, parsedByHandler } from "./paramsSchemas.ts";
import {
  isOrgOwner,
  requireAccount,
  requireAuthenticatedUser,
  requireOrgOwner,
} from "./requireAuth.ts";
import {
  createScopedQuery,
  matchNothing,
  toScopeOrUndefined,
} from "./scopedQuery.ts";
import { withDefaultItem } from "./withDefaultItem.ts";

const accountParamsSchema = z.object({ accountId: githubIdSchema });

type RepositorySync = NonNullable<AccountOptionsDocument["repositorySync"]>;

const toRepositorySyncSummary = ({
  repository,
  commitSha,
  syncedAt,
  divergence,
  disabled,
  writeFailure,
  readmeFailure,
  pending,
}: RepositorySync): AccountOptionsSummary["repositorySync"] => ({
  repository,
  commitSha,
  syncedAt,
  divergence,
  disabled,
  writeFailure,
  readmeFailure,
  pending: pending !== undefined,
});

const toSummary = (
  {
    _id,
    accountType,
    options,
    changedBy,
    repositorySync,
  }: AccountOptionsDocument,
  viewerCanEdit: boolean,
): AccountOptionsSummary => ({
  _id,
  accountType,
  options,
  changedBy: { login: changedBy.login, at: changedBy.at, via: changedBy.via },
  repositorySync: repositorySync && toRepositorySyncSummary(repositorySync),
  viewerCanEdit,
});

const badRequest = (message: string): ResourcesServerError =>
  new ResourcesServerError("BAD_REQUEST", message);

type OptionsInputFile = AccountOptionsFile &
  Pick<AccountOptionsInput, "labels">;

const parseOptionsInput = (options: unknown): OptionsInputFile => {
  if (
    typeof options !== "object" ||
    options === null ||
    Array.isArray(options)
  ) {
    throw badRequest("Invalid options: options must be an object");
  }
  const parsed = parseAccountOptionsFile(JSON.stringify(options));
  if (!parsed.valid) throw badRequest(`Invalid options: ${parsed.reason}`);
  const { labels, ...file } = parsed.file;
  if (!labels) throw badRequest("Invalid options: `labels` is required");
  return { ...file, labels };
};

interface NamedEntry {
  id?: number;
  name: string;
}

const requireIds = (
  entries: NamedEntry[],
  kind: "repository" | "team",
): { id: number; name: string }[] =>
  entries.map(({ id, name }) => {
    if (id === undefined) throw badRequest(`The ${kind} \`${name}\` has no id`);
    return { id, name };
  });

/** the current names, from the stores: a name sent by the client is display only */
const replaceByKnown = <Ref extends { id: number }>(
  entries: { id: number; name: string }[],
  knownById: Map<number, Ref>,
  refusal: (name: string) => string,
): Ref[] =>
  entries.map(({ id, name }) => {
    const known = knownById.get(id);
    if (!known) throw badRequest(refusal(name));
    return known;
  });

const repositoryNameOf = (fullName: string): string =>
  fullName.slice(fullName.indexOf("/") + 1);

interface AccountRepositories {
  byId: Map<number, RepositoryRef>;
  archivedNamesById: ReadonlyMap<number, string>;
}

const findAccountRepositories = async (
  mongoStores: MongoStores,
  accountId: number,
  ids: number[],
): Promise<AccountRepositories> => {
  if (ids.length === 0) {
    return { byId: new Map(), archivedNamesById: new Map() };
  }
  const repositories = await mongoStores.repositories.findAll({
    _id: { $in: [...new Set(ids)] },
    "account.id": accountId,
  });
  return {
    byId: new Map(
      repositories.map(({ _id, fullName }) => [
        _id,
        { id: _id, name: repositoryNameOf(fullName) },
      ]),
    ),
    archivedNamesById: new Map(
      repositories
        .filter(({ archived }) => archived)
        .map(({ _id, fullName }) => [_id, repositoryNameOf(fullName)]),
    ),
  };
};

/** an archived repository takes no pull request: the options cannot name one */
const refuseArchivedRepositories = (
  ids: number[],
  { archivedNamesById }: AccountRepositories,
): void => {
  const names = [...new Set(ids)]
    .map((id) => archivedNamesById.get(id))
    .filter((name) => name !== undefined)
    .map((name) => `\`${name}\``);
  if (names.length === 0) return;
  if (names.length === 1) {
    throw badRequest(`${names[0]} is archived: remove it from the options`);
  }
  throw badRequest(
    `${names.join(", ")} are archived: remove them from the options`,
  );
};

const findOrgTeams = async (
  mongoStores: MongoStores,
  orgId: number,
  ids: number[],
): Promise<Map<number, TeamRef>> => {
  if (ids.length === 0) return new Map();
  const teams = await mongoStores.orgTeams.findAll({
    _id: { $in: [...new Set(ids)] },
    "org.id": orgId,
  });
  return new Map(teams.map(({ _id, name }) => [_id, { id: _id, name }]));
};

/**
 * Repositories must be the account's and teams the org's: the bot trusts the
 * ids it receives. Authors pass as sent: the bot reads each one's login from
 * GitHub, by id when it has one.
 */
const validateOptionsInput = async (
  mongoStores: MongoStores,
  accountId: number,
  accountType: AccountOptionsAccountType,
  file: OptionsInputFile,
): Promise<AccountOptionsInput> => {
  const lint = file.lintPullRequestTitleWithConventionalCommit;
  const lintSetting =
    typeof lint === "boolean" ? lint : requireIds(lint, "repository");
  const lintRepositories = typeof lintSetting === "boolean" ? [] : lintSetting;
  const approveOnLabelRules = (file.approveOnLabel ?? []).map((rule) => ({
    labelNames: rule.labelNames,
    repositories: requireIds(rule.repositories, "repository"),
    commitAuthorsTeams: rule.commitAuthorsTeams
      ? requireIds(rule.commitAuthorsTeams, "team")
      : undefined,
    slackChannelOnMerge: rule.slackChannelOnMerge,
  }));
  const approveOnLabelRepositories = approveOnLabelRules.flatMap(
    ({ repositories }) => repositories,
  );
  const commitAuthorsTeams = approveOnLabelRules.flatMap(
    ({ commitAuthorsTeams: teams }) => teams ?? [],
  );

  if (
    accountType === "User" &&
    approveOnLabelRules.some((rule) => rule.commitAuthorsTeams)
  ) {
    throw badRequest(
      "Commit authors teams are only available to organizations",
    );
  }

  const [accountRepositories, teamsById] = await Promise.all([
    findAccountRepositories(
      mongoStores,
      accountId,
      [...lintRepositories, ...approveOnLabelRepositories].map(({ id }) => id),
    ),
    findOrgTeams(
      mongoStores,
      accountId,
      commitAuthorsTeams.map(({ id }) => id),
    ),
  ]);
  const toRepositoryRefs = (entries: { id: number; name: string }[]) =>
    replaceByKnown(
      entries,
      accountRepositories.byId,
      (name) => `\`${name}\` is not a repository of this account`,
    );

  const input: AccountOptionsInput = {
    autoAssignToCreator: file.autoAssignToCreator,
    cleanTitle: file.cleanTitle,
    lintPullRequestTitleWithConventionalCommit:
      typeof lintSetting === "boolean"
        ? lintSetting
        : toRepositoryRefs(lintSetting),
    requiresReviewRequest: file.requiresReviewRequest,
    labels: file.labels,
    prDefaultOptions: file.prDefaultOptions,
    ignoredRepositories: file.ignoredRepositories,
    autoReviewers: file.autoReviewers,
    disableAutoMerge: file.disableAutoMerge,
    autoMergeRenovateWithSkipCi: file.autoMergeRenovateWithSkipCi,
    disableBypassMergeFor: file.disableBypassMergeFor,
    checksAllowedToFail: file.checksAllowedToFail,
    onlyEnforceProgressWhenAutomergeEnabled:
      file.onlyEnforceProgressWhenAutomergeEnabled,
    experimentalFeatures: file.experimentalFeatures,
    botUsers: file.botUsers,
    trustedApprovalApps: file.trustedApprovalApps,
    defaultDmSettings: file.defaultDmSettings,
    requireDescription: file.requireDescription,
    suggestBranchName: file.suggestBranchName,
  };
  if (file.titleTicket) input.titleTicket = file.titleTicket;
  if (file.allowedBaseBranches) {
    input.allowedBaseBranches = file.allowedBaseBranches;
  }
  if (file.publicHolidays) {
    if (!arePublicHolidaysKnown(file.publicHolidays)) {
      throw badRequest(
        `No country or region has the code \`${file.publicHolidays}\``,
      );
    }
    input.publicHolidays = file.publicHolidays;
  }
  if (file.restrictAutoMergeTo) {
    input.restrictAutoMergeTo = file.restrictAutoMergeTo;
  }
  if (file.warnOnForcePushAfterReviewStarted) {
    input.warnOnForcePushAfterReviewStarted =
      file.warnOnForcePushAfterReviewStarted;
  }
  if (file.approveOnLabel) {
    input.approveOnLabel = approveOnLabelRules.map(
      ({
        labelNames,
        repositories,
        commitAuthorsTeams: teams,
        slackChannelOnMerge,
      }) => {
        const rule: ApproveOnLabel = {
          labelNames,
          repositories: toRepositoryRefs(repositories),
        };
        if (teams) {
          rule.commitAuthorsTeams = replaceByKnown(
            teams,
            teamsById,
            (name) => `\`${name}\` is not a team of this organization`,
          );
        }
        if (slackChannelOnMerge) rule.slackChannelOnMerge = slackChannelOnMerge;
        return rule;
      },
    );
  }
  if (file.autoApproveLabel) input.autoApproveLabel = file.autoApproveLabel;
  refuseArchivedRepositories(
    [...lintRepositories, ...approveOnLabelRepositories].map(({ id }) => id),
    accountRepositories,
  );
  return input;
};

const requireBasedOn = (basedOn: unknown): number | null => {
  if (basedOn === null || Number.isSafeInteger(basedOn)) {
    return basedOn as number | null;
  }
  throw badRequest("Reload the page to change the options");
};

const requireRepositoryId = (repositoryId: unknown): number | null => {
  if (repositoryId === null) return null;
  if (
    typeof repositoryId !== "number" ||
    !Number.isSafeInteger(repositoryId) ||
    repositoryId <= 0
  ) {
    throw badRequest("Invalid repository id");
  }
  return repositoryId;
};

export const createAccountOptionsService = (
  { mongoStores }: ResourcesContext,
  scopes: MembershipScopes,
): ServiceResource<AccountOptionsService, AuthenticatedWsUser> => {
  /**
   * The GitHub owners of an org, role read live on every write; the user
   * themselves for a personal account. `requireOrgMember` refuses an org
   * suspended or uninstalled.
   */
  const requireOptionsEditor = async (
    accountId: number,
    loggedInUser: AuthenticatedWsUser | undefined,
  ): Promise<{
    user: AuthenticatedWsUser;
    accountType: AccountOptionsAccountType;
  }> => {
    const user = requireAuthenticatedUser(loggedInUser);
    if (accountId === user.id) return { user, accountType: "User" };
    await requireOrgOwner(mongoStores, accountId, user);
    return { user, accountType: "Organization" };
  };

  const changedByOf = ({ id, login }: AuthenticatedWsUser) => ({ id, login });

  return {
    paramsSchemas: {
      queries: { queryAccountOptions: accountParamsSchema },
      operations: {
        setAccountOptions: accountParamsSchema.extend({
          options: parsedByHandler<AccountOptionsInput>(),
          // left to `requireBasedOn`, which asks an older page, sending none, to reload
          basedOn: z.any().default(undefined),
        }),
        setAccountOptionsRepositorySync: accountParamsSchema.extend({
          repositoryId: githubIdSchema.nullable(),
        }),
        overwriteAccountOptionsRepository: accountParamsSchema,
      },
    },
    queries: {
      queryPublicHolidaysCountries: (params, loggedInUser) => {
        requireAuthenticatedUser(loggedInUser);
        return createComputedQuery({
          keyPath: "code",
          read: () => Promise.resolve(listPublicHolidaysCountries()),
        });
      },

      queryAccountOptions: async ({ accountId }, loggedInUser) => {
        const { user, account } = await requireAccount(
          mongoStores,
          accountId,
          loggedInUser,
        );
        const accountType: AccountOptionsAccountType =
          account.id === user.id ? "User" : "Organization";
        const viewerCanEdit =
          accountType === "User" || (await isOrgOwner(accountId, user));
        const defaultSummary: AccountOptionsSummary = {
          _id: accountId,
          accountType,
          options: { ...defaultAccountOptions },
          viewerCanEdit,
        };

        const createQuery = (isAuthorized: boolean | undefined) => {
          const query = mongoStores.accountOptions.createQuerySingleItem({
            criteria: isAuthorized ? { _id: accountId } : matchNothing,
            transformer: (document) => toSummary(document, viewerCanEdit),
          });
          return isAuthorized ? withDefaultItem(query, defaultSummary) : query;
        };

        if (accountType === "User") return createQuery(true);

        return createScopedQuery({
          user,
          scopes,
          resolveScope: () =>
            toScopeOrUndefined(async () => {
              await requireAccount(mongoStores, accountId, user);
              return true;
            }),
          createQuery,
        });
      },
    },

    operations: {
      setAccountOptions: async (
        { accountId, options, basedOn },
        loggedInUser,
      ) => {
        const { user, accountType } = await requireOptionsEditor(
          accountId,
          loggedInUser,
        );
        const input = await validateOptionsInput(
          mongoStores,
          accountId,
          accountType,
          parseOptionsInput(options),
        );

        await callBotApi("/account/options", {
          accountId,
          options: input,
          basedOn: requireBasedOn(basedOn),
          changedBy: changedByOf(user),
        });
      },

      setAccountOptionsRepositorySync: async (
        { accountId, repositoryId },
        loggedInUser,
      ) => {
        const { user } = await requireOptionsEditor(accountId, loggedInUser);
        const checkedRepositoryId = requireRepositoryId(repositoryId);
        if (checkedRepositoryId !== null) {
          const repository =
            await mongoStores.repositories.findByKey(checkedRepositoryId);
          if (repository?.account.id !== accountId) {
            throw badRequest("Not a repository of this account");
          }
          if (repository.archived) {
            throw badRequest(
              `\`${repositoryNameOf(repository.fullName)}\` is archived: an archived repository takes no commit`,
            );
          }
        }

        await callBotApi("/account/options/repository-sync", {
          accountId,
          repositoryId: checkedRepositoryId,
          changedBy: changedByOf(user),
        });
      },

      overwriteAccountOptionsRepository: async (
        { accountId },
        loggedInUser,
      ) => {
        const { user } = await requireOptionsEditor(accountId, loggedInUser);

        await callBotApi("/account/options/repository-sync/overwrite", {
          accountId,
          changedBy: changedByOf(user),
        });
      },
    },
  };
};
