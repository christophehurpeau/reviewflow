import type { PullRequestDataSource } from "@reviewflow/ui";
import { useMemo } from "react";
import { useTransportClientIsReady } from "react-liwi";
import { createPullRequestDataSource } from "#/sections/pull-request/pullRequestDataSource.ts";
import { queryClient } from "#/sections/pull-request/pullRequestQueries.ts";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/**
 * The pull request page's data source, for the screens a slack link opens: they
 * read and act on GitHub as the signed-in user.
 */
export const useLinkedPullRequestDataSource = (): PullRequestDataSource &
  Required<Pick<PullRequestDataSource, "useReviewflowPr">> => {
  const { pullRequestsService } = useReviewflowServices();
  const { login } = useAuthenticatedUser();
  return useMemo(
    () =>
      createPullRequestDataSource({
        client: queryClient,
        operations: pullRequestsService.operations,
        userLogin: login,
        useIsReady: useTransportClientIsReady,
      }),
    [pullRequestsService, login],
  );
};
