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

interface SyncContext {
  appContext: AppContext;
  repoContext: RepoContext;
}

const setLink = async (
  { appContext, repoContext }: SyncContext,
  { reviewId, isLinkShown }: ReRequestReviewMessage,
): Promise<void> => {
  const sentMessages = await findSlackSentMessages(appContext, repoContext, {
    type: "review-submitted",
    typeId: reviewId,
  });

  await Promise.all(
    sentMessages.map(async (sentMessage: SlackSentMessage) => {
      const { reRequestReviewTexts: texts, isMarkedAsDone } = sentMessage;
      if (!texts) return;
      const text = isLinkShown ? texts.withLink : texts.withoutLink;
      const message = {
        ...sentMessage.message,
        text,
        blocks: [createMrkdwnSectionBlock(text)],
      };
      await Promise.all([
        ...sentMessage.sentTo.map(({ user, ts, channel }) =>
          repoContext.slack.updateMessage(
            user,
            ts,
            channel,
            isMarkedAsDone ? strikeSlackMessage(message) : message,
          ),
        ),
        appContext.mongoStores.slackSentMessages.partialUpdateOne(sentMessage, {
          $set: { message },
        }),
      ]);
    }),
  );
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
  const synced = stored.map((entry) => ({
    ...entry,
    isLinkShown: isLatest(entry) && askableIds.has(entry.reviewerId),
  }));
  const changed = synced.filter(
    (entry, index) => entry.isLinkShown !== stored[index]!.isLinkShown,
  );
  if (changed.length === 0) return;

  await Promise.all(
    changed.map((entry) => setLink({ appContext, repoContext }, entry)),
  );
  const reRequestReviewMessages = synced.filter(isLatest);
  reviewflowPr.reRequestReviewMessages = reRequestReviewMessages;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { reRequestReviewMessages },
  });
};
