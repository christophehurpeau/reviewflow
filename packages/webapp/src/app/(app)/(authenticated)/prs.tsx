import type {
  MyPrsList,
  PrFilters,
  PrList,
  PrStateFilter,
  PrSummary,
} from "@reviewflow/modules";
import {
  parsePrFilters,
  parsePrStateFilter,
  prFiltersForAccount,
  toPrFilterParams,
} from "@reviewflow/modules";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { useResource } from "react-liwi";
import { MergeDialog } from "#/sections/prs/MergeDialog.tsx";
import { PrsScreen } from "#/sections/prs/PrsScreen.tsx";
import { buildPrAccounts } from "#/sections/prs/prAccounts.ts";
import { forgetPullRequest } from "#/sections/pull-request/pullRequestQueries.ts";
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

interface MergeToConfirm {
  /** kept while the dialog is open, whatever becomes of its row */
  pr: PrSummary;
  bucket: MyPrsList;
  /** kept on close, for the dialog to fade out */
  visible: boolean;
  openedCount: number;
}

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
  const { openPullRequest, startReviewAndOpen } = usePullRequestOpener(me.data);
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
  const prsByBucket = useMyPrsByBucket({
    accountId,
    skip: pending || state === "closed",
  });
  const closedPrs = useResource(
    prsService.queries.queryMyPrs,
    {
      params: { accountId, bucket: "closed" },
      subscribe: true,
      skip: pending || state === "open",
    },
    [accountId, pending, state],
  );

  const [mergeToConfirm, setMergeToConfirm] = useState<MergeToConfirm | null>(
    null,
  );
  const closeMergeDialog = (): void => {
    setMergeToConfirm((current) => current && { ...current, visible: false });
  };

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
        }}
        onMerge={(pr, bucket) => {
          // read anew at each opening: the last one may be why it changed
          forgetPullRequest({
            ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
            number: pr.number,
          });
          setMergeToConfirm((current) => ({
            pr,
            bucket,
            visible: true,
            openedCount: (current?.openedCount ?? 0) + 1,
          }));
        }}
      />
      {mergeToConfirm === null ? null : (
        <MergeDialog
          key={mergeToConfirm.openedCount}
          pr={mergeToConfirm.pr}
          visible={mergeToConfirm.visible}
          onClose={closeMergeDialog}
          onOpenPullRequest={() => {
            closeMergeDialog();
            openPullRequest(mergeToConfirm.pr, listOf(mergeToConfirm.bucket));
          }}
        />
      )}
    </>
  );
}
