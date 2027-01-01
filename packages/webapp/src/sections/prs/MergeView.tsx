import type { PrHeading } from "@reviewflow/modules";
import { mergeStep } from "@reviewflow/ui";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";
import { createPullRequestDataSource } from "#/sections/pull-request/pullRequestDataSource.ts";
import { queryClient } from "#/sections/pull-request/pullRequestQueries.ts";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { PullRequestToMerge } from "./MergeScreen.tsx";
import { MergeScreen } from "./MergeScreen.tsx";

interface MergeViewProps {
  pr: PrHeading;
  onLeave: () => void;
}

/**
 * Reads and merges through the pull request page's data source: on GitHub, as
 * the signed-in user.
 */
export function MergeView({ pr, onLeave }: MergeViewProps): ReactNode {
  const { pullRequestsService } = useReviewflowServices();
  const { login } = useAuthenticatedUser();
  const dataSource = useMemo(
    () =>
      createPullRequestDataSource({
        client: queryClient,
        operations: pullRequestsService.operations,
        userLogin: login,
        useIsReady: useTransportClientIsReady,
      }),
    [pullRequestsService, login],
  );
  const ref = {
    ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
    number: pr.number,
  };
  const detail = dataSource.usePart(ref, "detail");
  const reviewflow = dataSource.useReviewflowPr(ref);
  // reviewflow's copy, shown by the page until GitHub answers, decides nothing
  const pullRequest = detail.cached
    ? null
    : (detail.value?.pullRequest ?? null);
  const [shownHeadSha, setShownHeadSha] = useState<string | null>(null);
  if (shownHeadSha === null && pullRequest !== null) {
    setShownHeadSha(pullRequest.headSha);
  }

  const target = ((): LinkedPullRequestTarget<PullRequestToMerge> => {
    // without reviewflow's answer, the commit message it expects is not known
    const error = detail.error ?? reviewflow.error;
    if (error !== null) return { status: "failed", error };
    if (
      pullRequest === null ||
      reviewflow.value === null ||
      shownHeadSha === null
    ) {
      return { status: "loading" };
    }
    return {
      status: "loaded",
      pr: {
        ...pullRequest,
        step: mergeStep({
          pullRequest,
          reviewflowPr: reviewflow.value.pr,
          shownHeadSha,
        }),
      },
    };
  })();

  return (
    <MergeScreen
      target={target}
      onConfirm={async (edit) => {
        try {
          await dataSource.edit(ref, edit);
        } catch (error) {
          // a refusal usually means the state moved: the screen follows
          await dataSource.reload(ref, ["detail"]);
          throw error;
        }
        onLeave();
        // for the page opened next, which may hold these parts already
        await dataSource.reload(ref);
      }}
      onReadAgain={() => dataSource.reload(ref, ["detail"])}
      onOpenPullRequest={onLeave}
    />
  );
}
