import type {
  AccountEmbed,
  AccountInfo,
  MongoStores,
  Notification,
} from "@reviewflow/core";
import type {
  NotificationDoneReason,
  ReviewProgress,
} from "@reviewflow/modules";

export interface RequestedReviewer extends AccountInfo {
  /** absent when reviewflow did not see the request being made */
  requestedAt?: Date;
}

export interface RequestedTeam {
  id: number;
  members: readonly AccountInfo[];
  requestedAt?: Date;
}

/** a request the event being handled is about, as opposed to one found pending */
export interface ReceivedRequest {
  requestedBy: Pick<AccountInfo, "id" | "login">;
  isFor: (request: Pick<Notification, "recipient" | "teamIds">) => boolean;
}

export interface ReviewRequestsState {
  account: AccountEmbed;
  repo: Notification["repo"];
  pr: Notification["pr"];
  authorId: number | undefined;
  /** why nobody is asked, whoever is still listed as requested */
  endedBy?: Extract<NotificationDoneReason, "closed" | "draft" | "merged">;
  reviewers: readonly RequestedReviewer[];
  teams: readonly RequestedTeam[];
  getProgress: (reviewerId: number) => ReviewProgress;
}

/** declining by name would leave a request of their team pending */
export const canDecline = (
  recipientId: number,
  { reviewers, teams }: Pick<ReviewRequestsState, "reviewers" | "teams">,
): boolean =>
  reviewers.some(({ id }) => id === recipientId) &&
  !teams.some(({ members }) => members.some(({ id }) => id === recipientId));

export interface ReviewRequestsEvent {
  receivedRequest?: ReceivedRequest;
  /** why a request that is no longer listed ended */
  removalReason: Extract<
    NotificationDoneReason,
    "request-removed" | "reviewed"
  >;
  now: Date;
}

export interface NotificationChange {
  previous: Notification | undefined;
  current: Notification;
  /** what makes it worth a new slack message */
  isNewRequest: boolean;
}

interface PendingRequest {
  recipient: AccountInfo;
  teamIds: number[];
  requestedAt?: Date;
}

const toRecipient = ({ id, login, type }: AccountInfo): AccountInfo => ({
  id,
  login,
  type,
});

const listPendingRequests = ({
  authorId,
  endedBy,
  reviewers,
  teams,
}: ReviewRequestsState): PendingRequest[] => {
  if (endedBy) return [];

  const requestsByUserId = new Map<number, PendingRequest>();
  for (const reviewer of reviewers) {
    requestsByUserId.set(reviewer.id, {
      recipient: toRecipient(reviewer),
      teamIds: [],
      requestedAt: reviewer.requestedAt,
    });
  }
  const requestedByNameIds = new Set(requestsByUserId.keys());

  for (const { id: teamId, members, requestedAt } of teams) {
    for (const member of members) {
      if (requestedByNameIds.has(member.id)) continue;
      const request = requestsByUserId.get(member.id);
      if (request) request.teamIds.push(teamId);
      else {
        requestsByUserId.set(member.id, {
          recipient: toRecipient(member),
          teamIds: [teamId],
          requestedAt,
        });
      }
    }
  }

  return [...requestsByUserId.values()].filter(
    ({ recipient }) => recipient.id !== authorId && recipient.type !== "Bot",
  );
};

const createNotificationId = (
  { repo, pr }: ReviewRequestsState,
  recipientId: number,
): string => `review-requested_${repo.id}_${pr.number}_${recipientId}`;

const hasSameContent = (
  previous: Notification,
  {
    pr,
    recipient,
    teamIds,
    reviewProgress,
    canDecline: canRecipientDecline,
  }: Pick<
    Notification,
    "canDecline" | "pr" | "recipient" | "reviewProgress" | "teamIds"
  >,
): boolean =>
  previous.pr.title === pr.title &&
  previous.pr.id === pr.id &&
  previous.recipient.login === recipient.login &&
  previous.teamIds.length === teamIds.length &&
  previous.teamIds.every((teamId) => teamIds.includes(teamId)) &&
  previous.reviewProgress === reviewProgress &&
  previous.canDecline === canRecipientDecline;

