import type { ServiceQuery } from "liwi-resources-client";
import type { SessionUser } from "../auth/AuthenticatedUser.ts";
import type { OpenPullRequestsIn } from "./openPullRequestsIn.ts";

/**
 * Who merges a pull request whose automerge the user requested: reviewflow in
 * its own name, or only the user (an auto-merge enabled with their own token).
 */
export type MergeBy = "reviewflow" | "self";

export interface UserSummary {
  _id: number;
  login: string;
  installed: boolean;
  /** of reviewflow on the account, for its page on GitHub; absent = not installed */
  installationId?: number;
  paidEnabled: boolean;
  /** in every org where the user chose nothing else; absent = not chosen */
  mergeBy?: MergeBy;
  /** absent = not chosen, see `defaultOpenPullRequestsIn` */
  openPullRequestsIn?: OpenPullRequestsIn;
}

export interface SetMergeByParams {
  /** `null` = back to not chosen */
  mergeBy: MergeBy | null;
}

export interface SetOpenPullRequestsInParams {
  openPullRequestsIn: OpenPullRequestsIn;
}

export interface UsersService {
  queries: {
    queryMe: ServiceQuery<UserSummary | null, Record<string, never>>;
  };
  operations: {
    getAuthenticatedUser: () => Promise<SessionUser>;
    forceSync: () => Promise<void>;
    /** the authenticated user's own setting only */
    setMergeBy: (params: SetMergeByParams) => Promise<void>;
    /** the authenticated user's own setting only */
    setOpenPullRequestsIn: (
      params: SetOpenPullRequestsInParams,
    ) => Promise<void>;
  };
}
