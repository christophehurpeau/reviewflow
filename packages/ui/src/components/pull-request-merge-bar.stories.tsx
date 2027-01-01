import type { PullRequestDetailResponse } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView } from "alouette";
import type { ReactNode } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import type { DraftStore } from "../services/PullRequestDraftsProvider.tsx";
import * as fixtures from "../stories/fixtures.ts";
import { MockDataSourceProvider } from "../stories/mockDataSource.tsx";
import type { MockDataSourceOptions } from "../stories/mockDataSource.tsx";
import { PullRequestScreen } from "./pull-request-screen.tsx";

const withPullRequest = (
  overrides: Partial<PullRequestDetailResponse["pullRequest"]>,
): PullRequestDetailResponse => ({
  ...fixtures.detail,
  pullRequest: { ...fixtures.detail.pullRequest, ...overrides },
});

const onClose = fn();
const onEdit = fn();

/** a review being written on the commit before the head */
const heldReview: DraftStore = {
  retentionDays: 7,
  read: (key) =>
    key.endsWith(":review")
      ? {
          comments: [
            {
              key: "1",
              path: "src/cart/totals.ts",
              line: 2,
              side: "new",
              startLine: null,
              body: "And the currency?",
            },
          ],
          composer: null,
          pinned: {
            head: "a1b2c3d4e5f6071829304a5b6c7d8e9f00112233",
            base: fixtures.baseSha,
            baseRef: "main",
          },
        }
      : undefined,
  write: () => {},
  remove: () => {},
};

function BarCase({
  detail = fixtures.detail,
  detailRead,
  draftStore,
}: {
  detail?: PullRequestDetailResponse;
  detailRead?: MockDataSourceOptions["detailRead"];
  draftStore?: DraftStore;
}): ReactNode {
  return (
    <MockDataSourceProvider
      detail={detail}
      detailRead={detailRead}
      reviewflowPr={{ pr: null }}
      onEdit={onEdit}
    >
      <ScreenScrollView className="bg-screen">
        <PullRequestScreen
          ownerRepo={fixtures.ownerRepo}
          number={fixtures.number}
          tab="review"
          mergeConfirmation={{ onClose }}
          draftStore={draftStore}
          onTabChange={() => {}}
        />
      </ScreenScrollView>
    </MockDataSourceProvider>
  );
}

const meta = {
  component: PullRequestScreen,
  parameters: {
    componentSubtitle:
      "A merge asked from outside the page, confirmed in a bar under the diff",
  },
} satisfies Meta<typeof PullRequestScreen>;

export default meta;

type Story = StoryObj<typeof PullRequestScreen>;

const findBar = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement).findByRole(
      "region",
      { name: "Merge this pull request" },
      { timeout: 10_000 },
    ),
  );

export const MergeStory: Story = {
  name: "PullRequestMergeBar Merge",
  render: () => <BarCase />,
  play: async ({ canvasElement }) => {
    onClose.mockClear();
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByRole("button", { name: "Merge" }),
    ).toBeVisible();
    // one way to merge on screen
    await expect(
      within(canvasElement).queryByRole("button", {
        name: "Squash and merge",
      }),
    ).toBeNull();
    await userEvent.click(bar.getByRole("button", { name: "Dismiss" }));
    await expect(onClose).toHaveBeenCalledOnce();
  },
};

export const EnableAutoMergeStory: Story = {
  name: "PullRequestMergeBar Enable auto-merge",
  render: () => (
    <BarCase
      detail={withPullRequest({
        mergeState: "blocked",
        viewerCanEnableAutoMerge: true,
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    onEdit.mockClear();
    const bar = await findBar(canvasElement);
    const enable = await bar.findByRole("button", {
      name: "Enable auto-merge",
    });
    await expect(onEdit).not.toHaveBeenCalled();
    await userEvent.click(enable);
    await expect(await bar.findByText("Auto-merge enabled.")).toBeVisible();
    await expect(onEdit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "enableAutoMerge" }),
    );
  },
};

export const NoteStory: Story = {
  name: "PullRequestMergeBar Merge, checks not required failing",
  render: () => (
    <BarCase detail={withPullRequest({ mergeState: "unstable" })} />
  ),
  play: async ({ canvasElement }) => {
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByText("Some checks that are not required are failing."),
    ).toBeVisible();
  },
};

export const RefusedStory: Story = {
  name: "PullRequestMergeBar nothing to do",
  render: () => <BarCase detail={withPullRequest({ state: "draft" })} />,
  play: async ({ canvasElement }) => {
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByText("A draft cannot be merged."),
    ).toBeVisible();
    await expect(bar.queryByRole("button", { name: "Merge" })).toBeNull();
  },
};

export const ComputingStory: Story = {
  name: "PullRequestMergeBar GitHub still computing",
  render: () => (
    <BarCase
      detail={withPullRequest({
        mergeState: "unknown",
        mergeable: "unknown",
        viewerCanEnableAutoMerge: false,
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByRole("button", { name: "Check again" }),
    ).toBeVisible();
  },
};

export const AlreadyEnabledStory: Story = {
  name: "PullRequestMergeBar auto-merge already enabled",
  render: () => (
    <BarCase
      detail={withPullRequest({
        autoMerge: { method: "squash", enabledBy: "ada", enabledAt: null },
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByText("Auto-merge is already enabled by @ada."),
    ).toBeVisible();
    await expect(bar.getByRole("button", { name: "Dismiss" })).toBeVisible();
  },
};

export const PendingReviewStory: Story = {
  name: "PullRequestMergeBar pending comments on an earlier commit",
  render: () => <BarCase draftStore={heldReview} />,
  play: async ({ canvasElement }) => {
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByText(
        "Your pending comments keep the diff on an earlier version.",
      ),
    ).toBeVisible();
    await expect(bar.queryByRole("button", { name: "Merge" })).toBeNull();
    await expect(
      bar.queryByRole("button", { name: "Show the latest changes" }),
    ).toBeNull();
  },
};

export const ReadFailedStory: Story = {
  name: "PullRequestMergeBar GitHub not read, reviewflow's copy standing in",
  render: () => (
    <BarCase detailRead={{ cached: true, error: "GitHub did not answer" }} />
  ),
  play: async ({ canvasElement }) => {
    const bar = await findBar(canvasElement);
    await expect(await bar.findByText("GitHub did not answer")).toBeVisible();
  },
};