interface ApplyReviewRequestsOptions {
  notifications: Pick<
    MongoStores["notifications"],
    "findAll" | "insertOne" | "partialUpdateOne"
  >;
  state: ReviewRequestsState;
  event: ReviewRequestsEvent;
}

/**
 * Brings the notifications of a pull request in line with who is asked to
 * review it, whatever happened in between: a missed event is caught up by the
 * next one. Resolves what changed. To call under the lock of the pull request.
 */
export const applyReviewRequests = async ({
  notifications,
  state,
  event: { receivedRequest, removalReason, now },
}: ApplyReviewRequestsOptions): Promise<NotificationChange[]> => {
  const { account, repo, pr } = state;
  const pendingRequests = listPendingRequests(state);
  const stored = await notifications.findAll({
    type: "review-requested",
    "repo.id": repo.id,
    "pr.number": pr.number,
  });
  const storedById = new Map(stored.map((item) => [item._id, item]));

  const applyRequest = async ({
    recipient,
    teamIds,
    requestedAt,
  }: PendingRequest): Promise<NotificationChange | undefined> => {
    const id = createNotificationId(state, recipient.id);
    const previous = storedById.get(id);
    const received = receivedRequest?.isFor({ recipient, teamIds })
      ? receivedRequest
      : undefined;
    const isNowByName =
      !!previous && previous.teamIds.length > 0 && teamIds.length === 0;
    const isPending = previous?.status === "todo";
    const isNewRequest =
      !!received && (!isPending || !previous.slack || isNowByName);
    const content = {
      pr,
      recipient,
      teamIds,
      reviewProgress: state.getProgress(recipient.id),
      canDecline: canDecline(recipient.id, state),
    };
    const requestedBy = received?.requestedBy;
    const notifiedAt = received ? now : (requestedAt ?? now);

    if (!previous) {
      const current = await notifications.insertOne({
        _id: id,
        type: "review-requested",
        category: "pr-review",
        account,
        repo,
        ...content,
        ...(requestedBy && { requestedBy }),
        status: "todo",
        notifiedAt,
      });
      return { previous, current, isNewRequest };
    }

    if (isPending && !(received && isNowByName)) {
      // a request can be found pending before its own event is handled, such as
      // one made when opening the pull request: only that event says who asks
      const isRequesterMissing = !!requestedBy && !previous.requestedBy;
      if (hasSameContent(previous, content) && !isRequesterMissing) {
        return isNewRequest
          ? { previous, current: previous, isNewRequest }
          : undefined;
      }
      const current = await notifications.partialUpdateOne(previous, {
        $set: { ...content, ...(isRequesterMissing && { requestedBy }) },
      });
      return { previous, current, isNewRequest };
    }

    const current = await notifications.partialUpdateOne(previous, {
      $set: {
        ...content,
        ...(requestedBy && { requestedBy }),
        status: "todo",
        notifiedAt,
      },
      $unset: { doneAt: true, doneReason: true },
    });
    return { previous, current, isNewRequest };
  };

  const pendingIds = new Set(
    pendingRequests.map(({ recipient }) =>
      createNotificationId(state, recipient.id),
    ),
  );
  const endRequest = async (
    previous: Notification,
  ): Promise<NotificationChange> => ({
    previous,
    current: await notifications.partialUpdateOne(previous, {
      $set: {
        pr,
        status: "done",
        doneAt: now,
        doneReason: state.endedBy ?? removalReason,
      },
    }),
    isNewRequest: false,
  });

  const changes = await Promise.all([
    ...pendingRequests.map(applyRequest),
    ...stored
      .filter(({ _id, status }) => status === "todo" && !pendingIds.has(_id))
      .map(endRequest),
  ]);
  return changes.filter((change) => change !== undefined);
};
