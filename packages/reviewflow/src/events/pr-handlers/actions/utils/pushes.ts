import type { ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../../context/AppContext.ts";

export type StoredPush = NonNullable<ReviewflowPr["lastPushes"]>[number];

interface RecordPushOptions {
  appContext: AppContext;
  reviewflowPr: ReviewflowPr;
  push: StoredPush;
}

/** the event of a push found before it tells who made it */
const isReplacedBy = (stored: StoredPush, push: StoredPush): boolean =>
  stored.userId === push.userId ||
  (stored.userId === null &&
    stored.previousSha !== undefined &&
    stored.previousSha === push.previousSha);

export const recordPush = async ({
  appContext,
  reviewflowPr,
  push,
}: RecordPushOptions): Promise<void> => {
  const lastPushes = [
    ...(reviewflowPr.lastPushes ?? []).filter(
      (stored) => !isReplacedBy(stored, push),
    ),
    push,
  ];
  reviewflowPr.lastPushes = lastPushes;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { lastPushes },
  });
};
