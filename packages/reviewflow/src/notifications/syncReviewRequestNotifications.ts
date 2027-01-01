import type {
  AccountInfo,
  ReviewersGroupedByState,
  ReviewflowPr,
  SlackMessage,
} from "@reviewflow/core";
import type { NotificationDoneReason } from "@reviewflow/modules";
import type { AppContext } from "../context/AppContext.ts";
import type { RepoContext } from "../context/repoContext.ts";
import { strikeSlackMessage } from "../events/pr-handlers/actions/utils/slackUtils.ts";
import type { PullRequestFromRestEndpoint } from "../events/pr-handlers/utils/PullRequestData.ts";
import {
  createDeclineReviewLink,
  createPrChangesInformationFromPullRequestRest,
  createPrLink,
  createReviewChangesLink,
  createStartReviewLink,
  escapeText,
} from "../slack/utils.ts";
import { ExcludesNullish } from "../utils/Excludes.ts";
import type {
  NotificationChange,
  ReceivedRequest,
  RequestedReviewer,
  RequestedTeam,
  ReviewRequestsState,
} from "./applyReviewRequests.ts";
import { applyReviewRequests } from "./applyReviewRequests.ts";

interface GithubUser {
  id: number | bigint;
  login: string;
  type?: string | null;
}

interface GithubTeam {
  id: number;
  name: string;
}

/**
 * What is read of a payload's pull request. An issue comment carries the pull
 * request as an issue, which lists nobody requested.
 */
export interface ReviewRequestsPullRequest {
  number: number;
  title: string;
  html_url: string;
  draft?: boolean;
  closed_at?: string | null;
  merged_at?: string | null;
  user?: GithubUser | null;
  requested_reviewers?: (GithubTeam | GithubUser | null)[] | null;
  requested_teams?: GithubTeam[] | null;
}

/** what is read of an event's payload, whatever the event is */
export interface ReviewRequestsPayload {
  action?: string;
  sender?: GithubUser;
  requested_reviewer?: GithubUser | null;
  requested_team?: GithubTeam | null;
  review?: { state: string; user?: GithubUser | null };
}

interface SyncReviewRequestNotificationsOptions {
  appContext: AppContext;
  repoContext: RepoContext;
  pullRequest: ReviewRequestsPullRequest;
  payload: ReviewRequestsPayload;
  /** `null` in a repository reviewflow ignores */
  reviewflowPr: ReviewflowPr | null;
}

interface RequestedReviewers {
  reviewers: readonly RequestedReviewer[];
  teams: readonly GithubTeam[];
}

const isGithubUser = (
  reviewer: GithubTeam | GithubUser | null,
): reviewer is GithubUser => !!reviewer && "login" in reviewer;

const toAccountInfo = ({ id, login, type }: GithubUser): AccountInfo => ({
  id: Number(id),
  login,
  type,
});

/**
 * The stored reviews are what the pull requests screen lists: both agree on
 * what is left to review. `undefined` when nothing tells who is requested.
 */
const readRequestedReviewers = ({
  pullRequest,
  reviewflowPr,
}: Pick<
  SyncReviewRequestNotificationsOptions,
  "pullRequest" | "reviewflowPr"
>): RequestedReviewers | undefined => {
  // absent on the oldest documents
  const reviews = reviewflowPr?.reviews as
    | Partial<ReviewersGroupedByState>
    | undefined;
  if (reviews) {
    return {
      reviewers: reviews.reviewRequested ?? [],
      teams: reviews.teamReviewRequested ?? [],
    };
  }
  if (!pullRequest.requested_reviewers) return undefined;
  return {
    reviewers: pullRequest.requested_reviewers
      .filter(isGithubUser)
      .map(toAccountInfo),
    teams: pullRequest.requested_teams ?? [],
  };
};

const getEndedBy = ({
  merged_at: mergedAt,
  closed_at: closedAt,
  draft,
}: ReviewRequestsPullRequest): ReviewRequestsState["endedBy"] => {
  if (mergedAt) return "merged";
  if (closedAt) return "closed";
  return draft ? "draft" : undefined;
};

const getReceivedRequest = ({
  action,
  sender,
  requested_reviewer: requestedReviewer,
  requested_team: requestedTeam,
}: ReviewRequestsPayload): ReceivedRequest | undefined => {
  if (!sender) return undefined;
  const requestedBy = { id: Number(sender.id), login: sender.login };

  if (action === "ready_for_review") {
    return { requestedBy, isFor: () => true };
  }
  if (action !== "review_requested") return undefined;
  return {
    requestedBy,
    isFor: ({ recipient, teamIds }) =>
      requestedTeam
        ? teamIds.includes(requestedTeam.id)
        : recipient.id === Number(requestedReviewer?.id),
  };
};

