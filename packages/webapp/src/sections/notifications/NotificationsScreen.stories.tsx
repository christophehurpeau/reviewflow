import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, userEvent, within } from "storybook/test";
import { NotificationsScreen } from "./NotificationsScreen.tsx";
import {
  buildNotification,
  failed,
  loaded,
  loading,
} from "./notificationFixtures.ts";

const onReviewChanges = fn();
const onDecline = fn();

const reviewedBefore = buildNotification(420, {
  title: "Hold the lists still",
  viewerReviewProgress: "decided",
});

const todo = [
  buildNotification(412),
  reviewedBefore,
  buildNotification(421, {
    title: "Keep the worker logs",
    viewerReviewProgress: "started",
  }),
  buildNotification(415, {
    title: "Scope the slack home sweep to its own org",
    isTeamRequest: true,
    viewerCanDecline: false,
  }),
  buildNotification(398, {
    title: "Batch the team embed updates",
    requestedByLogin: null,
    prId: null,
    notifiedAt: new Date("2026-12-18T14:00:00Z"),
  }),
];

const done = [
  buildNotification(401, { status: "done", doneReason: "reviewed" }),
  buildNotification(402, { status: "done", doneReason: "merged" }),
  buildNotification(403, { status: "done", doneReason: "closed" }),
  buildNotification(404, { status: "done", doneReason: "draft" }),
  buildNotification(405, { status: "done", doneReason: "request-removed" }),
];

const meta = {
  component: NotificationsScreen,
  parameters: { componentSubtitle: "What was asked from the user" },
  args: {
    pending: false,
    filter: "todo",
    accounts: [
      { id: 1, login: "reviewflow" },
      { id: 2, login: "globex" },
    ],
    selectedAccountLogin: undefined,
    type: undefined,
  },
  render: (args) => (
    <NotificationsScreen
      {...args}
      notifications={loaded(todo)}
      onFilterChange={fn()}
      onSelectAccountLogin={fn()}
      onTypeChange={fn()}
      onOpen={fn()}
      onStartReview={fn(() => Promise.resolve())}
      onReviewChanges={onReviewChanges}
      onDecline={onDecline}
    />
  ),
} satisfies Meta<typeof NotificationsScreen>;

export default meta;

export const TodoStory: StoryObj<typeof NotificationsScreen> = {
  name: "NotificationsScreen To do",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("frank requested your team's review"),
    ).toBeVisible();
    // not on the pull request reviewflow does not store
    await expect(canvas.getAllByText("Start review")).toHaveLength(2);
    await expect(canvas.getAllByText("Decline")).toHaveLength(3);

    onReviewChanges.mockClear();
    onDecline.mockClear();
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Review changes on reviewflow/reviewflow#420",
      }),
    );
    await expect(onReviewChanges).toHaveBeenCalledExactlyOnceWith(
      reviewedBefore,
    );
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Decline review on reviewflow/reviewflow#420",
      }),
    );
    await expect(onDecline).toHaveBeenCalledExactlyOnceWith(
      reviewedBefore,
      "pr-420",
    );
  },
};

export const AllStory: StoryObj<typeof NotificationsScreen> = {
  name: "NotificationsScreen All",
  args: { filter: "all" },
  render: (args) => (
    <NotificationsScreen
      {...args}
      notifications={loaded([...todo, ...done], 137)}
      onFilterChange={fn()}
      onSelectAccountLogin={fn()}
      onTypeChange={fn()}
      onOpen={fn()}
      onStartReview={fn(() => Promise.resolve())}
      onReviewChanges={onReviewChanges}
      onDecline={onDecline}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Merged")).toBeVisible();
    await expect(canvas.getByText("Showing 10 of 137")).toBeVisible();
  },
};

export const EmptyStory: StoryObj<typeof NotificationsScreen> = {
  name: "NotificationsScreen Nothing left",
  render: (args) => (
    <NotificationsScreen
      {...args}
      notifications={loaded([])}
      onFilterChange={fn()}
      onSelectAccountLogin={fn()}
      onTypeChange={fn()}
      onOpen={fn()}
      onStartReview={fn(() => Promise.resolve())}
      onReviewChanges={onReviewChanges}
      onDecline={onDecline}
    />
  ),
};

export const NoMatchStory: StoryObj<typeof NotificationsScreen> = {
  name: "NotificationsScreen No match",
  args: { selectedAccountLogin: "globex", type: "team-review" },
  render: (args) => (
    <NotificationsScreen
      {...args}
      notifications={loaded([])}
      onFilterChange={fn()}
      onSelectAccountLogin={fn()}
      onTypeChange={fn()}
      onOpen={fn()}
      onStartReview={fn(() => Promise.resolve())}
      onReviewChanges={onReviewChanges}
      onDecline={onDecline}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("No match")).toBeVisible();
    await expect(canvas.getByText("globex")).toBeVisible();
    await expect(canvas.getByText("Your team's review")).toBeVisible();
  },
};

export const LoadingStory: StoryObj<typeof NotificationsScreen> = {
  name: "NotificationsScreen Loading",
  render: (args) => (
    <NotificationsScreen
      {...args}
      notifications={loading}
      onFilterChange={fn()}
      onSelectAccountLogin={fn()}
      onTypeChange={fn()}
      onOpen={fn()}
      onStartReview={fn(() => Promise.resolve())}
      onReviewChanges={onReviewChanges}
      onDecline={onDecline}
    />
  ),
};

export const FailedStory: StoryObj<typeof NotificationsScreen> = {
  name: "NotificationsScreen Failed",
  render: (args) => (
    <NotificationsScreen
      {...args}
      notifications={failed}
      onFilterChange={fn()}
      onSelectAccountLogin={fn()}
      onTypeChange={fn()}
      onOpen={fn()}
      onStartReview={fn(() => Promise.resolve())}
      onReviewChanges={onReviewChanges}
      onDecline={onDecline}
    />
  ),
};
