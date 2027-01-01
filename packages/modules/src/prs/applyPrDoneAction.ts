import type {
  NotificationSummary,
  NotificationsFilter,
} from "../notifications/NotificationsService.ts";
import type { MyPrsList, PrSummary } from "./Pr.ts";
import type { PrDoneAction } from "./doneActions.ts";
import { isReviewRequestBucket } from "./selectPrRowAction.ts";

const editedRows = new WeakMap<object, WeakMap<PrDoneAction, object>>();

/** One object per row and action: a list takes another one for a change. */
const editOnce = <Row extends object>(
  row: Row,
  action: PrDoneAction,
  changes: Partial<Row>,
): Row => {
  let byAction = editedRows.get(row);
  if (byAction === undefined) {
    byAction = new WeakMap();
    editedRows.set(row, byAction);
  }
  let edited = byAction.get(action);
  if (edited === undefined) {
    edited = { ...row, ...changes };
    byAction.set(action, edited);
  }
  return edited as Row;
};

/** `apply` of the board's lists, see `DoneActionsList`. */
export const applyPrDoneAction = (
  pr: PrSummary,
  bucket: MyPrsList,
  action: PrDoneAction,
): PrSummary | null => {
  switch (action.kind) {
    case "merge": {
      return null;
    }
    case "enableAutoMerge": {
      if (!pr.canEnableAutoMerge && !pr.isReadyToMerge) return pr;
      return editOnce(pr, action, {
        canEnableAutoMerge: false,
        isReadyToMerge: false,
      });
    }
    case "decline": {
      if (!pr.viewerCanDecline) return pr;
      return isReviewRequestBucket(bucket)
        ? null
        : editOnce(pr, action, { viewerCanDecline: false });
    }
    case "requestReview": {
      const asked = new Set(action.logins.map((login) => login.toLowerCase()));
      const remaining = pr.changesRequestedBy.filter(
        ({ login }) => !asked.has(login.toLowerCase()),
      );
      if (remaining.length === pr.changesRequestedBy.length) return pr;
      // whoever remains could not be asked: nothing is left to offer
      return bucket === "changes-requested" && remaining.length === 0
        ? null
        : editOnce(pr, action, { reviewersToAskAgain: [] });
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
  action: PrDoneAction,
): NotificationSummary | null => {
  if (action.kind !== "decline" || notification.status === "done") {
    return notification;
  }
  return filter === "todo"
    ? null
    : editOnce(notification, action, {
        status: "done",
        doneReason: "request-removed",
      });
};
