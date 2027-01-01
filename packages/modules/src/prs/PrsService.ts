import type { ServiceQuery } from "liwi-resources-client";
import type { MyPrsList, PrSummary } from "./Pr.ts";
import type { ReviewDecline } from "./reviewDecline.ts";

export interface QueryMyPrsParams {
  /** `null` spans the user's own account and every org they belong to. */
  accountId: number | null;
  bucket: MyPrsList;
}

export interface GetPrHeadingParams {
  prId: string;
}

/** What names a pull request to a reader about to act on it. */
export interface PrHeading {
  orgLogin: string;
  repoName: string;
  number: number;
  title: string;
  isClosed: boolean;
}

export interface StartReviewParams {
  prId: string;
}

export interface StartReviewResult {
  /**
   * Where the reviewer goes next. Returned rather than passed in, so a caller
   * holding only a pull request id — the slack home link — cannot decide where
   * the redirect lands.
   */
  prUrl: string;
}

export interface GetReviewDeclineParams {
  prId: string;
}

export interface DeclineReviewParams {
  prId: string;
  /** `null` is accepted only once it was posted, to remove the request again */
  reason: string | null;
}

export interface EnableAutoMergeParams {
  prId: string;
  /** `PrSummary.headSha`: refused when commits were pushed since */
  headSha: string | null;
  /**
   * Adds the account's skip-ci label to the pull request first, then enables
   * the auto-merge with `[skip ci]` in the commit message.
   */
  withSkipCi: boolean;
}

export interface PrsService {
  queries: {
    queryMyPrs: ServiceQuery<PrSummary[], QueryMyPrsParams>;
  };
  operations: {
    getPrHeading: (params: GetPrHeadingParams) => Promise<PrHeading>;
    startReview: (params: StartReviewParams) => Promise<StartReviewResult>;
    getReviewDecline: (
      params: GetReviewDeclineParams,
    ) => Promise<ReviewDecline>;
    /**
     * Posts the reason as the user, then has the bot remove their review
     * request. Does nothing when there is no request to decline: the state
     * resolved says why.
     */
    declineReview: (params: DeclineReviewParams) => Promise<ReviewDecline>;
    /**
     * Github's auto-merge, enabled with the user's own github authorization:
     * github merges in their name, with the commit message reviewflow expects.
     */
    enableAutoMerge: (params: EnableAutoMergeParams) => Promise<void>;
  };
}
