import type { AccountInfo, SlackMessage } from "@reviewflow/core";
import type { MessageCategory } from "@reviewflow/modules";

export interface SlackMessageResult {
  ts: string;
  channel: string;
  user: AccountInfo;
}

export interface ChannelSlackMessageResult {
  ts: string;
  channel: string;
}

export type PostSlackMessageResult = SlackMessageResult | null;

/**
 * Matched by id: a login can be renamed, then registered by another account.
 */
export interface GithubUser {
  id: bigint | number;
  login: string;
}

export interface TeamSlack {
  mention: (user: GithubUser) => string;
  postMessage: (
    category: MessageCategory,
    toUser: AccountInfo,
    message: SlackMessage,
    /** the teams it is for: not sent when the user silenced every one of them */
    forTeamIds?: readonly number[],
  ) => Promise<PostSlackMessageResult>;
  /** Posts in a channel the bot is a member of: null when it could not. */
  postChannelMessage: (
    channel: string,
    message: SlackMessage,
  ) => Promise<ChannelSlackMessageResult | null>;
  updateMessage: (
    toUser: AccountInfo,
    ts: string,
    channel: string,
    message: SlackMessage,
  ) => Promise<PostSlackMessageResult>;
  deleteMessage: (
    toUser: AccountInfo,
    ts: string,
    channel: string,
  ) => Promise<void>;
  addReaction: (
    toUser: AccountInfo,
    ts: string,
    channel: string,
    name: string,
  ) => Promise<void>;
  updateHome: (user: GithubUser) => void;
  updateSlackMember: (githubId: number) => Promise<void>;
  /** Stops messaging the users no longer stored as members of the account. */
  pruneRemovedMembers: () => Promise<void>;
  shouldShowLoginMessage: (user: GithubUser) => boolean;
}
