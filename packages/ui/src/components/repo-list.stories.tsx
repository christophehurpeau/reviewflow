import type { CheckoutRepo, CheckoutStatus } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import type { RepoListItem } from "../services/repoListSections.ts";
import { Story } from "../stories/Story.tsx";
import { RepoList } from "./repo-list.tsx";

const item = (
  name: string,
  status: Partial<CheckoutStatus> | null | undefined,
  repo: Partial<CheckoutRepo> = {},
): RepoListItem => {
  const branch = repo.branch === undefined ? "main" : repo.branch;
  const path = `/Users/ada/dev/${name}`;
  return {
    repo: {
      ownerRepo: `christophehurpeau/${name}`,
      path,
      configured: false,
      linkedWorktrees: 0,
      problem: null,
      ...repo,
      branch,
    },
    status: status && {
      path,
      branch,
      commit: {
        shortSha: "abc1234",
        subject: "Cache the cart totals",
        committedAt: "2026-11-06T09:30:00.000Z",
      },
      upstream: branch === null ? null : `origin/${branch}`,
      ahead: 0,
      behind: 0,
      modified: 0,
      untracked: 0,
      ...status,
    },
  };
};

const meta = {
  component: RepoList,
  parameters: {
    componentSubtitle: "The local checkouts, those with work in progress first",
  },
  args: {
    items: [
      item("gizmos", { behind: 4 }),
      item("storefront", { modified: 3 }, { branch: "feat/cart-cache" }),
    ],
    onOpen: fn(),
    onPull: fn(() => Promise.resolve()),
    onPullDone: fn(),
  },
} satisfies Meta<typeof RepoList>;

export default meta;

export const PreviewStory: StoryObj<typeof RepoList> = {
  name: "RepoList Preview",
  decorators: [
    (RenderedStory): ReactElement => (
      <View className="p-l">
        <RenderedStory />
      </View>
    ),
  ],
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Pull christophehurpeau/gizmos",
      }),
    );
    await expect(args.onPull).toHaveBeenCalledWith("christophehurpeau/gizmos");
    await expect(args.onPullDone).toHaveBeenCalledWith(
      "christophehurpeau/gizmos",
    );
    await expect(args.onOpen).not.toHaveBeenCalled();
    await userEvent.click(
      await canvas.findByRole("link", {
        name: "Open christophehurpeau/storefront",
      }),
    );
    await expect(args.onOpen).toHaveBeenCalledWith(
      "christophehurpeau/storefront",
    );
  },
};

export const VariantsStory: StoryObj<typeof RepoList> = {
  name: "RepoList Variants",
  render: (args) => (
    <Story>
      <Story.Section title="every state">
        <RepoList
          {...args}
          items={[
            item(
              "storefront",
              { modified: 3, untracked: 5, ahead: 2 },
              { branch: "feat/cart-cache", linkedWorktrees: 30 },
            ),
            item(
              "widgets",
              { upstream: null, ahead: null, behind: null },
              { branch: "fix/a-long-branch-name-no-remote-knows-about-yet" },
            ),
            item("diverged", { ahead: 1, behind: 12 }),
            item("gizmos", { behind: 4 }),
            item("gadgets", {}, { linkedWorktrees: 1 }),
            item(
              "merged",
              { ahead: null, behind: null },
              { branch: "feat/done" },
            ),
            item(
              "detached",
              { upstream: null, ahead: null, behind: null },
              { branch: null },
            ),
            item("unreadable", null),
            item("moved", undefined, {
              branch: null,
              problem:
                "/Users/ada/dev/moved does not exist or is not a directory",
            }),
          ]}
        />
      </Story.Section>
      <Story.Section title="statuses being read: not sorted yet">
        <RepoList
          {...args}
          items={[
            item("gizmos", undefined),
            item("storefront", { modified: 3 }),
          ]}
        />
      </Story.Section>
    </Story>
  ),
};
