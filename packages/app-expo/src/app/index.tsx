import type { PullRequestRef } from "@reviewflow/sdk";
import {
  defaultBoardFilters,
  parseBoardFilters,
  toBoardFilterParams,
} from "@reviewflow/sdk";
import type { BoardList, PullRequestTab } from "@reviewflow/ui";
import { BoardDataSourceProvider, PullRequestBoard } from "@reviewflow/ui";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  PressableListItem,
  ScreenScrollView,
  SectionTitle,
  Text,
  View,
} from "alouette";
import { ClockCounterClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ClockCounterClockwise";
import { MagnifyingGlassRegularIcon } from "alouette-icons/phosphor-icons/MagnifyingGlass";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useOpenPullRequestModal } from "#/services/OpenPullRequestProvider.tsx";
import { ToolsNotice } from "#/services/ToolsNotice.tsx";
import { createBoardDataSource } from "#/services/boardDataSource.tsx";
import { toBoardListParams } from "#/services/boardListParams.ts";
import { prefetchPullRequest } from "#/services/prefetchPullRequest.ts";
import { forgetPullRequestParts } from "#/services/pullRequestDataSource.tsx";
import {
  readRecentPullRequests,
  rememberPullRequest,
} from "#/services/recentPullRequests.ts";
import { usePrefetchRequestedReviews } from "#/services/usePrefetchRequestedReviews.ts";

/** `setParams` merges into the url: a filter no longer set has to be unset. */
const noBoardFilterParams: Record<string, undefined> = Object.fromEntries(
  Object.keys(defaultBoardFilters).map((name) => [name, undefined]),
);

function ConnectReviewflow(): ReactNode {
  return (
    <Link asChild href="/settings">
      <Button text="Connect reviewflow" accent="brand" role="link" />
    </Link>
  );
}

interface RecentPullRequestsProps {
  recent: PullRequestRef[];
  onOpen: (ref: PullRequestRef) => void;
}

function RecentPullRequests({
  recent,
  onOpen,
}: RecentPullRequestsProps): ReactNode {
  if (recent.length === 0) return null;

  return (
    <View className="gap-xs">
      <SectionTitle icon={<ClockCounterClockwiseRegularIcon />}>
        Recently opened
      </SectionTitle>
      {recent.map((ref) => (
        <PressableListItem
          key={`${ref.ownerRepo}#${String(ref.number)}`}
          role="link"
          aria-label={`Open ${ref.ownerRepo}#${String(ref.number)}`}
          onPress={() => {
            onOpen(ref);
          }}
        >
          <Text className="font-mono text-sm">
            {`${ref.ownerRepo}#${String(ref.number)}`}
          </Text>
        </PressableListItem>
      ))}
    </View>
  );
}

export default function HomePage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{
    state?: string;
    account?: string;
    repo?: string;
    author?: string;
    draft?: string;
    checks?: string;
    search?: string;
    review?: string;
    label?: string;
  }>();
  const openPullRequestModal = useOpenPullRequestModal();
  const client = useQueryClient();
  const boardSource = useMemo(() => createBoardDataSource(client), [client]);
  const [recent, setRecent] = useState(readRecentPullRequests);
  usePrefetchRequestedReviews();

  const open = (
    ref: PullRequestRef,
    list?: BoardList,
    place: { tab?: PullRequestTab; scope?: "since" } = {},
  ): void => {
    // started before the screen mounts, which asks for the same queries
    prefetchPullRequest(client, ref).catch(() => undefined);
    setRecent(rememberPullRequest(ref));
    router.push({
      pathname: "/pull-request",
      params: {
        repo: ref.ownerRepo,
        number: String(ref.number),
        ...(list === undefined ? {} : toBoardListParams(list)),
        ...place,
      },
    });
  };

  const openReviewChanges = (ref: PullRequestRef, list: BoardList): void => {
    // a read kept from before the last push would show the head reviewed
    forgetPullRequestParts(client, ref);
    open(ref, list, { tab: "review", scope: "since" });
  };

  return (
    <ScreenScrollView>
      <View className="page-container gap-xl py-l">
        <ToolsNotice />
        <BoardDataSourceProvider value={boardSource}>
          <PullRequestBoard
            filtering={{
              value: parseBoardFilters(params),
              onChange: (filters) => {
                // not `replace`: it mounts the screen anew, which takes the
                // focus out of the search field at each change it commits
                router.setParams({
                  ...noBoardFilterParams,
                  ...toBoardFilterParams(filters),
                });
              },
            }}
            actions={
              <Button
                text="Open a pull request"
                icon={<MagnifyingGlassRegularIcon />}
                accent="info"
                size="sm"
                onPress={openPullRequestModal}
              />
            }
            renderConnect={() => <ConnectReviewflow />}
            onOpenPullRequest={open}
            onReviewChanges={openReviewChanges}
          />
        </BoardDataSourceProvider>

        <RecentPullRequests recent={recent} onOpen={open} />
      </View>
    </ScreenScrollView>
  );
}
