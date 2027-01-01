import { getRawPrsCollection, getReviewProgress } from "@reviewflow/core";
import type {
  AccountInfo,
  MongoStores,
  OrgMember,
  ReviewflowPr,
} from "@reviewflow/core";
import { applyReviewRequests } from "../notifications/applyReviewRequests.ts";

export interface BackfillReviewRequestNotificationsOptions {
  mongoStores: Pick<MongoStores, "connection" | "notifications">;
  dryRun: boolean;
}

export interface BackfillReviewRequestNotificationsReport {
  /** open pull requests waiting for a review */
  pullRequests: number;
  /** written notifications, always 0 in a dry run */
  notifications: number;
}

type PendingPr = Pick<
  ReviewflowPr,
  | "_id"
  | "account"
  | "created"
  | "creator"
  | "flowDates"
  | "pr"
  | "repo"
  | "reviews"
  | "title"
>;

const pendingReviewsCriteria = {
  isClosed: false,
  isDraft: false,
  $or: [
    { "reviews.reviewRequested.0": { $exists: true } },
    { "reviews.teamReviewRequested.0": { $exists: true } },
  ],
};

/**
 * Lists in the webapp the reviews requested before the bot wrote
 * notifications, without sending anything on slack. Running it again only
 * writes what changed.
 */
export const backfillReviewRequestNotifications = async ({
  mongoStores,
  dryRun,
}: BackfillReviewRequestNotificationsOptions): Promise<BackfillReviewRequestNotificationsReport> => {
  const prs = await getRawPrsCollection(mongoStores);
  const pendingPrs: PendingPr[] = await prs
    .find(pendingReviewsCriteria)
    .toArray();
  if (dryRun) return { pullRequests: pendingPrs.length, notifications: 0 };

  const client = await mongoStores.connection.getConnection();
  const orgMembers = client.db().collection<OrgMember>("orgMembers");
  const findTeamMembers = async (
    accountId: number,
    teamId: number,
  ): Promise<AccountInfo[]> => {
    const members = await orgMembers
      .find({ "org.id": accountId, "teams.id": teamId })
      .toArray();
    return members.map(({ user }) => user);
  };

  let notifications = 0;
  for (const pendingPr of pendingPrs) {
    const { _id, account, repo, pr, title, creator, reviews } = pendingPr;
    const openedAt =
      pendingPr.flowDates?.readyAt ??
      pendingPr.flowDates?.openedAt ??
      pendingPr.created;
    const teams = await Promise.all(
      (reviews.teamReviewRequested ?? []).map(async ({ id }) => ({
        id,
        members: await findTeamMembers(account.id, id),
        requestedAt: openedAt,
      })),
    );
    const changes = await applyReviewRequests({
      notifications: mongoStores.notifications,
      state: {
        account,
        repo,
        pr: { id: _id, number: pr.number, title },
        authorId: creator?.id,
        reviewers: (reviews.reviewRequested ?? []).map((reviewer) => ({
          ...reviewer,
          requestedAt: reviewer.requestedAt ?? openedAt,
        })),
        teams,
        getProgress: (reviewerId) => getReviewProgress(pendingPr, reviewerId),
      },
      event: { removalReason: "request-removed", now: new Date() },
    });
    notifications += changes.length;
  }

  return { pullRequests: pendingPrs.length, notifications };
};
