import {
  defaultOpenPullRequestsIn,
  externalPullRequestUrl,
} from "@reviewflow/modules";
import type {
  PrList,
  PullRequestAddress,
  UserSummary,
} from "@reviewflow/modules";
import { useRouter } from "expo-router";
import { pullRequestHref } from "./pullRequestHref.ts";
import { forgetPullRequest } from "./pullRequestQueries.ts";

const openInNewTab = (url: string): void => {
  globalThis.open(url, "_blank", "noopener");
};

export interface PullRequestOpener {
  /** `list` is where it was opened from, for the page to offer the next ones */
  openPullRequest: (pr: PullRequestAddress, list?: PrList) => void;
  /** rejects when `startReview` does */
  startReviewAndOpen: (
    pr: PullRequestAddress,
    startReview: () => Promise<unknown>,
    list?: PrList,
  ) => Promise<void>;
}

/** Opens the pull requests where the user chose to, in their preferences. */
export const usePullRequestOpener = (
  me: UserSummary | null | undefined,
): PullRequestOpener => {
  const router = useRouter();
  const place = me?.openPullRequestsIn ?? defaultOpenPullRequestsIn;

  return {
    openPullRequest: (pr, list) => {
      if (place === "webapp") router.push(pullRequestHref(pr, { list }));
      else openInNewTab(externalPullRequestUrl(place, pr));
    },
    startReviewAndOpen: async (pr, startReview, list) => {
      // before awaiting: a browser only opens a tab during the press
      if (place !== "webapp") {
        openInNewTab(externalPullRequestUrl(place, pr, "review"));
      }
      await startReview();
      forgetPullRequest({
        ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
        number: pr.number,
      });
      // a refusal is shown on the row, so the page opens only once started
      if (place === "webapp") {
        router.push(pullRequestHref(pr, { tab: "review", list }));
      }
    },
  };
};
