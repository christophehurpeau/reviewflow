import type { ServiceQuery } from "liwi-resources-client";
import type { ViewerReviewRequest } from "../prs/Pr.ts";

export type NotificationStatus = "done" | "todo";

/** what ended it: `draft` and `closed` say the pull request asks nobody any more */
export type NotificationDoneReason =
  | "closed"
  | "draft"
  | "merged"
  | "request-removed"
  | "reviewed";

/** what the feed lists: what is left to do, or everything */
export type NotificationsFilter = "all" | "todo";

/** what was asked, as the user reads it: a review by name, or through a team */
export type NotificationType = "review" | "team-review";

export interface NotificationSummary extends ViewerReviewRequest {
  _id: string;
  status: NotificationStatus;
  orgLogin: string;
  repoName: string;
  number: number;
  title: string;
  /** `null` when reviewflow does not store the pull request: no review to start from here */
  prId: string | null;
  /** `null` when reviewflow did not see the request being made */
  requestedByLogin: string | null;
  /** asked through a team rather than by name */
  isTeamRequest: boolean;
  notifiedAt: Date;
  doneReason: NotificationDoneReason | null;
}

export interface QueryMyNotificationsParams {
  filter: NotificationsFilter;
  /** left out: every account of the user */
  accountId?: number;
  /** left out: every type */
  type?: NotificationType;
}

export interface NotificationsService {
  queries: {
    queryMyNotifications: ServiceQuery<
      NotificationSummary[],
      QueryMyNotificationsParams
    >;
  };
  operations: Record<string, never>;
}
