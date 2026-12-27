import type { ServiceQuery } from "liwi-resources-client";
import type {
  AccountOptions,
  ApproveOnLabel,
  AutoApproveLabel,
  RepositoryRef,
} from "./AccountOptions.ts";

export type AccountOptionsAccountType = "Organization" | "User";

export interface AccountOptionsChangedBySummary {
  login: string;
  at: Date;
  via: "migration" | "repository" | "webapp";
}

export interface AccountOptionsRepositorySyncSummary {
  repository: RepositoryRef;
  /** the commit of `reviewflow.json` last written or applied */
  commitSha: string;
  /**
   * the last time the file and the stored options were known equal; absent
   * from a sync not written since this field exists
   */
  syncedAt?: Date;
  /** saves are refused until an owner's push applies or the repository is overwritten */
  divergence?: { reason: string; at: Date; commitSha?: string };
  /** the sync stopped: the file is no longer read nor written */
  disabled?: { reason: string; at: Date };
  /** the last commit of `reviewflow.json` GitHub refused, cleared once one is stored */
  writeFailure?: { reason: string; at: Date };
  /** the readme linking the docs, committed when the sync is enabled, could not be */
  readmeFailure?: { reason: string; at: Date };
  /** a write to the repository started and is not stored yet */
  pending: boolean;
}

export interface AccountOptionsSummary {
  /** the account id */
  _id: number;
  accountType: AccountOptionsAccountType;
  /** `defaultAccountOptions` while none are stored */
  options: AccountOptions;
  /** absent while no options are stored */
  changedBy?: AccountOptionsChangedBySummary;
  repositorySync?: AccountOptionsRepositorySyncSummary;
  /** read from github when the query opens: display only, writes re-check it */
  viewerCanEdit: boolean;
}

/** a GitHub account whose id is not known yet: the bot resolves the login on GitHub */
export interface AuthorInput {
  id?: number;
  login: string;
}

/**
 * Repositories and teams are picked from the account's, by id: the server
 * refuses one that is not the account's, and an archived repository. Authors
 * may come as a login only.
 */
export interface AccountOptionsInput extends Omit<
  AccountOptions,
  | "approveOnLabel"
  | "autoApproveLabel"
  | "autoReviewers"
  | "botUsers"
  | "restrictAutoMergeTo"
  | "trustedApprovalApps"
> {
  autoReviewers: AuthorInput[];
  restrictAutoMergeTo?: AuthorInput[];
  botUsers: AuthorInput[];
  trustedApprovalApps: AuthorInput[];
  approveOnLabel?: ApproveOnLabel[];
  autoApproveLabel?: Omit<AutoApproveLabel, "authors"> & {
    authors: AuthorInput[];
  };
}

export interface QueryAccountOptionsParams {
  accountId: number;
}

export interface SetAccountOptionsParams {
  accountId: number;
  options: AccountOptionsInput;
  /**
   * `changedBy.at` of the summary the options were edited from, as a timestamp,
   * `null` when none were stored: a write is refused with `CONFLICT` once
   * someone else changed them.
   */
  basedOn: number | null;
}

export interface SetAccountOptionsRepositorySyncParams {
  accountId: number;
  /** `null` stops the sync and leaves the file in the repository */
  repositoryId: number | null;
}

export interface OverwriteAccountOptionsRepositoryParams {
  accountId: number;
}

export interface PublicHolidaysRegion {
  code: string;
  name: string;
}

/** A choice of the `publicHolidays` option: `code`, or `code-region`. */
export interface PublicHolidaysCountry {
  code: string;
  name: string;
  /** those with holidays of their own */
  regions: PublicHolidaysRegion[];
}

/**
 * Any member of the account reads its options; only its owners write them: the
 * GitHub owners of an org, the user themselves for a personal account. A write
 * refused by the state of the sync repository fails with the `CONFLICT` code
 * and a message saying why.
 */
export interface AccountOptionsService {
  queries: {
    queryAccountOptions: ServiceQuery<
      AccountOptionsSummary | undefined,
      QueryAccountOptionsParams
    >;
    /** the same for everyone, never changing while the server runs */
    queryPublicHolidaysCountries: ServiceQuery<
      PublicHolidaysCountry[],
      Record<string, never>
    >;
  };
  operations: {
    setAccountOptions: (params: SetAccountOptionsParams) => Promise<void>;
    setAccountOptionsRepositorySync: (
      params: SetAccountOptionsRepositorySyncParams,
    ) => Promise<void>;
    /** the way out of a divergence: writes the stored options to the file */
    overwriteAccountOptionsRepository: (
      params: OverwriteAccountOptionsRepositoryParams,
    ) => Promise<void>;
  };
}
