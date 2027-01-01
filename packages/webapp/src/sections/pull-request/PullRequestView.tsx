import type { PullRequestRef } from "@reviewflow/sdk";
import type { DraftStore, PullRequestTab } from "@reviewflow/ui";
import {
  PullRequestDataSourceProvider,
  PullRequestScreen,
  createExpiringDraftStore,
  revealTopOf,
} from "@reviewflow/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { View } from "alouette";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import type { PullRequestDataSourceParams } from "./pullRequestDataSource.ts";
import { createPullRequestDataSource } from "./pullRequestDataSource.ts";
import { queryClient } from "./pullRequestQueries.ts";

/** Undefined without localStorage: drafts then live as long as the screen. */
const createDraftStore = (userLogin: string): DraftStore | undefined => {
  try {
    const storage = globalThis.localStorage as Storage | undefined;
    return (
      storage &&
      createExpiringDraftStore({
        storage,
        retentionDays: 7,
        owner: userLogin,
      })
    );
  } catch {
    return undefined;
  }
};

/**
 * The shell scrolls, not the screen: the next pull request of a list would
 * open where the last one was scrolled to.
 */
const openAtTop = (screen: unknown): void => {
  if (typeof HTMLElement !== "undefined" && screen instanceof HTMLElement) {
    revealTopOf(screen, 0);
  }
};

interface PullRequestViewProps extends PullRequestRef {
  /** absent: the screen's first tab */
  tab: PullRequestTab | undefined;
  onTabChange: (tab: PullRequestTab) => void;
  openCommit: string | null;
  onOpenCommitChange: (oid: string | null) => void;
  openSinceLastReview?: boolean;
  mergeConfirmation?: { onClose: () => void };
  headerStart: ReactNode;
  headerEnd?: ReactNode;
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
  const [draftStore] = useState(() => createDraftStore(userLogin));

  return (
    <QueryClientProvider client={client}>
      <PullRequestDataSourceProvider value={dataSource}>
        {/* wide enough for a split diff beside its file list */}
        <View ref={openAtTop} className="mx-auto w-full max-w-[1800px]">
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