const getReviewReaction = (state: string): string => {
  switch (state) {
    case "changes_requested":
      return "x";
    case "approved":
      return "white_check_mark";
    default:
      return "speech_balloon";
  }
};

const getDoneReaction = (
  reason: NotificationDoneReason,
  { review }: ReviewRequestsPayload,
): string => {
  switch (reason) {
    case "reviewed":
      return getReviewReaction(review?.state ?? "commented");
    case "merged":
      return "rocket";
    case "closed":
      return "wastebasket";
    case "draft":
      return "ghost";
    case "request-removed":
    default:
      return "skull_and_crossbones";
  }
};

interface CreateRequestTextOptions extends SyncReviewRequestNotificationsOptions {
  teams: readonly (GithubTeam & RequestedTeam)[];
  reviewers: readonly RequestedReviewer[];
  change: NotificationChange;
}

/**
 * Approved, requested changes or was dismissed, whatever their login was then;
 * `endedAt` is kept through a new request. A comment alone does not count:
 * "Start the review" posts one before anything is read.
 */
const hasDecided = (reviewflowPr: ReviewflowPr, id: number): boolean => {
  // absent on the oldest documents
  const reviews = reviewflowPr.reviews as
    | Partial<ReviewersGroupedByState>
    | undefined;
  return (
    reviews?.reviewed?.some((review) => review.id === id && !!review.endedAt) ??
    false
  );
};

type RequestedFrom = Pick<CreateRequestTextOptions, "reviewers" | "teams">;

/** declining by name would leave a request of their team pending */
const canDecline = (
  recipientId: number,
  { reviewers, teams }: RequestedFrom,
): boolean =>
  reviewers.some(({ id }) => id === recipientId) &&
  !teams.some(({ members }) => members.some(({ id }) => id === recipientId));

interface WithDeclineLinkOptions extends RequestedFrom {
  recipientId: number;
  reviewflowPr: ReviewflowPr | null;
}

const withDeclineLink = (
  message: SlackMessage,
  { recipientId, reviewflowPr, ...requestedFrom }: WithDeclineLinkOptions,
): SlackMessage => {
  if (!reviewflowPr) return message;
  const link = ` · ${createDeclineReviewLink(reviewflowPr._id)}`;
  const [details = "", ...title] = message.text.split("\n");
  const detailsWithoutLink = details.replace(link, "");
  return {
    ...message,
    text: [
      canDecline(recipientId, requestedFrom)
        ? `${detailsWithoutLink}${link}`
        : detailsWithoutLink,
      ...title,
    ].join("\n"),
  };
};

const createRequestText = ({
  repoContext,
  pullRequest,
  payload,
  reviewflowPr,
  teams,
  reviewers,
  change: {
    current: { recipient, teamIds },
  },
}: CreateRequestTextOptions): string => {
  const sender = payload.sender!;
  const requestedTeams = teams.filter(({ id }) => teamIds.includes(id));
  const teamMemberIds = new Set(
    requestedTeams.flatMap(({ members }) => members.map(({ id }) => id)),
  );
  const membersRequestedByName = reviewers
    .filter(({ id }) => teamMemberIds.has(id) && id !== Number(sender.id))
    .map(({ login }) => login);

  const verb =
    payload.action === "ready_for_review"
      ? "marked as ready to review and requests"
      : "requests";
  const whose =
    requestedTeams.length > 0
      ? `your team ${requestedTeams.map(({ name }) => `_${escapeText(name)}_`).join(", ")}`
      : "your";
  const requestedByName =
    membersRequestedByName.length > 0
      ? ` (team members requested by name: ${membersRequestedByName.join(", ")})`
      : "";
  const details = [
    `:eyes: ${repoContext.slack.mention(sender)} ${verb} ${whose} review on ${createPrLink(pullRequest, repoContext)}${requestedByName}`,
    createPrChangesInformationFromPullRequestRest(
      pullRequest as PullRequestFromRestEndpoint,
    ),
    reviewflowPr &&
      (hasDecided(reviewflowPr, recipient.id)
        ? createReviewChangesLink(repoContext.repoFullName, pullRequest.number)
        : createStartReviewLink(reviewflowPr._id)),
  ].filter(ExcludesNullish);

  return `${details.join(" · ")}\n> ${escapeText(pullRequest.title)}`;
};

const strikeSentMessage = async (
  repoContext: RepoContext,
  { recipient, slack }: NotificationChange["current"],
): Promise<void> => {
  if (!slack) return;
  await repoContext.slack.updateMessage(
    recipient,
    slack.ts,
    slack.channel,
    strikeSlackMessage(slack.message),
  );
};

