import type { MessageCategory, NotificationsFilter } from "@reviewflow/modules";
import type { Criteria } from "liwi-store";
import type { Notification } from "../mongo.ts";

/** what a user chose to see of an account */
export interface AccountFeed {
  accountId: number;
  hiddenCategories: MessageCategory[];
  silentTeamIds: number[];
}

export const buildNotificationsCriteria = (
  userId: number,
  filter: NotificationsFilter,
  feeds: readonly AccountFeed[],
): Criteria<Notification> => {
  if (feeds.length === 0) return { _id: { $in: [] } };

  return {
    "recipient.id": userId,
    ...(filter === "todo" && { status: "todo" }),
    $or: feeds.map(({ accountId, hiddenCategories, silentTeamIds }) => ({
      "account.id": accountId,
      category: { $nin: hiddenCategories },
      // asked by name, or through a team left audible
      $or: [
        { teamIds: { $size: 0 } },
        { teamIds: { $elemMatch: { $nin: silentTeamIds } } },
      ],
    })),
  };
};
