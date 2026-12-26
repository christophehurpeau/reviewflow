import { isPullRequestTab } from "@reviewflow/ui";
import type { PullRequestTab } from "@reviewflow/ui";
import { ErrorMessage, IconButton } from "alouette";
import { ArrowLeftRegularIcon } from "alouette-icons/phosphor-icons/ArrowLeft";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Screen } from "#/components/screen.tsx";
import { PullRequestView } from "#/sections/pull-request/PullRequestView.tsx";

export default function PullRequestPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{
    owner: string;
    repo: string;
    number: string;
    tab?: string;
    commit?: string;
  }>();
  const number = /^[1-9]\d{0,14}$/.test(params.number)
    ? Number(params.number)
    : null;
  const tab = isPullRequestTab(params.tab) ? params.tab : undefined;
  const commit = params.commit || null;

  const goBack = (): void => {
    if (router.canGoBack()) router.back();
    else router.replace("/prs");
  };

  // the url is the state; `setParams` is no history entry, so back leaves the
  // pull request rather than its last tab
  const setParams = (next: {
    tab: PullRequestTab | undefined;
    commit: string | null;
  }): void => {
    router.setParams({ tab: next.tab, commit: next.commit ?? undefined });
  };

  if (number === null) {
    return (
      <Screen title="Pull request" onBack={goBack}>
        <ErrorMessage>This address is not a pull request.</ErrorMessage>
      </Screen>
    );
  }

  const ownerRepo = `${params.owner}/${params.repo}`;
  return (
    <PullRequestView
      key={`${ownerRepo}#${String(number)}`}
      ownerRepo={ownerRepo}
      number={number}
      tab={tab}
      openCommit={commit}
      headerStart={
        <IconButton
          icon={<ArrowLeftRegularIcon />}
          size="sm"
          variant="soft"
          aria-label="Back"
          onPress={goBack}
        />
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
