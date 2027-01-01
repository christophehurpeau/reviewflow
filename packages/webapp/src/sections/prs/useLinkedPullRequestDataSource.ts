import type { PullRequestDataSource } from "@reviewflow/ui";
import { useMemo } from "react";
import { useTransportClientIsReady } from "react-liwi";
import { createPullRequestDataSource } from "#/sections/pull-request/pullRequestDataSource.ts";
import { queryClient } from "#/sections/pull-request/pullRequestQueries.ts";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

interface UseLinkedPullRequestDataSourceOptions {
  /** false: nothing is read any more, what was read stays */
  isReading?: boolean;
}

/**
 * The pull request page's data source, for the screens a slack link opens and
 * the dialogs of the lists: they read and act on GitHub as the signed-in user.
 */
export const useLinkedPullRequestDataSource = ({
  isReading = true,
}: UseLinkedPullRequestDataSourceOptions = {}): PullRequestDataSource &
  Required<Pick<PullRequestDataSource, "useReviewflowPr">> => {
  const { pullRequestsService } = useReviewflowServices();
  const { login } = useAuthenticatedUser();
  return useMemo(() => {
    const useIsReady = (): boolean => {
      const isReady = useTransportClientIsReady();
      return isReading && isReady;
    };
    return createPullRequestDataSource({
      client: queryClient,
      operations: pullRequestsService.operations,
      userLogin: login,
      useIsReady,
    });
  }, [isReading, pullRequestsService, login]);
};
