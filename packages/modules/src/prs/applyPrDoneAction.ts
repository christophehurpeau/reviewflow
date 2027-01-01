import type { PullRequestDoneAction } from "@reviewflow/sdk";
import type {
  NotificationSummary,
  NotificationsFilter,
} from "../notifications/NotificationsService.ts";
import type { MyPrsList, PrSummary } from "./Pr.ts";
import { isReviewRequestBucket } from "./selectPrRowAction.ts";

/** `apply` of the board's lists, see `DoneActionsList`. */
export const applyPrDoneAction = (
  pr: PrSummary,
  bucket: MyPrsList,
  action: PullRequestDoneAction,
): PrSummary | null => {
  switch (action.kind) {
    case "merge": {
      return null;
    }
    case "enableAutoMerge": {
      if (!pr.canEnableAutoMerge && !pr.isReadyToMerge) return pr;
      return { ...pr, canEnableAutoMerge: false, isReadyToMerge: false };
    }
    case "decline": {
      if (!pr.viewerCanDecline) return pr;
      return isReviewRequestBucket(bucket)
        ? null
        : { ...pr, viewerCanDecline: false };
    }
    case "requestReview": {
      const asked = new Set(action.logins.map((login) => login.toLowerCase()));
      const remaining = pr.changesRequestedBy.filter(
        ({ login }) => !asked.has(login.toLowerCase()),
      );
      if (bucket === "changes-requested" && remaining.length === 0) return null;
      if (remaining.length === pr.changesRequestedBy.length) return pr;
      // whoever remains could not be asked: nothing is left to offer
      return { ...pr, reviewersToAskAgain: [] };
    }
    default: {
      return action satisfies never;
    }
  }
};

/** `apply` of the notifications: only declining ends one, the others are not asked from there. */
export const applyNotificationDoneAction = (
  notification: NotificationSummary,
  filter: NotificationsFilter,
  action: PullRequestDoneAction,
): NotificationSummary | null => {
  if (action.kind !== "decline" || notification.status === "done") {
    return notification;
  }
  return filter === "todo"
    ? null
    : { ...notification, status: "done", doneReason: "request-removed" };
};
