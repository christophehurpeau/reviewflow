import {
  applyNotificationDoneAction,
  applyPrDoneAction,
  prBucketsInOrder,
} from "@reviewflow/modules";
import type {
  NotificationSummary,
  NotificationsFilter,
  PrBucket,
  PrSummary,
} from "@reviewflow/modules";
import type { DoneActionsList } from "@reviewflow/sdk";
import { useApplyDoneActions } from "@reviewflow/ui";
import type { QueryParams } from "liwi-resources-client";
import { useState } from "react";
import type { ResourceResult } from "react-liwi";
import type { NotificationsResource } from "#/sections/notifications/NotificationsScreen.tsx";
import type { PrBucketResource } from "./prBucketRows.ts";

/**
 * Whether the rows are those of this scope. Once its params changed, react-liwi
 * keeps the rows of the previous ones until the server answers.
 */
const useIsScopeAnswered = (
  scope: string,
  resources: readonly Pick<
    ResourceResult<unknown, Record<string, never>>,
    "error" | "fetching"
  >[],
): boolean => {
  const isFetching = resources.some(({ fetching }) => fetching);
  const hasFailed = resources.some(({ error }) => error !== undefined);
  // the first rows are never another scope's
  const [asked, setAsked] = useState({ scope, step: "answered" });

  const step = ((): string => {
    if (asked.scope !== scope) return "changed";
    if (asked.step === "changed" && isFetching) return "fetching";
    if (asked.step === "fetching" && !isFetching && !hasFailed) {
      return "answered";
    }
    return asked.step;
  })();
  if (asked.scope !== scope || asked.step !== step) setAsked({ scope, step });
  return step === "answered";
};

/** The resource with other rows: its total leaves out the ones taken away. */
const withRows = <Row, Params extends QueryParams<Params>>(
  resource: ResourceResult<Row[], Params>,
  rows: Row[],
): ResourceResult<Row[], Params> =>
  resource.fetched
    ? {
        ...resource,
        data: rows,
        meta: {
          ...resource.meta,
          total: resource.meta.total - (resource.data.length - rows.length),
        },
      }
    : resource;

/** The buckets of the board, less what the viewer just did. */
export const usePrsWithDoneActions = (
  prsByBucket: Record<PrBucket, PrBucketResource>,
  scope: string,
): Record<PrBucket, PrBucketResource> => {
  const listOf = (bucket: PrBucket): DoneActionsList<PrSummary> => ({
    rows: prsByBucket[bucket].data,
    prIdOf: ({ _id }) => _id,
    apply: (pr, action) => applyPrDoneAction(pr, bucket, action),
  });
  const isAnswered = useIsScopeAnswered(
    scope,
    prBucketsInOrder.map((bucket) => prsByBucket[bucket]),
  );
  const applyTo = useApplyDoneActions(
    prBucketsInOrder.map((bucket) => ({
      ...listOf(bucket),
      ...(!isAnswered && { rows: undefined }),
    })),
    scope,
  );
  const shown = (bucket: PrBucket): PrBucketResource =>
    withRows(prsByBucket[bucket], applyTo(listOf(bucket)));

  return {
    "re-requested-reviews": shown("re-requested-reviews"),
    "requested-reviews": shown("requested-reviews"),
    "ready-to-merge": shown("ready-to-merge"),
    "changes-requested": shown("changes-requested"),
    "waiting-for-review": shown("waiting-for-review"),
    "opened-missing-review-request": shown("opened-missing-review-request"),
    drafts: shown("drafts"),
  };
};

/** The notifications, less what the viewer just did. */
export const useNotificationsWithDoneActions = (
  notifications: NotificationsResource,
  filter: NotificationsFilter,
  scope: string,
): NotificationsResource => {
  const list: DoneActionsList<NotificationSummary> = {
    rows: notifications.data,
    prIdOf: ({ prId }) => prId,
    apply: (notification, action) =>
      applyNotificationDoneAction(notification, filter, action),
  };
  const isAnswered = useIsScopeAnswered(scope, [notifications]);
  const applyTo = useApplyDoneActions(
    [isAnswered ? list : { ...list, rows: undefined }],
    scope,
  );
  return withRows(notifications, applyTo(list));
};
