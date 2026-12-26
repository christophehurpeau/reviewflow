import type { ServiceQuery } from "liwi-resources-client";
import type { MessageCategory } from "../dm/MessageCategory.ts";
import type { NotificationTarget } from "../dm/notificationTarget.ts";
import type { MergeBy } from "../users/UsersService.ts";
import type {
  OrgMergeByPolicy,
  OrgPersonalTokensPolicy,
  OrgSettings,
  OrgSummary,
  OrgTeamOption,
  UserDmSettingsSummary,
} from "./Org.ts";

export interface QueryOrgSettingsParams {
  orgLogin: string;
}

export interface QueryMyDmSettingsParams {
  orgId: number;
}

export interface SetDmSettingParams {
  orgId: number;
  target: NotificationTarget;
  key: MessageCategory;
  value: boolean;
}

export interface SetTeamSilencedParams {
  orgId: number;
  target: NotificationTarget;
  teamId: number;
  silenced: boolean;
}

export interface ForceSyncOrgParams {
  orgId: number;
}

export interface QueryOrgPersonalTokensPolicyParams {
  orgId: number;
}

export interface SetAllowPersonalTokensParams {
  orgId: number;
  allow: boolean;
}

export interface QueryOrgMergeByPolicyParams {
  orgId: number;
}

export interface SetOrgMergeByParams {
  orgId: number;
  /** `null` = back to not chosen */
  mergeBy: MergeBy | null;
}

export interface QueryOrgTeamsParams {
  orgId: number;
}

export interface OrgsService {
  queries: {
    queryMyOrgs: ServiceQuery<OrgSummary[], Record<string, never>>;
    queryOrgSettings: ServiceQuery<
      OrgSettings | undefined,
      QueryOrgSettingsParams
    >;
    queryMyDmSettings: ServiceQuery<
      UserDmSettingsSummary | undefined,
      QueryMyDmSettingsParams
    >;
    queryOrgPersonalTokensPolicy: ServiceQuery<
      OrgPersonalTokensPolicy | undefined,
      QueryOrgPersonalTokensPolicyParams
    >;
    queryOrgMergeByPolicy: ServiceQuery<
      OrgMergeByPolicy | undefined,
      QueryOrgMergeByPolicyParams
    >;
    /** fetch only: the org teams are not relayed, a subscription fails */
    queryOrgTeams: ServiceQuery<OrgTeamOption[], QueryOrgTeamsParams>;
  };
  operations: {
    setDmSetting: (params: SetDmSettingParams) => Promise<void>;
    setTeamSilenced: (params: SetTeamSilencedParams) => Promise<void>;
    forceSync: (params: ForceSyncOrgParams) => Promise<void>;
    /** github owners of the org only */
    setAllowPersonalTokens: (
      params: SetAllowPersonalTokensParams,
    ) => Promise<void>;
    /** the authenticated member's own choice in the org */
    setMyOrgMergeBy: (params: SetOrgMergeByParams) => Promise<void>;
    /** github owners of the org only: the default of members who chose nothing */
    setOrgMergeBy: (params: SetOrgMergeByParams) => Promise<void>;
  };
}
