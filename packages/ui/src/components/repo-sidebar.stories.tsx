import type {
  CheckoutBranch,
  CheckoutWorktree,
  OpenPullRequest,
} from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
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

const branch = (
  name: string,
  overrides: Partial<CheckoutBranch> = {},
): CheckoutBranch => ({
  name,
  sha: `sha-${name}`,
  upstream: `origin/${name}`,
  ahead: 0,
  behind: 0,
  upstreamGone: false,
  merged: false,
  worktreePath: null,
  lastCommit: { subject: "x", committedAt: "2026-11-06T09:30:00.000Z" },
  ...overrides,
});

const worktree = (
  name: string,
  overrides: Partial<CheckoutWorktree> = {},
): CheckoutWorktree => ({
  path: `/Users/ada/dev/${name}`,
  main: false,
  branch: `feat/${name}`,
  headSha: `sha-${name}`,
  lock: null,
  prunable: false,
  ...overrides,
});

const agentWorktrees = Array.from({ length: 10 }, (_, index) =>
  worktree(`agent-${String(index + 1)}`),
);

export const FilledStory: StoryObj<typeof RepoSidebar> = {
  name: "RepoSidebar Filled",
  decorators: [],
  render: (args) => (
    <Story>
      <Story.Section title="more worktrees than shown, finished branches">
        <RepoSidebar
          {...args}
          selection={{ kind: "branch", name: "feat/cart-cache" }}
          selectedPullRequest={null}
          branches={{
            value: {
              base: { name: "main", ref: "origin/main", sha: "base" },
              worktrees: [
                worktree("storefront", { main: true, branch: "main" }),
                worktree("locked", {
                  lock: "claude session locked (pid 12)",
                  lockSession: {
                    name: "locked",
                    lockedAt: "2026-11-06T09:30:00.000Z",
                    running: true,
                  },
                }),
                worktree("left-locked", {
                  lock: "claude session left-locked (pid 13)",
                  lockSession: {
                    name: "left-locked",
                    lockedAt: null,
                    running: false,
                  },
                }),
                worktree("on-a-disk", { lock: "on a removable disk" }),
                worktree("detached", { branch: null }),
                worktree("missing", { prunable: true }),
                worktree("spent"),
                ...agentWorktrees,
              ],
              branches: [
                branch("feat/cart-cache", { ahead: 2 }),
                branch("feat/unpublished", { upstream: null }),
                branch("feat/spent", {
                  upstreamGone: true,
                  worktreePath: "/Users/ada/dev/spent",
                }),
                branch("fix/merged", { merged: true }),
              ],
            },
            error: null,
            loading: false,
          }}
        />
      </Story.Section>
      <Story.Section title="bare, nothing else">
        <RepoSidebar
          {...args}
          pulls={{
            value: { totalCount: 0, pullRequests: [] },
            error: null,
            loading: false,
          }}
        />
      </Story.Section>
    </Story>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [search] = await canvas.findAllByRole("searchbox", {
      name: "Search worktrees, branches and pull requests",
    });
    if (search === undefined) throw new Error("no search field");
    await expect(canvas.queryByText("feat/agent-10")).toBeNull();
    await userEvent.type(search, "agent-10");
    await expect(await canvas.findByText("feat/agent-10")).toBeVisible();
    await waitFor(() =>
      expect(canvas.queryByText("feat/unpublished")).toBeNull(),
    );
    await userEvent.clear(search);
  },
};
