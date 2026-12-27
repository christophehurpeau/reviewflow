import type { PrList } from "@reviewflow/modules";
import { matchesPrFilters } from "@reviewflow/modules";
import type { PullRequestRef } from "@reviewflow/sdk";
import type { BoardListNavigation } from "@reviewflow/ui";
import { useListNavigation } from "@reviewflow/ui";
import { useResource } from "react-liwi";
import { buildPrAccounts } from "#/sections/prs/prAccounts.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/** The pull requests around `current` in the list it was opened from; null without a list. */
export const usePrListNavigation = (
  list: PrList | null,
  current: PullRequestRef,
): BoardListNavigation | null => {
  const { orgsService, prsService, usersService } = useReviewflowServices();
  const accountLogin = list?.accountLogin;
  const bucket = list?.bucket ?? "requested-reviews";

  // the list holds a login, the query needs an id
  const skipAccounts = accountLogin === undefined;
  const me = useResource(
    usersService.queries.queryMe,
    { subscribe: true, skip: skipAccounts },
    [skipAccounts],
  );
  const orgs = useResource(
    orgsService.queries.queryMyOrgs,
    { subscribe: true, skip: skipAccounts },
    [skipAccounts],
  );
  const accountsRead = me.fetched && orgs.fetched;
  // an unknown login is dropped, as on the list's screen
  const accountId =
    (accountsRead
      ? buildPrAccounts(me.data, orgs.data).find(
          ({ login }) => login === accountLogin,
        )?.id
      : undefined) ?? null;

  const skip = list === null || !(skipAccounts || accountsRead);
  const prs = useResource(
    prsService.queries.queryMyPrs,
    { params: { accountId, bucket }, subscribe: true, skip },
    [accountId, bucket, skip],
  );

  const live =
    list === null || skip || !prs.fetched
      ? []
      : prs.data
          .filter((pr) => matchesPrFilters(pr, list.filters))
          .map(({ orgLogin, repoName, number }) => ({
            ownerRepo: `${orgLogin}/${repoName}`,
            number,
          }));

  return useListNavigation(
    list === null ? null : JSON.stringify(list),
    live,
    current,
  );
};
