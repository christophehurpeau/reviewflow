import type { MessageCategory } from "../dm/MessageCategory.ts";
import type { MergeBy } from "../users/UsersService.ts";

export interface OrgSummary {
  _id: number;
  login: string;
  status: "active" | "deleted" | "suspended";
  /** of reviewflow on the account, for its page on GitHub; absent = not installed */
  installationId?: number;
  allowPersonalTokens: boolean;
  /** the admin enabled the paid features (live updates, read API) for the org */
  paidEnabled: boolean;
}

export interface OrgPersonalTokensPolicy {
  _id: number;
  allowPersonalTokens: boolean;
  paidEnabled: boolean;
  /** read from github when the query opens: display only, writes re-check it */
  viewerIsOwner: boolean;
}

export interface OrgMergeByPolicy {
  _id: number;
  /** for members who chose nothing; absent = reviewflow merges in its name */
  mergeBy?: MergeBy;
  /** read from github when the query opens: display only, writes re-check it */
  viewerIsOwner: boolean;
}

export interface OrgTeamSummary {
  id: number;
  name: string;
  slug: string;
}

/** a team of the org, as synced from GitHub */
export interface OrgTeamOption {
  _id: number;
  name: string;
  slug: string;
}

export type OrgSlackState =
  | "app-not-installed"
  | "linked"
  | "token-revoked"
  | "user-not-linked";

export interface OrgSlackStatus {
  state: OrgSlackState;
  teamName?: string;
  teamId?: string;
  userId?: string;
  usesDeprecatedCustomApp: boolean;
}

/**
 * Subscribed on the org membership, so a team sync shows up without a reload.
 * Dm settings live in their own document and have their own query.
 */
export interface OrgSettings {
  _id: string;
  orgId: number;
  login: string;
  slack: OrgSlackStatus;
  githubTeams: OrgTeamSummary[];
  defaultDmSettings: Record<MessageCategory, boolean>;
  /** the viewer's choice in this org; absent = not chosen */
  mergeBy?: MergeBy;
}

export interface UserDmSettingsSummary {
  _id: string;
  settings: Partial<Record<MessageCategory, boolean>>;
  silentTeamIds: number[];
  /** the webapp's notifications, set apart from slack */
  feedSettings: Partial<Record<MessageCategory, boolean>>;
  feedSilentTeamIds: number[];
}
