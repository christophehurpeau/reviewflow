import {
  approvalReleasesAutoMerge,
  createToPrDetail,
  prAccountOptionsOf,
  readPrAccountsOptions,
  resolveMergeBy,
} from "@reviewflow/core";
import type {
  AccountType,
  MongoStores,
  PrBucketAccount,
  Repository,
} from "@reviewflow/core";
import { conversationResolutionRequired } from "./api/conversationResolution.ts";

export interface ReadStoredPullRequestParams {
  userId: number;
  /** proven to be readable by the user, `repository` being one of its own */
  account: {
    id: number;
    login: string;
    type: AccountType;
    teams: PrBucketAccount["teams"];
  };
  repository: Repository;
  number: number;
}

/**
 * One pull request as reviewflow holds it, with what of the account's settings
 * applies to the reader merging it. `undefined`: reviewflow never handled it.
 */
export const readStoredPullRequest = async (
  mongoStores: MongoStores,
  { userId, account, repository, number }: ReadStoredPullRequestParams,
) => {
  const [pr, mergeBy, accountsOptions] = await Promise.all([
    mongoStores.prs.findOne({
      "account.id": account.id,
      "repo.id": repository._id,
      "pr.number": number,
    }),
    resolveMergeBy(mongoStores, { account, userId }),
    readPrAccountsOptions(mongoStores, [account.id]),
  ]);
  if (!pr) return undefined;

  const detail = createToPrDetail(
    { userId, accounts: [{ accountId: account.id, teams: account.teams }] },
    accountsOptions,
  )(pr);
  const accountOptions = prAccountOptionsOf(accountsOptions, account.id);
  const { automergeLabel, skipCiLabel } = accountOptions;
  return {
    ...detail,
    conversationResolutionRequired: conversationResolutionRequired(
      repository.settings,
      detail.baseRef,
    ),
    automergeLabel,
    skipCiLabel,
    approvalReleasesAutoMerge: approvalReleasesAutoMerge(
      accountOptions,
      userId,
    ),
    autoMergeCommitMessage: pr.autoMergeCommitMessage ?? null,
    mergeBy: mergeBy ?? null,
  };
};