const syncSlackMessage = async (
  options: CreateRequestTextOptions,
): Promise<void> => {
  const { appContext, repoContext, payload, change } = options;
  const { previous, current, isNewRequest } = change;
  const { recipient, slack, teamIds } = current;
  const wasPending = previous?.status === "todo";

  if (current.status === "done") {
    if (!slack) return;
    await Promise.all([
      strikeSentMessage(repoContext, current),
      repoContext.slack.addReaction(
        recipient,
        slack.ts,
        slack.channel,
        getDoneReaction(current.doneReason!, payload),
      ),
    ]);
    return;
  }

  // starting a review asks its own author again: nothing to tell them
  const isRequestedByRecipient = recipient.id === Number(payload.sender?.id);
  if (isNewRequest && !isRequestedByRecipient) {
    const message = withDeclineLink(
      { text: createRequestText(options) },
      { ...options, recipientId: recipient.id },
    );
    const result = await repoContext.slack.postMessage(
      current.category,
      recipient,
      message,
      teamIds,
    );
    if (!result) return;
    if (wasPending) await strikeSentMessage(repoContext, current);
    await appContext.mongoStores.notifications.partialUpdateOne(current, {
      $set: { slack: { channel: result.channel, ts: result.ts, message } },
    });
    return;
  }

  if (!wasPending && slack) {
    const message = withDeclineLink(slack.message, {
      ...options,
      recipientId: recipient.id,
    });
    await repoContext.slack.updateMessage(
      recipient,
      slack.ts,
      slack.channel,
      message,
    );
    if (message.text !== slack.message.text) {
      await appContext.mongoStores.notifications.partialUpdateOne(current, {
        $set: { "slack.message": message },
      });
    }
  }
};

/**
 * A request of a team, made or removed, changes what its members asked by name
 * can decline: only the messages whose link is then wrong are edited.
 */
const syncDeclineLinks = async ({
  appContext: {
    mongoStores: { notifications },
  },
  repoContext,
  pullRequest,
  payload,
  reviewflowPr,
  ...requestedFrom
}: RequestedFrom & SyncReviewRequestNotificationsOptions): Promise<void> => {
  if (
    payload.action !== "review_requested" &&
    payload.action !== "review_request_removed"
  ) {
    return;
  }
  const pending = await notifications.findAll({
    type: "review-requested",
    "repo.id": repoContext.repoEmbed.id,
    "pr.number": pullRequest.number,
    status: "todo",
  });
  await Promise.all(
    pending.map(async (notification) => {
      const { recipient, slack } = notification;
      if (!slack) return;
      const message = withDeclineLink(slack.message, {
        ...requestedFrom,
        reviewflowPr,
        recipientId: recipient.id,
      });
      if (message.text === slack.message.text) return;
      await repoContext.slack.updateMessage(
        recipient,
        slack.ts,
        slack.channel,
        message,
      );
      await notifications.partialUpdateOne(notification, {
        $set: { "slack.message": message },
      });
    }),
  );
};

/**
 * Run after each event of a pull request, once its handler updated what is
 * stored: the notifications follow the state it left, and slack follows the
 * notifications. A request found pending without its event, such as in a
 * repository being imported, is listed in the webapp without a slack message.
 */
export const syncReviewRequestNotifications = async (
  options: SyncReviewRequestNotificationsOptions,
): Promise<void> => {
  const { appContext, repoContext, pullRequest, payload, reviewflowPr } =
    options;
  const requested = readRequestedReviewers(options);
  if (!requested) return;

  const endedBy = getEndedBy(pullRequest);
  const teams = await Promise.all(
    (endedBy ? [] : requested.teams).map(async ({ id, name }) => ({
      id,
      name,
      members: await repoContext.getMembersForTeams([id]),
    })),
  );
  const { reviewers } = requested;

  const changes = await applyReviewRequests({
    notifications: appContext.mongoStores.notifications,
    state: {
      account: repoContext.accountEmbed,
      repo: repoContext.repoEmbed,
      pr: {
        ...(reviewflowPr && { id: reviewflowPr._id }),
        number: pullRequest.number,
        title: pullRequest.title,
      },
      authorId: pullRequest.user ? Number(pullRequest.user.id) : undefined,
      endedBy,
      reviewers,
      teams,
    },
    event: {
      receivedRequest: getReceivedRequest(payload),
      removalReason:
        payload.action === "submitted" ? "reviewed" : "request-removed",
      now: new Date(),
    },
  });

  await Promise.all(
    changes.map(async (change) => {
      await syncSlackMessage({ ...options, teams, reviewers, change });
      if (change.previous?.status !== change.current.status) {
        repoContext.slack.updateHome(change.current.recipient);
      }
    }),
  );

  await syncDeclineLinks({ ...options, reviewers, teams });
};
