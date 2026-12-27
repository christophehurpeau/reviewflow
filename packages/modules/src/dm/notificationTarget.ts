import type { MessageCategory } from "./MessageCategory.ts";

/** where a member is told: slack direct messages, or the webapp's notifications */
export type NotificationTarget = "feed" | "slack";

export const isNotificationTarget = (
  value: unknown,
): value is NotificationTarget => value === "feed" || value === "slack";

/** the categories the bot writes notifications for: the others only reach slack */
export const feedMessageCategories = [
  "pr-review",
] as const satisfies MessageCategory[];

export type FeedMessageCategory = (typeof feedMessageCategories)[number];
