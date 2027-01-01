import { isPaidEnabled } from "@reviewflow/core";
import type { MongoStores, Org, OrgMember } from "@reviewflow/core";
import {
  defaultDmSettings,
  isMessageCategory,
  isNotificationTarget,
  messageCategories,
  paidFeaturesContactEmail,
} from "@reviewflow/modules";
import type {
  OrgMergeByPolicy,
  OrgPersonalTokensPolicy,
  OrgSettings,
  OrgSlackStatus,
  OrgSummary,
  OrgTeamOption,
  OrgsService,
  UserDmSettingsSummary,
} from "@reviewflow/modules";
import type { ServiceResource } from "liwi-resources-server";
import { ResourcesServerError } from "liwi-resources-server";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import { callBotApi } from "../botApi.ts";
import { setDmSetting, setTeamSilenced } from "../dm/updateUserDmSettings.ts";
import { orgAllowsPersonalTokens } from "../orgAllowsPersonalTokens.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import { requireMergeByOrNull } from "./mergeBy.ts";
import { githubIdSchema, mergeBySchema } from "./paramsSchemas.ts";
import {
  createNotOrgMemberError,
  isOrgOwner,
  requireAuthenticatedUser,
  requireOrgMember,
  requireOrgOwner,
} from "./requireAuth.ts";
import {
  createScopedQuery,
  matchNothing,
  toScopeOrUndefined,
} from "./scopedQuery.ts";
import { createSyncGate } from "./syncGate.ts";
import { readVisibleTeamsCriteria } from "./visibleTeams.ts";

const orgParamsSchema = z.object({ orgId: githubIdSchema });

const targetSchema = z.enum(["feed", "slack"]);

const buildSlackStatus = (
  org: Org,
  orgMember: OrgMember,
  slackTeamName: string | undefined,
): OrgSlackStatus => {
  const usesDeprecatedCustomApp = !!org.slackToken;

  if (!org.slackTeamId && !usesDeprecatedCustomApp) {
    return { state: "app-not-installed", usesDeprecatedCustomApp };
  }

  if (!orgMember.slack) {
    return {
      state: "user-not-linked",
      teamName: slackTeamName,
      teamId: org.slackTeamId,
      usesDeprecatedCustomApp,
    };
  }

  return {
    state: orgMember.slack.tokenRevokedAt ? "token-revoked" : "linked",
    teamName: slackTeamName,
    teamId: orgMember.slack.teamId || org.slackTeamId,
    userId: orgMember.slack.id,
    usesDeprecatedCustomApp,
  };
};

const requireOrg = async (
  mongoStores: MongoStores,
  orgId: number,
): Promise<Org> => {
  const org = await mongoStores.orgs.findByKey(orgId);
  if (!org) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown organization");
  }
  return org;
};

