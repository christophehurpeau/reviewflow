import type { PullRequestRef } from "@reviewflow/sdk";
import type { DraftStore, PullRequestTab } from "@reviewflow/ui";
import {
  PullRequestDataSourceProvider,
  PullRequestScreen,
  createExpiringDraftStore,
} from "@reviewflow/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "alouette";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import type { PullRequestDataSourceParams } from "./pullRequestDataSource.ts";
import { createPullRequestDataSource } from "./pullRequestDataSource.ts";

export const createQueryClient = (): QueryClient =>
  new QueryClient({
    // a failure is shown by the screen as it happens; a refetch nobody asked for
    // would spend the user's GitHub quota
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
    },
  });

/**
 * Outlives the screen, so going back to a pull request shows it at once.
 * Signing in or out loads the page again, so it never serves another user.
 */
const queryClient = createQueryClient();

/** Undefined without localStorage: drafts then live as long as the screen. */
const createDraftStore = (): DraftStore | undefined => {
  try {
    const storage = globalThis.localStorage as Storage | undefined;
    return storage && createExpiringDraftStore({ storage, retentionDays: 7 });
  } catch {
    return undefined;
  }
};

interface PullRequestViewProps extends PullRequestRef {
  /** absent: the screen's first tab */
  tab: PullRequestTab | undefined;
  onTabChange: (tab: PullRequestTab) => void;
  openCommit: string | null;
  onOpenCommitChange: (oid: string | null) => void;
  headerStart: ReactNode;
}

type PullRequestDetailScreenProps = Omit<
  PullRequestDataSourceParams,
  "client"
> &
  PullRequestViewProps & {
    client?: QueryClient;
  };

/** Everything but where its data comes from, which a story replaces. */
export function PullRequestDetailScreen({
  client = queryClient,
  operations,
  userLogin,
  useIsReady,
  ...props
}: PullRequestDetailScreenProps): ReactNode {
  const dataSource = useMemo(
    () =>
      createPullRequestDataSource({
        client,
        operations,
        userLogin,
        useIsReady,
      }),
    [client, operations, userLogin, useIsReady],
  );
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [draftStore] = useState(createDraftStore);

  return (
    <QueryClientProvider client={client}>
      <PullRequestDataSourceProvider value={dataSource}>
        {/* wide enough for a split diff beside its file list */}
        <View className="mx-auto w-full max-w-[1800px]">
          <PullRequestScreen {...props} draftStore={draftStore} />
        </View>
      </PullRequestDataSourceProvider>
    </QueryClientProvider>
  );
}

/** One pull request, read and edited on GitHub as the signed-in user. */
export function PullRequestView(props: PullRequestViewProps): ReactNode {
  const { pullRequestsService } = useReviewflowServices();
  const { login } = useAuthenticatedUser();

  return (
    <PullRequestDetailScreen
      {...props}
      operations={pullRequestsService.operations}
      userLogin={login}
      useIsReady={useTransportClientIsReady}
    />
  );
}
