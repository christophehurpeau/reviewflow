import type { NotificationSummary } from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-client";
import type { NotificationsResource } from "./NotificationsScreen.tsx";

export const buildNotification = (
  number: number,
  overrides: Partial<NotificationSummary> = {},
): NotificationSummary => ({
  _id: `notification-${number}`,
  status: "todo",
  orgLogin: "reviewflow",
  repoName: "reviewflow",
  number,
  title: "Fix flaky worker retry loop",
  prId: `pr-${number}`,
  requestedByLogin: "frank",
  isTeamRequest: false,
  notifiedAt: new Date("2026-12-22T09:30:00Z"),
  doneReason: null,
  viewerReviewProgress: "none",
  viewerCanDecline: true,
  ...overrides,
});

type WithoutQuery<Resource> = Resource extends unknown
  ? Omit<Resource, "query" | "queryInfo">
  : never;

/** the resource the screen hands down, less the two fields only a websocket builds */
const fakeResource = (
  resource: WithoutQuery<NotificationsResource>,
): NotificationsResource => resource as NotificationsResource;

export const loaded = (
  data: NotificationSummary[],
  total = data.length,
): NotificationsResource =>
  fakeResource({
    initialLoading: false,
    initialError: false,
    fetched: true,
    fetching: false,
    data,
    meta: { total },
    error: undefined,
  });

export const loading = fakeResource({
  initialLoading: true,
  initialError: false,
  fetched: false,
  fetching: true,
  data: undefined,
  meta: undefined,
  error: undefined,
});

export const failed = fakeResource({
  initialLoading: false,
  initialError: true,
  fetched: false,
  fetching: false,
  data: undefined,
  meta: undefined,
  error: new ResourcesServerError("UNEXPECTED_ERROR", "Could not load"),
});
