import type { OpenPullRequest } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { portrait } from "../stories/portrait.ts";
import { RepoSidebar } from "./repo-sidebar.tsx";

const openPullRequest = (
  number: number,
  overrides: Partial<OpenPullRequest>,
): OpenPullRequest => ({
  number,
  title: "Cache the cart totals per session",
  isDraft: false,
  headRefName: "feat/cart-cache",
  headOwnerRepo: "christophehurpeau/storefront",
  author: "ada",
  authorAvatarUrl: portrait("#7a3e9d"),
  updatedAt: "2026-11-06T09:30:00.000Z",
  ...overrides,
});

const meta = {
  component: RepoSidebar,
  parameters: {
    componentSubtitle:
      "A repository's worktrees, branches and open pull requests",
  },
  decorators: [
    (RenderedStory): ReactElement => (
      <View className="w-[320px] bg-screen p-m">
        <RenderedStory />
      </View>
    ),
  ],
  args: {
    ownerRepo: "christophehurpeau/storefront",
    branches: {
      value: { base: null, worktrees: [], branches: [] },
      error: null,
      loading: false,
    },
    worktreeStatuses: [],
    pulls: {
      value: {
        totalCount: 3,
        pullRequests: [
          openPullRequest(482, {}),
          openPullRequest(490, {
            title: "Drop the legacy checkout route",
            isDraft: true,
            headRefName: "legacy-checkout",
            headOwnerRepo: "linus/storefront",
            author: "linus",
            authorAvatarUrl: portrait("#1f7a4d"),
          }),
          openPullRequest(431, {
            title: "Paginate the order history",
            headRefName: "order-pages",
            author: null,
            authorAvatarUrl: null,
          }),
        ],
      },
      error: null,
      loading: false,
    },
    selection: null,
    selectedPullRequest: 482,
    onSelectWorktree: fn(),
    onSelectBranch: fn(),
    onOpenPullRequest: fn(),
    onReload: fn(),
  },
} satisfies Meta<typeof RepoSidebar>;

export default meta;

export const PreviewStory: StoryObj<typeof RepoSidebar> = {
  name: "RepoSidebar Preview",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Open pull request #490: Drop the legacy checkout route",
      }),
    );
    await expect(args.onOpenPullRequest).toHaveBeenCalledWith(490);
  },
};
