import {
  defaultOpenPullRequestsIn,
  externalPullRequestUrl,
} from "@reviewflow/modules";
import type {
  OpenPullRequestsIn,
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
  /**
   * On what changed since the viewer's last review: in the webapp whatever they
   * chose, the only place to show it.
   */
  openReviewChanges: (pr: PullRequestAddress, list?: PrList) => void;
  /** rejects when `startReview` does */
  startReviewAndOpen: (
    pr: PullRequestAddress,
    startReview: () => Promise<unknown>,
    list?: PrList,
  ) => Promise<void>;
}

const forget = ({ orgLogin, repoName, number }: PullRequestAddress): void => {
  forgetPullRequest({ ownerRepo: `${orgLogin}/${repoName}`, number });
};

interface CreatePullRequestOpenerOptions {
  push: (href: ReturnType<typeof pullRequestHref>) => void;
  place: OpenPullRequestsIn;
}

export const createPullRequestOpener = ({
  push,
  place,
}: CreatePullRequestOpenerOptions): PullRequestOpener => ({
  openPullRequest: (pr, list) => {
    if (place === "webapp") push(pullRequestHref(pr, { list }));
    else openInNewTab(externalPullRequestUrl(place, pr));
  },
  openReviewChanges: (pr, list) => {
    // a read kept from before the last push would show the head reviewed
    forget(pr);
    push(pullRequestHref(pr, { tab: "review", sinceLastReview: true, list }));
  },
  startReviewAndOpen: async (pr, startReview, list) => {
    // before awaiting: a browser only opens a tab during the press
    if (place !== "webapp") {
      openInNewTab(externalPullRequestUrl(place, pr, "review"));
    }
    await startReview();
    forget(pr);
    // a refusal is shown on the row, so the page opens only once started
    if (place === "webapp") push(pullRequestHref(pr, { tab: "review", list }));
  },
});

/** Opens the pull requests where the user chose to, in their preferences. */
export const usePullRequestOpener = (
  me: UserSummary | null | undefined,
): PullRequestOpener => {
  const router = useRouter();
  return createPullRequestOpener({
    push: (href) => {
      router.push(href);
    },
    place: me?.openPullRequestsIn ?? defaultOpenPullRequestsIn,
  });
};
