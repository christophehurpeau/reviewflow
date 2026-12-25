import type { ServiceQuery } from "liwi-resources-client";
import type { RepositoryLabels } from "./RepositoryLabels.ts";

export interface RepositorySummary {
  _id: number;
  /** repository name without the owner, as used in the app routes */
  name: string;
  fullName: string;
  emoji: string;
  accountLogin: string;
  /** archived on github: kept, without its open pull requests */
  archived: boolean;
}

export interface QueryAccountRepositoriesParams {
  accountId: number;
}

export interface QueryRepositoryParams {
  accountId: number;
  name: string;
}

export interface SyncRepositoryParams {
  accountId: number;
  repositoryId: number;
}

export interface GetRepositoryLabelsParams {
  accountId: number;
  repositoryId: number;
}

export interface RepositoriesService {
  queries: {
    queryAccountRepositories: ServiceQuery<
      RepositorySummary[],
      QueryAccountRepositoriesParams
    >;
    queryRepository: ServiceQuery<
      RepositorySummary | undefined,
      QueryRepositoryParams
    >;
  };
  operations: {
    syncRepository: (params: SyncRepositoryParams) => Promise<void>;
    getRepositoryLabels: (
      params: GetRepositoryLabelsParams,
    ) => Promise<RepositoryLabels>;
  };
}