export const createOrgsService = (
  { mongoStores }: ResourcesContext,
  scopes: MembershipScopes,
  syncGate = createSyncGate(),
): ServiceResource<OrgsService, AuthenticatedWsUser> => ({
  paramsSchemas: {
    queries: {
      queryOrgSettings: z.object({ orgLogin: z.string() }),
      queryMyDmSettings: orgParamsSchema,
      queryOrgPersonalTokensPolicy: orgParamsSchema,
      queryOrgMergeByPolicy: orgParamsSchema,
      queryOrgTeams: orgParamsSchema,
    },
    operations: {
      setDmSetting: orgParamsSchema.extend({
        target: targetSchema,
        key: z.enum(messageCategories),
        value: z.boolean(),
      }),
      setTeamSilenced: orgParamsSchema.extend({
        target: targetSchema,
        teamId: githubIdSchema,
        silenced: z.boolean(),
      }),
      forceSync: orgParamsSchema,
      setAllowPersonalTokens: orgParamsSchema.extend({ allow: z.boolean() }),
      setMyOrgMergeBy: orgParamsSchema.extend({ mergeBy: mergeBySchema }),
      setOrgMergeBy: orgParamsSchema.extend({ mergeBy: mergeBySchema }),
    },
  },
  queries: {
    queryMyOrgs: (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      const findOrgIds = async (): Promise<number[]> => {
        const orgMembers = await mongoStores.orgMembers.findAll({
          "user.id": user.id,
        });
        return orgMembers.map(({ org }) => org.id).toSorted((a, b) => a - b);
      };

      return createScopedQuery({
        user,
        scopes,
        resolveScope: findOrgIds,
        createQuery: (orgIds) =>
          mongoStores.orgs.createQueryCollection({
            criteria: { _id: { $in: orgIds ?? [] } },
            sort: { login: 1 },
            transformer: (org): OrgSummary => ({
              _id: org._id,
              login: org.login,
              status: org.status,
              installationId: org.installationId,
              allowPersonalTokens: orgAllowsPersonalTokens(org),
              paidEnabled: isPaidEnabled(org),
            }),
          }),
      });
    },

    queryOrgPersonalTokensPolicy: async ({ orgId }, loggedInUser) => {
      const { user } = await requireOrgMember(mongoStores, orgId, loggedInUser);
      const viewerIsOwner = await isOrgOwner(orgId, user);

      return createScopedQuery({
        user,
        scopes,
        resolveScope: () =>
          toScopeOrUndefined(async () => {
            await requireOrgMember(mongoStores, orgId, user);
            return true;
          }),
        createQuery: (isMember) =>
          mongoStores.orgs.createQuerySingleItem({
            criteria: isMember ? { _id: orgId } : matchNothing,
            transformer: (org): OrgPersonalTokensPolicy => ({
              _id: org._id,
              allowPersonalTokens: orgAllowsPersonalTokens(org),
              paidEnabled: isPaidEnabled(org),
              viewerIsOwner,
            }),
          }),
      });
    },

    queryOrgMergeByPolicy: async ({ orgId }, loggedInUser) => {
      const { user } = await requireOrgMember(mongoStores, orgId, loggedInUser);
      const viewerIsOwner = await isOrgOwner(orgId, user);

      return createScopedQuery({
        user,
        scopes,
        resolveScope: () =>
          toScopeOrUndefined(async () => {
            await requireOrgMember(mongoStores, orgId, user);
            return true;
          }),
        createQuery: (isMember) =>
          mongoStores.orgs.createQuerySingleItem({
            criteria: isMember ? { _id: orgId } : matchNothing,
            transformer: (org): OrgMergeByPolicy => ({
              _id: org._id,
              // `syncOrg` upserts orgs without a config
              mergeBy: (org.config as Org["config"] | undefined)?.mergeBy,
              viewerIsOwner,
            }),
          }),
      });
    },

    queryOrgTeams: async ({ orgId }, loggedInUser) => {
      const membership = await requireOrgMember(
        mongoStores,
        orgId,
        loggedInUser,
      );

      return mongoStores.orgTeams.createQueryCollection({
        criteria: await readVisibleTeamsCriteria(mongoStores, membership),
        sort: { name: 1 },
        transformer: ({ _id, name, slug }): OrgTeamOption => ({
          _id,
          name,
          slug,
        }),
      });
    },

    queryOrgSettings: async ({ orgLogin }, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      const org = await mongoStores.orgs.findOne({ login: orgLogin });
      // answered as an org of others: which ones reviewflow knows is not told
      if (!org) throw createNotOrgMemberError();
      await requireOrgMember(mongoStores, org._id, user);

      // read once: an option changed later shows from the next subscription
      const [slackTeam, accountOptions] = await Promise.all([
        org.slackTeamId
          ? mongoStores.slackTeams.findByKey(org.slackTeamId)
          : undefined,
        mongoStores.accountOptions.findByKey(org._id),
      ]);

      return mongoStores.orgMembers.createQuerySingleItem({
        criteria: { "org.id": org._id, "user.id": user.id },
        transformer: (orgMember): OrgSettings => ({
          _id: orgMember._id,
          orgId: org._id,
          login: org.login,
          slack: buildSlackStatus(org, orgMember, slackTeam?.teamName),
          githubTeams: orgMember.teams.map(({ id, name, slug }) => ({
            id,
            name,
            slug,
          })),
          defaultDmSettings: {
            ...defaultDmSettings,
            ...accountOptions?.options.defaultDmSettings,
          },
          mergeBy: orgMember.mergeBy,
        }),
      });
    },

    queryMyDmSettings: async ({ orgId }, loggedInUser) => {
      const { user } = await requireOrgMember(mongoStores, orgId, loggedInUser);

      return createScopedQuery({
        user,
        scopes,
        resolveScope: () =>
          toScopeOrUndefined(async () => {
            await requireOrgMember(mongoStores, orgId, user);
            return true;
          }),
        createQuery: (isMember) =>
          mongoStores.userDmSettings.createQuerySingleItem({
            criteria: isMember ? { orgId, userId: user.id } : matchNothing,
            transformer: ({
              _id,
              settings,
              silentTeams,
              feedSettings,
              feedSilentTeamIds,
            }): UserDmSettingsSummary => ({
              _id,
              settings,
              silentTeamIds: silentTeams?.map((team) => team.id) ?? [],
              feedSettings: feedSettings ?? {},
              feedSilentTeamIds: feedSilentTeamIds ?? [],
            }),
          }),
      });
    },
  },

  operations: {
    setDmSetting: async ({ orgId, target, key, value }, loggedInUser) => {
      // the params come from the websocket: their type is not checked
      if (
        !isNotificationTarget(target) ||
        !isMessageCategory(key) ||
        typeof value !== "boolean"
      ) {
        throw new ResourcesServerError("BAD_REQUEST", "Unknown setting");
      }
      const { user } = await requireOrgMember(mongoStores, orgId, loggedInUser);

      await setDmSetting(mongoStores, {
        orgId,
        userId: user.id,
        target,
        key,
        value,
      });
    },

    setTeamSilenced: async (
      { orgId, target, teamId, silenced },
      loggedInUser,
    ) => {
      const { user, orgMember } = await requireOrgMember(
        mongoStores,
        orgId,
        loggedInUser,
      );
      if (!isNotificationTarget(target)) {
        throw new ResourcesServerError("BAD_REQUEST", "Unknown setting");
      }
      const team = orgMember.teams.find(({ id }) => id === teamId);
      if (!team) {
        throw new ResourcesServerError(
          "NOT_FOUND",
          "You do not belong to this team",
        );
      }

      await setTeamSilenced(mongoStores, {
        orgId,
        userId: user.id,
        target,
        team,
        silenced,
      });
    },

    forceSync: async ({ orgId }, loggedInUser) => {
      await requireOrgMember(mongoStores, orgId, loggedInUser);
      const org = await requireOrg(mongoStores, orgId);

      await syncGate({ accountId: org._id, key: `org:${org._id}` }, () =>
        callBotApi("/sync/org", { orgId: org._id }),
      );
    },

    setAllowPersonalTokens: async ({ orgId, allow }, loggedInUser) => {
      const { user } = await requireOrgOwner(mongoStores, orgId, loggedInUser);
      if (allow && !isPaidEnabled(await requireOrg(mongoStores, orgId))) {
        throw new ResourcesServerError(
          "FORBIDDEN",
          `Personal tokens need the paid features, contact ${paidFeaturesContactEmail}`,
        );
      }

      await mongoStores.orgs.partialUpdateByKey(orgId, {
        $set: {
          "config.allowPersonalTokens": allow,
          "config.allowPersonalTokensChangedBy": {
            id: user.id,
            login: user.login,
            at: new Date(),
          },
        },
      });
    },

    setMyOrgMergeBy: async ({ orgId, mergeBy }, loggedInUser) => {
      requireMergeByOrNull(mergeBy);
      const { orgMember } = await requireOrgMember(
        mongoStores,
        orgId,
        loggedInUser,
      );

      await mongoStores.orgMembers.partialUpdateByKey(
        orgMember._id,
        mergeBy === null
          ? { $unset: { mergeBy: true } }
          : { $set: { mergeBy } },
      );
    },

    setOrgMergeBy: async ({ orgId, mergeBy }, loggedInUser) => {
      requireMergeByOrNull(mergeBy);
      const { user } = await requireOrgOwner(mongoStores, orgId, loggedInUser);
      const changedBy = { id: user.id, login: user.login, at: new Date() };

      await mongoStores.orgs.partialUpdateByKey(
        orgId,
        mergeBy === null
          ? {
              $unset: { "config.mergeBy": true },
              $set: { "config.mergeByChangedBy": changedBy },
            }
          : {
              $set: {
                "config.mergeBy": mergeBy,
                "config.mergeByChangedBy": changedBy,
              },
            },
      );
    },
  },
});
