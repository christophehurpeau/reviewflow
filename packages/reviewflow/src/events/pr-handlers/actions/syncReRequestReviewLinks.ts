import type { ReviewflowPr, SlackSentMessage } from "@reviewflow/core";
import { getReviewersToAskAgain } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { createMrkdwnSectionBlock } from "../../../utils/slack/createSlackMessageWithSecondaryBlock.ts";
import {
  findSlackSentMessages,
  strikeSlackMessage,
} from "./utils/slackUtils.ts";

type ReRequestReviewMessage = NonNullable<
  ReviewflowPr["reRequestReviewMessages"]
>[number];

/**
 * Slack is not asked for ever: a refusal and a recipient it can no longer
 * reach are answered alike.
 */
const MAX_UPDATE_ATTEMPTS = 3;

const isRetryPending = ({ failedUpdates = 0 }: ReRequestReviewMessage) =>
  failedUpdates > 0 && failedUpdates < MAX_UPDATE_ATTEMPTS;

interface SyncContext {
  appContext: AppContext;
  repoContext: RepoContext;
}

/** whether slack took the update of every message */
const setLink = async (
  { appContext, repoContext }: SyncContext,
  { reviewId, isLinkShown }: ReRequestReviewMessage,
): Promise<boolean> => {
  const sentMessages = await findSlackSentMessages(appContext, repoContext, {
    type: "review-submitted",
    typeId: reviewId,
  });

  const results = await Promise.all(
    sentMessages.map(async (sentMessage: SlackSentMessage) => {
      const { reRequestReviewTexts: texts, isMarkedAsDone } = sentMessage;
      if (!texts) return true;
      const text = isLinkShown ? texts.withLink : texts.withoutLink;
      const message = {
        ...sentMessage.message,
        text,
        blocks: [createMrkdwnSectionBlock(text)],
      };
      const [updates] = await Promise.all([
        Promise.all(
          sentMessage.sentTo.map(({ user, ts, channel }) =>
            repoContext.slack.updateMessage(
              user,
              ts,
              channel,
              isMarkedAsDone ? strikeSlackMessage(message) : message,
            ),
          ),
        ),
        appContext.mongoStores.slackSentMessages.partialUpdateOne(sentMessage, {
          $set: { message },
        }),
      ]);
      return updates.every((update) => update !== null);
    }),
  );
  return results.every(Boolean);
};

interface SyncReRequestReviewLinksOptions extends SyncContext {
  /** the payload's: the stored pull request may not know yet it is closed */
  pullRequest: { closed_at?: string | null };
  reviewflowPr: ReviewflowPr;
}

/**
 * Run after each event of a pull request: the messages of the requests for
 * changes carry the link asking the review again while it is of use, whichever
 * event changed that. Nothing is read nor sent while it does not change.
 */
export const syncReRequestReviewLinks = async ({
  appContext,
  repoContext,
  pullRequest,
  reviewflowPr,
}: SyncReRequestReviewLinksOptions): Promise<void> => {
  const stored = reviewflowPr.reRequestReviewMessages;
  if (!stored?.length) return;

  const askableIds = new Set(
    getReviewersToAskAgain({
      ...reviewflowPr,
      isClosed: !!pullRequest.closed_at,
    }).map(({ id }) => id),
  );
  // a reviewer's later request for changes takes over their earlier ones
  const latestReviewIds = new Map(
    stored.map(({ reviewerId, reviewId }) => [reviewerId, reviewId]),
  );
  const isLatest = ({ reviewerId, reviewId }: ReRequestReviewMessage) =>
    latestReviewIds.get(reviewerId) === reviewId;
  const synced = await Promise.all(
    stored.map(async (entry) => {
      const isLinkShown = isLatest(entry) && askableIds.has(entry.reviewerId);
      const isChange = isLinkShown !== entry.isLinkShown;
      if (!isChange && !isRetryPending(entry)) return entry;

      const { reviewId, reviewerId } = entry;
      const updated = { reviewId, reviewerId, isLinkShown };
      if (await setLink({ appContext, repoContext }, updated)) return updated;
      const previousFailures = isChange ? 0 : entry.failedUpdates!;
      return { ...updated, failedUpdates: previousFailures + 1 };
    }),
  );
  if (synced.every((entry, index) => entry === stored[index])) return;

  const reRequestReviewMessages = synced.filter(
    (entry) => isLatest(entry) || isRetryPending(entry),
  );
  reviewflowPr.reRequestReviewMessages = reRequestReviewMessages;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { reRequestReviewMessages },
  });
};
