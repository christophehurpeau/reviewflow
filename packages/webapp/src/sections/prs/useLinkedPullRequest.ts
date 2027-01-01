import {
  defaultOpenPullRequestsIn,
  externalPullRequestUrl,
} from "@reviewflow/modules";
import type {
  GetPrHeadingParams,
  PrHeading,
  PullRequestAddress,
} from "@reviewflow/modules";
import { useRouter } from "expo-router";
import { useResource } from "react-liwi";
import { pullRequestHref } from "#/sections/pull-request/pullRequestHref.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import { usePullRequestRead } from "./usePullRequestRead.ts";

const missingPrId: LinkedPullRequestTarget<never> = {
  status: "failed",
  error: new Error("This link carries no pull request"),
};

export interface LinkedPullRequest<PullRequest> {
  target: LinkedPullRequestTarget<PullRequest>;
  /** goes on to the pull request, in the place the user chose */
  leaveToPullRequest: (pr: PullRequestAddress, tab?: "review") => void;
}

/** `read` must be stable, see `usePullRequestRead`. */
export const useLinkedPullRequestWith = <PullRequest extends PrHeading>(
  prId: string | undefined,
  read: (params: GetPrHeadingParams) => Promise<PullRequest>,
): LinkedPullRequest<PullRequest> => {
  const router = useRouter();
  const { usersService } = useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, {}, []);
  // failing to read the choice must not prevent the action
  const isChoiceKnown = me.fetched || me.initialError;
  const readTarget = usePullRequestRead(prId, read);

  const target = ((): LinkedPullRequestTarget<PullRequest> => {
    if (!prId) return missingPrId;
    if (readTarget.status === "loaded" && !isChoiceKnown) {
      return { status: "loading" };
    }
    return readTarget;
  })();

  return {
    target,
    leaveToPullRequest: (pr, tab) => {
      const place = me.data?.openPullRequestsIn ?? defaultOpenPullRequestsIn;
      // replaced rather than pushed: going back lands before this page
      if (place === "webapp") router.replace(pullRequestHref(pr, { tab }));
      else {
        globalThis.location.replace(externalPullRequestUrl(place, pr, tab));
      }
    },
  };
};

/** The pull request a slack link names by its id. */
export const useLinkedPullRequest = (
  prId: string | undefined,
): LinkedPullRequest<PrHeading> => {
  const { prsService } = useReviewflowServices();
  return useLinkedPullRequestWith(prId, prsService.operations.getPrHeading);
};
