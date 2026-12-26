import type {
  AccountInfo,
  MongoStores,
  Org,
  OrgTeamEmbed,
  SlackMessage,
  User,
} from "@reviewflow/core";
import type { MessageCategory } from "@reviewflow/modules";
import { WebClient } from "@slack/web-api";
import type { CodedError } from "@slack/web-api";
import { getUserDmSettings } from "../../dm/getUserDmSettings.ts";
import type { ProbotEvent } from "../../events/probot-types";
import type { AppContext } from "../AppContext.ts";
import type {
  ChannelSlackMessageResult,
  PostSlackMessageResult,
  TeamSlack,
} from "./TeamSlack.ts";
import { voidTeamSlack } from "./voidTeamSlack.ts";

export type { TeamSlack } from "./TeamSlack";

async function getSlackAccountFromAccount(
  mongoStores: MongoStores,
  account: Org | User,
): Promise<string | undefined> {
  // This is first for legacy org using their own slackToken and slack app. Keep using them.
  if ("slackToken" in account) return account.slackToken;
  if ("slackTeamId" in account && account.slackTeamId != null) {
    const slackTeam = await mongoStores.slackTeams.findByKey(
      account.slackTeamId,
    );
    return slackTeam?.botAccessToken;
  }
  return undefined;
}

interface MemberObject {
  member: {
    id: string;
    userGithubId: number;
    teamId?: string;
    /** the requested-reviews bucket matches on them, so the home needs them */
    teams: OrgTeamEmbed[] | undefined;
  };
  slackClient?: WebClient;
  im: any;
}

