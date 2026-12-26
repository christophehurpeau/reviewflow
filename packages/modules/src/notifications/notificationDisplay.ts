import type {
  NotificationDoneReason,
  NotificationSummary,
  NotificationType,
  NotificationsFilter,
} from "./NotificationsService.ts";

/** anything else than `all`, a stale link included, is what is left to do */
export const parseNotificationsFilter = (value: unknown): NotificationsFilter =>
  value === "all" ? "all" : "todo";

/** `undefined`, for an unknown value too, is every type */
export const parseNotificationType = (
  value: unknown,
): NotificationType | undefined =>
  value === "review" || value === "team-review" ? value : undefined;

const doneReasonTexts: Record<NotificationDoneReason, string> = {
  closed: "Closed",
  draft: "Back to draft",
  merged: "Merged",
  "request-removed": "No longer requested",
  reviewed: "Reviewed",
};

export const formatNotificationDoneReason = (
  reason: NotificationDoneReason,
): string => doneReasonTexts[reason];

export const formatNotificationText = ({
  isTeamRequest,
  requestedByLogin,
}: Pick<NotificationSummary, "isTeamRequest" | "requestedByLogin">): string => {
  const review = isTeamRequest ? "your team's review" : "your review";
  return requestedByLogin
    ? `${requestedByLogin} requested ${review}`
    : `${isTeamRequest ? "Your team's review" : "Your review"} is requested`;
};
