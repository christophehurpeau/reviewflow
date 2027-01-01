import { parsePrListParams, toPrsScreenParams } from "@reviewflow/modules";
import type { PullRequestRef } from "@reviewflow/sdk";
import { PullRequestListNavigation, isPullRequestTab } from "@reviewflow/ui";
import type { PullRequestTab } from "@reviewflow/ui";
import { ErrorMessage, IconButton } from "alouette";
import { ArrowLeftRegularIcon } from "alouette-icons/phosphor-icons/ArrowLeft";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Screen } from "#/components/screen.tsx";
import { PullRequestView } from "#/sections/pull-request/PullRequestView.tsx";
import { mergeConfirmationOf } from "#/sections/pull-request/mergeAsked.ts";
import { usePrListNavigation } from "#/sections/pull-request/usePrListNavigation.ts";

export default function PullRequestPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{
    owner: string;
    repo: string;
    number: string;
    tab?: string;
    commit?: string;
    /** `since`: the files changed since the viewer's last review */
    scope?: string;
    /** `1`: asked to merge, from slack */
    merge?: string;
    list?: string;
  }>();
  const number = /^[1-9]\d{0,14}$/.test(params.number)
    ? Number(params.number)
    : null;
  const tab = isPullRequestTab(params.tab) ? params.tab : undefined;
  const commit = params.commit || null;
  const openSinceLastReview = params.scope === "since";
  const ownerRepo = `${params.owner}/${params.repo}`;
  const list = parsePrListParams(params);
  const navigation = usePrListNavigation(number === null ? null : list, {
    ownerRepo,
    number: number ?? 0,
  });

  const goBack = (): void => {
    if (router.canGoBack()) router.back();
    else {
      router.replace({
        pathname: "/prs",
        params: list === null ? {} : toPrsScreenParams(list),
      });
    }
  };

  // the url is the state; `setParams` is no history entry, so back leaves the
  // pull request rather than its last tab
  const setParams = (next: {
    tab: PullRequestTab | undefined;
    commit: string | null;
  }): void => {
    router.setParams({
      tab: next.tab,
      commit: next.commit ?? undefined,
      // the link's, not to apply again over what the reader chose since
      scope: undefined,
    });
  };

  // a sibling of the list, not a history entry: back returns to the list. Not
  // `replace`, which mounts the page anew and forgets who left the list.
  const openSibling = (ref: PullRequestRef): void => {
    const [owner, repo] = ref.ownerRepo.split("/") as [string, string];
    router.setParams({
      owner,
      repo,
      number: String(ref.number),
      tab: undefined,
      commit: undefined,
      scope: undefined,
      merge: undefined,
    });
  };

  if (number === null) {
    return (
      <Screen title="Pull request" onBack={goBack}>
        <ErrorMessage>This address is not a pull request.</ErrorMessage>
      </Screen>
    );
  }

  return (
    <PullRequestView
      key={`${ownerRepo}#${String(number)}`}
      ownerRepo={ownerRepo}
      number={number}
      tab={tab}
      openCommit={commit}
      openSinceLastReview={openSinceLastReview}
      mergeConfirmation={mergeConfirmationOf(params.merge, (next) => {
        router.setParams(next);
      })}
      headerStart={
        <IconButton
          icon={<ArrowLeftRegularIcon />}
          size="sm"
          variant="soft"
          aria-label="Back"
          onPress={goBack}
        />
      }
      headerEnd={
        navigation === null ? null : (
          <PullRequestListNavigation
            navigation={navigation}
            onNavigate={openSibling}
          />
        )
      }
      onTabChange={(nextTab) => {
        setParams({ tab: nextTab, commit: null });
      }}
      onOpenCommitChange={(oid) => {
        setParams({ tab, commit: oid });
      }}
    />
  );
}
