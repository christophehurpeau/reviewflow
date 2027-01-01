import type { PullRequestRef } from "@reviewflow/sdk";
import { toBoardFilterParams } from "@reviewflow/sdk";
import type { PullRequestTab } from "@reviewflow/ui";
import {
  BoardDataSourceProvider,
  PullRequestListNavigation,
  isPullRequestTab,
  useBoardListNavigation,
} from "@reviewflow/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ErrorMessage, IconButton, ScreenScrollView, View } from "alouette";
import { ArrowLeftRegularIcon } from "alouette-icons/phosphor-icons/ArrowLeft";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { PullRequestView } from "#/services/PullRequestView.tsx";
import { createBoardDataSource } from "#/services/boardDataSource.tsx";
import { parseBoardListParams } from "#/services/boardListParams.ts";
import { prefetchPullRequest } from "#/services/prefetchPullRequest.ts";

const first = (value: string[] | string | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The route: parses and validates the url, owns tab, open commit and the board list walked. */
function PullRequestRoute(): ReactNode {
  const router = useRouter();
  const client = useQueryClient();
  const params = useLocalSearchParams<{
    repo?: string;
    number?: string;
    tab?: string;
    commit?: string;
    /** `since`: the files changed since the viewer's last review */
    scope?: string;
    list?: string;
    listFilters?: string;
  }>();
  const ownerRepo = first(params.repo) ?? "";
  const number = Number(first(params.number) ?? "");
  const tabParam = first(params.tab);
  const tab: PullRequestTab | undefined = isPullRequestTab(tabParam)
    ? tabParam
    : undefined;
  const commit = first(params.commit) ?? null;
  const openSinceLastReview = first(params.scope) === "since";
  const list = parseBoardListParams({
    list: first(params.list),
    listFilters: first(params.listFilters),
  });
  const valid =
    /^[^/\s]+\/[^/\s]+$/.test(ownerRepo) &&
    Number.isInteger(number) &&
    number >= 1;
  const navigation = useBoardListNavigation(valid ? list : null, {
    ownerRepo,
    number,
  });

  const goBack = (): void => {
    if (router.canGoBack()) router.back();
    else {
      router.replace({
        pathname: "/",
        params: list === null ? {} : toBoardFilterParams(list.filters),
      });
    }
  };

  const back = (
    <IconButton
      icon={<ArrowLeftRegularIcon />}
      size="sm"
      aria-label="Back"
      onPress={goBack}
    />
  );

  // the url is the state: replace, so a tab switch is no history entry
  const setParams = (next: {
    tab?: PullRequestTab;
    commit?: string | null;
  }) => {
    router.setParams({
      tab: next.tab ?? tab,
      commit: next.commit === undefined ? (commit ?? "") : (next.commit ?? ""),
      // the link's, not to apply again over what the reader chose since
      scope: undefined,
    });
  };

  // a sibling of the list, not a history entry: back returns to the board
  const navigate = (ref: PullRequestRef): void => {
    prefetchPullRequest(client, ref).catch(() => undefined);
    router.setParams({
      repo: ref.ownerRepo,
      number: String(ref.number),
      tab: undefined,
      commit: undefined,
      scope: undefined,
    });
  };

  return (
    // the diff keeps its toolbar in view under the nearest vertical scroller;
    // keyed so the next pull request opens at the top
    <ScreenScrollView key={`${ownerRepo}#${String(number)}`}>
      {valid ? (
        <PullRequestView
          ownerRepo={ownerRepo}
          number={number}
          tab={tab}
          headerStart={back}
          headerEnd={
            navigation === null ? null : (
              <PullRequestListNavigation
                navigation={navigation}
                onNavigate={navigate}
              />
            )
          }
          openCommit={commit}
          openSinceLastReview={openSinceLastReview}
          onOpenCommitChange={(oid) => {
            setParams({ commit: oid });
          }}
          onTabChange={(next) => {
            setParams({ tab: next, commit: null });
          }}
        />
      ) : (
        <View className="mx-auto w-full max-w-[1200px] gap-m px-l pt-l">
          <View className="flex-row">{back}</View>
          <ErrorMessage>
            This address is not a pull request: it needs
            ?repo=owner/repo&number=n.
          </ErrorMessage>
        </View>
      )}
    </ScreenScrollView>
  );
}

export default function PullRequestPage(): ReactNode {
  const client = useQueryClient();
  const boardSource = useMemo(() => createBoardDataSource(client), [client]);
  return (
    <BoardDataSourceProvider value={boardSource}>
      <PullRequestRoute />
    </BoardDataSourceProvider>
  );
}
