import type { PrHeading } from "./PrsService.ts";

export const declineReasonMaxLength = 1000;

export type ReviewDeclineState =
  | "closed"
  | "declined"
  | "not-requested"
  /** the reason is a comment on the pull request, the request is still there */
  | "reason-posted"
  | "requested-by-name"
  | "requested-by-team"
  | "reviewed";

/** Where the signed-in user stands with declining the review asked from them. */
export interface ReviewDecline extends PrHeading {
  state: ReviewDeclineState;
}
