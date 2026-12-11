import type { ServiceQuery } from "liwi-resources-client";
import type { MyPrsList, PrSummary } from "./Pr.ts";

export interface QueryMyPrsParams {
  /** `null` spans the user's own account and every org they belong to. */
  accountId: number | null;
  bucket: MyPrsList;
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

export interface EnableAutoMergeParams {
  prId: string;
}

export interface PrsService {
  queries: {
    queryMyPrs: ServiceQuery<PrSummary[], QueryMyPrsParams>;
  };
  operations: {
    startReview: (params: StartReviewParams) => Promise<StartReviewResult>;
    /**
     * Github's auto-merge, enabled with the user's own github authorization:
     * github merges in their name, with the commit message reviewflow expects.
     */
    enableAutoMerge: (params: EnableAutoMergeParams) => Promise<void>;
  };
}
