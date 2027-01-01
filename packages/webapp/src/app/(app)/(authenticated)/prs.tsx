import type {
  MyPrsList,
  PrFilters,
  PrList,
  PrStateFilter,
} from "@reviewflow/modules";
import {
  parsePrFilters,
  parsePrStateFilter,
  prFiltersForAccount,
  toPrFilterParams,
} from "@reviewflow/modules";
import { useRecordDoneAction } from "@reviewflow/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { PrsScreen } from "#/sections/prs/PrsScreen.tsx";
import { buildPrAccounts } from "#/sections/prs/prAccounts.ts";
import { usePrsWithDoneActions } from "#/sections/prs/useDoneActions.ts";
import { useRowDialog } from "#/sections/prs/useRowDialog.tsx";
import { usePullRequestOpener } from "#/sections/pull-request/usePullRequestOpener.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import { useMyPrsByBucket } from "#/services/useMyPrsByBucket.ts";

/** `setParams` merges into the url: a filter no longer set has to be unset. */
const noPrFilterParams = {
  repo: undefined,
  author: undefined,
  draft: undefined,
  checks: undefined,
  search: undefined,
  review: undefined,
  label: undefined,
} satisfies Record<keyof PrFilters, undefined>;

export default function PrsPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{
    account?: string;
    state?: string;
    repo?: string;
    author?: string;
    draft?: string;
    checks?: string;
    search?: string;
    review?: string;
    label?: string;
  }>();
  const accountLogin = params.account;
  const state = parsePrStateFilter(params.state);
  const filters = parsePrFilters(params);
  const { orgsService, prsService, usersService } = useReviewflowServices();

  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);
  const { openPullRequest, openReviewChanges, startReviewAndOpen } =
    usePullRequestOpener(me.data);
  const orgs = useResource(
    orgsService.queries.queryMyOrgs,
    { subscribe: true },
    [],
  );

  // the filter is a login, the query needs an id: an unknown login is dropped
  // rather than kept pending, so a stale link still shows something.
  const selectedAccount =
    me.fetched && orgs.fetched
      ? buildPrAccounts(me.data, orgs.data).find(
          (account) => account.login === accountLogin,
        )
      : undefined;
  const pending = accountLogin !== undefined && !(me.fetched && orgs.fetched);

  const accountId = selectedAccount?.id ?? null;
  const listsScope = `prs of ${String(accountId)}`;
  const prsByBucket = usePrsWithDoneActions(
    useMyPrsByBucket({
      accountId,
      skip: pending || state === "closed",
    }),
    listsScope,
  );
  const recordDoneAction = useRecordDoneAction(listsScope);
  const closedPrs = useResource(
    prsService.queries.queryMyPrs,
    {
      params: { accountId, bucket: "closed" },
      subscribe: true,
      skip: pending || state === "open",
    },
    [accountId, pending, state],
  );

  const showPrs = (next: {
    login: string | undefined;
    state: PrStateFilter;
    filters: PrFilters;
  }): void => {
    router.replace({
      pathname: "/prs",
      params: {
        ...(next.login ? { account: next.login } : {}),
        ...toPrFilterParams(next.state, next.filters),
      },
    });
  };

  const listOf = (bucket: MyPrsList): PrList => ({
    bucket,
    accountLogin: selectedAccount?.login,
    filters,
  });

  const { dialog, openDialog } = useRowDialog(recordDoneAction);

  return (
    <>
      <PrsScreen
        me={me}
        orgs={orgs}
        selectedAccountLogin={selectedAccount?.login}
        prsByBucket={prsByBucket}
        closedPrs={closedPrs}
        pending={pending}
        state={state}
        filters={filters}
        onSelectAccountLogin={(login) => {
          showPrs({
            login,
            state,
            filters: prFiltersForAccount(filters, login),
          });
        }}
        onStateChange={(nextState) => {
          showPrs({
            login: selectedAccount?.login,
            state: nextState,
            filters,
          });
        }}
        onFiltersChange={(nextFilters) => {
          // Not `replace`, which mounts the screen anew: the search field would
          // lose its focus at each change it commits. The filters only narrow
          // the rows already read, so no query depends on them.
          router.setParams({
            ...noPrFilterParams,
            ...toPrFilterParams(state, nextFilters),
          });
        }}
        onSelectPr={(pr, bucket) => {
          openPullRequest(pr, listOf(bucket));
        }}
        onStartReview={(pr, bucket) =>
          startReviewAndOpen(
            pr,
            () => prsService.operations.startReview({ prId: pr._id }),
            listOf(bucket),
          )
        }
        onEnableAutoMerge={async (pr, { withSkipCi }) => {
          await prsService.operations.enableAutoMerge({
            prId: pr._id,
            headSha: pr.headSha,
            withSkipCi,
          });
          recordDoneAction(pr._id, { kind: "enableAutoMerge" });
        }}
        onReviewChanges={(pr, bucket) => {
          openReviewChanges(pr, listOf(bucket));
        }}
        onOpenDialog={(action, pr, bucket) => {
          openDialog(action, pr, () => {
            openPullRequest(pr, listOf(bucket));
          });
        }}
      />
      {dialog}
    </>
  );
}
