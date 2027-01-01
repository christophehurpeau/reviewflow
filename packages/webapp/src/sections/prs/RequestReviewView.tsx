import type { PrHeading } from "@reviewflow/modules";
import { requestReviewStep } from "@reviewflow/ui";
import type { ReactNode } from "react";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { PullRequestToRequestReview } from "./RequestReviewScreen.tsx";
import { RequestReviewScreen } from "./RequestReviewScreen.tsx";
import { useLinkedPullRequestDataSource } from "./useLinkedPullRequestDataSource.ts";

interface RequestReviewViewProps {
  pr: PrHeading;
  onLeave: () => void;
}

/**
 * Reads the reviews and asks for them again through the pull request page's data
 * source: on GitHub, as the signed-in user.
 */
export function RequestReviewView({
  pr,
  onLeave,
}: RequestReviewViewProps): ReactNode {
  const dataSource = useLinkedPullRequestDataSource();
  const ref = {
    ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
    number: pr.number,
  };
  const detail = dataSource.usePart(ref, "detail");

  const target = ((): LinkedPullRequestTarget<PullRequestToRequestReview> => {
    // reviewflow's copy, shown by the page until GitHub answers, decides nothing
    if (detail.cached || detail.value === null) {
      return detail.error === null
        ? { status: "loading" }
        : { status: "failed", error: detail.error };
    }
    // a later read failing keeps the screen, and what GitHub refused on it
    const { pullRequest, viewer } = detail.value;
    return {
      status: "loaded",
      pr: {
        ...pullRequest,
        step: requestReviewStep({ pullRequest, viewer }),
      },
    };
  })();

  return (
    <RequestReviewScreen
      target={target}
      onConfirm={async (edit) => {
        try {
          await dataSource.edit(ref, edit);
        } catch (error) {
          // a refusal may mean the state moved: the screen follows
          await dataSource.reload(ref, ["detail"]);
          throw error;
        }
        onLeave();
        // for the page opened next, which may hold these parts already
        await dataSource.reload(ref);
      }}
      onOpenPullRequest={onLeave}
    />
  );
}
