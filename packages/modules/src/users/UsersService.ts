import type { ServiceQuery } from "liwi-resources-client";
import type { SessionUser } from "../auth/AuthenticatedUser.ts";

/**
 * Who merges a pull request whose automerge the user requested: reviewflow in
 * its own name, or only the user (an auto-merge enabled with their own token).
 */
export type MergeBy = "reviewflow" | "self";

export interface UserSummary {
  _id: number;
  login: string;
  installed: boolean;
  paidEnabled: boolean;
  /** in every org where the user chose nothing else; absent = not chosen */
  mergeBy?: MergeBy;
}

export interface SetMergeByParams {
  /** `null` = back to not chosen */
  mergeBy: MergeBy | null;
}

export interface UsersService {
  queries: {
    queryMe: ServiceQuery<UserSummary | undefined, Record<string, never>>;
  };
  operations: {
    getAuthenticatedUser: () => Promise<SessionUser>;
    forceSync: () => Promise<void>;
    /** the authenticated user's own setting only */
    setMergeBy: (params: SetMergeByParams) => Promise<void>;
  };
}