export const initTeamSlack = async (
  { mongoStores, slackHome }: AppContext,
  context: ProbotEvent<any>,
  account: Org | User,
): Promise<TeamSlack> => {
  const slackToken = await getSlackAccountFromAccount(mongoStores, account);

  if (!slackToken) {
    return voidTeamSlack();
  }

  const orgSlackClient = new WebClient(slackToken);

  const membersMap = new Map<string, MemberObject>();
  const membersInDb = await mongoStores.orgMembers.findAll({
    "org.id": account._id,
  });

  membersInDb.forEach((member) => {
    if (member.slack?.id && !membersMap.has(member.user.login)) {
      membersMap.set(member.user.login, {
        member: {
          id: member.slack.id,
          userGithubId: member.user.id,
          teamId: member.slack.teamId,
          teams: member.teams,
        },
        im: undefined,
      });
    }
  });

  const getSlackClient = (teamId?: string): WebClient | undefined => {
    if (
      !teamId ||
      !("slackTeamId" in account) ||
      !account.slackTeamId ||
      account.slackTeamId === teamId
    ) {
      return orgSlackClient;
    }

    if (!account.config.canUseExternalSlack) {
      return undefined;
    }

    // TODO support external slack
    return undefined;
  };

  const openConversation = async (
    slackClient: WebClient,
    userId: string,
  ): Promise<any> => {
    try {
      const im: any = await slackClient.conversations.open({
        users: userId,
      });
      return im.channel;
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "An API error occurred: account_inactive"
      ) {
        // TODO save in db that the user is inactive and display a error message in app
        return null;
      }
      context.log.error(
        `Could not create im for ${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  for (const user of membersMap.values()) {
    const slackClient = getSlackClient(user.member.teamId);
    if (slackClient) {
      user.slackClient = slackClient;
      const im = await openConversation(slackClient, user.member.id);
      if (im) user.im = im;
    }
  }

  return {
    mention: (githubLogin: string): string => {
      // TODO pass AccountInfo instead
      if (githubLogin.endsWith("[bot]")) {
        return `:robot_face: ${githubLogin.slice(0, -"[bot]".length)}`;
      }
      const user = membersMap.get(githubLogin);
      if (!user) return githubLogin;
      return process.env.REVIEWFLOW_DEBUG
        ? `<@${user.member.id}> (${githubLogin})`
        : `<@${user.member.id}>`;
    },
    postMessage: async (
      category: MessageCategory,
      toUser: AccountInfo,
      message: SlackMessage,
      forTeamIds: readonly number[] = [],
    ): Promise<PostSlackMessageResult> => {
      context.log.debug(
        {
          category,
          toUser,
          message,
        },
        "slack: post message",
      );
      if (process.env.DRY_RUN && process.env.DRY_RUN !== "false") return null;

      const userDmSettings = await getUserDmSettings(
        mongoStores,
        account._id,
        toUser.id,
      );

      if (!userDmSettings.settings[category]) return null;
      if (
        forTeamIds.length > 0 &&
        forTeamIds.every((teamId) =>
          userDmSettings.silentTeams?.some((team) => team.id === teamId),
        )
      ) {
        return null;
      }

      const user = membersMap.get(toUser.login);
      if (!user?.slackClient || !user.im) return null;

      try {
        const result = await user.slackClient.chat.postMessage({
          username: process.env.REVIEWFLOW_NAME,
          channel: user.im.id,
          text: process.env.REVIEWFLOW_DEBUG
            ? `${message.text} (${category})`
            : message.text,
          blocks: message.blocks,
          attachments: message.secondaryBlocks
            ? [{ blocks: message.secondaryBlocks }]
            : undefined,
          thread_ts: message.threadTs,
          unfurl_links: false,
          unfurl_media: false,
        });
        if (!result.ok) return null;
        return {
          ts: result.ts!,
          channel: result.channel!,
          user: toUser,
        };
      } catch (error) {
        context.log.error(
          {
            error,
            category,
            toUser,
            message,
          },
          "slack: failed to post message",
        );
        return null;
      }
    },
    postChannelMessage: async (
      channel: string,
      message: SlackMessage,
    ): Promise<ChannelSlackMessageResult | null> => {
      context.log.debug({ channel, message }, "slack: post channel message");
      if (process.env.DRY_RUN && process.env.DRY_RUN !== "false") return null;

      try {
        const result = await orgSlackClient.chat.postMessage({
          username: process.env.REVIEWFLOW_NAME,
          channel,
          text: message.text,
          blocks: message.blocks,
          unfurl_links: false,
          unfurl_media: false,
        });
        if (!result.ok) return null;
        return { ts: result.ts!, channel: result.channel! };
      } catch (error) {
        context.log.error(
          { error, channel, message },
          "slack: failed to post channel message",
        );
        return null;
      }
    },
    updateMessage: async (
      toUser: AccountInfo,
      ts: string,
      channel: string,
      message: SlackMessage,
    ): Promise<PostSlackMessageResult> => {
      context.log.debug({ ts, channel, message }, "slack: update message");
      if (process.env.DRY_RUN && process.env.DRY_RUN !== "false") return null;

      const user = membersMap.get(toUser.login);
      if (!user?.slackClient || !user.im) return null;

      try {
        const result = await user.slackClient.chat.update({
          ts,
          channel,
          text: message.text,
          blocks: message.blocks,
          attachments: message.secondaryBlocks
            ? [{ blocks: message.secondaryBlocks }]
            : undefined,
        });
        if (!result.ok) return null;
        return {
          ts: result.ts!,
          channel: result.channel!,
          user: toUser,
        };
      } catch (error) {
        context.log.error({ error }, "could not update message");
        return null;
      }
    },
    deleteMessage: async (
      toUser: AccountInfo,
      ts: string,
      channel: string,
    ): Promise<void> => {
      context.log.debug({ ts, channel }, "slack: delete message");

      const user = membersMap.get(toUser.login);
      if (!user?.slackClient || !user.im) return;

      await user.slackClient.chat.delete({
        ts,
        channel,
      });
    },
    addReaction: async (
      toUser: AccountInfo,
      ts: string,
      channel: string,
      name: string,
    ): Promise<void> => {
      context.log.debug({ ts, channel, name }, "slack: add reaction");

      const user = membersMap.get(toUser.login);
      if (!user?.slackClient || !user.im) return;

      try {
        await user.slackClient.reactions.add({
          timestamp: ts,
          channel,
          name,
        });
      } catch (error: CodedError | any) {
        // slack's own error is in `data`, `code` only says that it is one.
        // already_reacted: a request reviewed twice keeps the same message
        if (
          error?.data?.error === "message_not_found" ||
          error?.data?.error === "already_reacted"
        ) {
          return;
        }
        throw error;
      }
    },
    updateHome: (githubLogin: string): void => {
      context.log.debug({ githubLogin }, "update slack home");

      const user = membersMap.get(githubLogin);
      if (!user?.slackClient || !user.member) return;

      slackHome.scheduleUpdateMember(context.octokit.rest, user.slackClient, {
        user: { id: user.member.userGithubId, login: githubLogin },
        org: { id: account._id, login: account.login },
        slack: { id: user.member.id },
        teams: user.member.teams,
      } as any);
    },

    // the login is read from the stored membership, never from the caller: a
    // session can still carry a login its account renamed and another took
    updateSlackMember: async (userId): Promise<void> => {
      for (const [githubLogin, user] of membersMap) {
        if (user.member.userGithubId === userId) membersMap.delete(githubLogin);
      }

      const member = await mongoStores.orgMembers.findOne({
        "org.id": account._id,
        "user.id": userId,
      });

      if (!member?.slack) return;

      const slackClient = getSlackClient(member.slack.teamId);
      if (slackClient) {
        const im = await openConversation(slackClient, member.slack.id);
        membersMap.set(member.user.login, {
          member: {
            id: member.slack.id,
            userGithubId: member.user.id,
            teamId: member.slack.teamId,
            teams: member.teams,
          },
          slackClient,
          im,
        });
      }
    },
    pruneRemovedMembers: async (): Promise<void> => {
      const members = await mongoStores.orgMembers.findAll({
        "org.id": account._id,
      });
      const memberIds = new Set(members.map((member) => member.user.id));
      for (const [githubLogin, user] of membersMap) {
        if (!memberIds.has(user.member.userGithubId)) {
          membersMap.delete(githubLogin);
        }
      }
    },
    shouldShowLoginMessage: (githubLogin: string) => {
      return !membersMap.has(githubLogin);
    },
  };
};
