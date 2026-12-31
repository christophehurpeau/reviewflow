import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement } from "react";
import { expect, fn, screen, userEvent, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import {
  BranchCleanupButton,
  BranchCleanupNotice,
} from "./branch-cleanup-button.tsx";

const meta = {
  component: BranchCleanupButton,
  parameters: {
    componentSubtitle: "Deletes the finished local branches, once proven saved",
  },
  args: {
    readCleanup: fn(() =>
      Promise.resolve({
        pullRequestsError: null,
        candidates: [
          {
            name: "feat/cart-cache",
            sha: "a1",
            merged: false,
            pullRequest: {
              number: 482,
              title: "Cache the cart totals per session",
              state: "MERGED" as const,
            },
            unsavedCommits: 0,
            worktree: {
              path: "/Users/ada/dev/storefront-cart",
              refusals: [],
              localOnlyIgnored: [],
            },
          },
          {
            name: "fix/abandoned",
            sha: "b2",
            merged: false,
            pullRequest: {
              number: 431,
              title: "Paginate the order history",
              state: "CLOSED" as const,
            },
            unsavedCommits: 0,
            worktree: null,
          },
          {
            name: "feat/continued",
            sha: "c3",
            merged: false,
            pullRequest: null,
            unsavedCommits: 2,
            worktree: null,
          },
        ],
      }),
    ),
    onCleanUp: fn(() =>
      Promise.resolve([
        {
          name: "feat/cart-cache",
          sha: "a1",
          removedWorktree: "/Users/ada/dev/storefront-cart",
          error: null,
        },
      ]),
    ),
    onDone: fn(),
  },
} satisfies Meta<typeof BranchCleanupButton>;

export default meta;

export const PreviewStory: StoryObj<typeof BranchCleanupButton> = {
  name: "BranchCleanupButton Preview",
  decorators: [
    (RenderedStory): ReactElement => (
      <View className="flex-row p-l">
        <RenderedStory />
      </View>
    ),
  ],
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: "Clean up the finished branches",
      }),
    );
    await expect(
      await screen.findByRole("checkbox", { name: "feat/cart-cache" }),
    ).toBeChecked();
    await expect(
      screen.getByRole("checkbox", { name: "fix/abandoned" }),
    ).not.toBeChecked();
    await expect(
      screen.getByRole("checkbox", { name: "feat/continued" }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(
      screen.getByRole("button", { name: "Delete 1 branch" }),
    );
    await expect(args.onCleanUp).toHaveBeenCalledWith([
      { name: "feat/cart-cache", sha: "a1" },
    ]);
    await expect(args.onDone).toHaveBeenCalled();
  },
};

const noticeProps = {
  onRestore: fn(() => Promise.resolve()),
  onRestored: fn(),
  onDismiss: fn(),
};

export const NoticeStory: StoryObj<typeof BranchCleanupButton> = {
  name: "BranchCleanupNotice Variants",
  render: () => (
    <Story>
      <Story.Section title="one deleted">
        <BranchCleanupNotice
          results={[
            { name: "feat/a", sha: "a1", removedWorktree: null, error: null },
          ]}
          {...noticeProps}
        />
      </Story.Section>
      <Story.Section title="several deleted with a worktree, one kept">
        <BranchCleanupNotice
          results={[
            { name: "feat/a", sha: "a1", removedWorktree: "/w/a", error: null },
            { name: "feat/b", sha: "b2", removedWorktree: null, error: null },
            {
              name: "feat/c",
              sha: "c3",
              removedWorktree: null,
              error: "It changed since it was listed.",
            },
          ]}
          {...noticeProps}
        />
      </Story.Section>
    </Story>
  ),
};
