import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import type { PullRequestToMerge } from "./MergeDetails.tsx";
import { MergeDialogContent } from "./MergeDialog.tsx";

const headSha = "9f2c1d7a4b3e8f60a1b2c3d4e5f60718293a4b5c";
const title = "feat(webapp): merge from the board";
const commitMessage = { title: `${title} (#420)`, body: "" };

const withStep = (
  step: PullRequestToMerge["step"],
): { status: "loaded"; pr: PullRequestToMerge } => ({
  status: "loaded",
  pr: {
    ownerRepo: "reviewflow/reviewflow",
    number: 420,
    title,
    baseRef: "main",
    step,
  },
});

const meta = {
  component: MergeDialogContent,
  parameters: {
    componentSubtitle: "Confirms a merge asked from a row of the board",
  },
  args: {
    title,
    visible: true,
    target: withStep({
      kind: "merge",
      edit: {
        kind: "merge",
        method: "squash",
        expectedHeadSha: headSha,
        commitMessage,
      },
      commitTitle: commitMessage.title,
      note: null,
    }),
    onClose: fn(),
    onConfirm: fn(() => Promise.resolve()),
    onReadAgain: fn(() => Promise.resolve()),
    onOpenPullRequest: fn(),
  },
} satisfies Meta<typeof MergeDialogContent>;

export default meta;

type Story = StoryObj<typeof MergeDialogContent>;

export const MergeStory: Story = {
  name: "MergeDialog Merge",
  play: async ({ args }) => {
    const merge = await screen.findByRole("button", { name: "Merge" });
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(merge);
    await expect(args.onConfirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "merge", expectedHeadSha: headSha }),
    );
  },
};

export const EnableAutoMergeStory: Story = {
  name: "MergeDialog Enable auto-merge",
  args: {
    target: withStep({
      kind: "enableAutoMerge",
      edit: {
        kind: "enableAutoMerge",
        method: "squash",
        expectedHeadSha: headSha,
        commitMessage,
      },
      commitTitle: commitMessage.title,
      note: "Blocked: 2 checks still running.",
    }),
  },
};

export const RefusedStory: Story = {
  name: "MergeDialog Nothing to do",
  args: {
    target: withStep({
      kind: "refused",
      reason: "The branch has conflicts that must be resolved.",
    }),
  },
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Open the pull request" }),
    );
    await expect(args.onOpenPullRequest).toHaveBeenCalledOnce();
  },
};

export const ComputingStory: Story = {
  name: "MergeDialog Mergeability not known yet",
  args: {
    target: withStep({
      kind: "computing",
      reason: "GitHub is still computing mergeability: refresh in a moment.",
    }),
  },
};

export const PendingStory: Story = {
  name: "MergeDialog Merging, cannot be dismissed",
  args: { onConfirm: fn(() => new Promise<void>(() => {})) },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Merge" }));
    await waitFor(async () => {
      await expect(
        screen.getByRole("button", { name: "Cancel" }),
      ).toHaveAttribute("aria-disabled", "true");
    });
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};

export const RefusedByGithubStory: Story = {
  name: "MergeDialog Refused by github",
  args: {
    onConfirm: fn(() =>
      Promise.reject(
        new ResourcesServerError(
          "BAD_REQUEST",
          "Head branch was modified. Review and try the merge again.",
        ),
      ),
    ),
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Merge" }));
    await expect(
      await screen.findByText(/Head branch was modified/),
    ).toBeVisible();
  },
};

export const LoadingStory: Story = {
  name: "MergeDialog Loading",
  args: { target: { status: "loading" } },
};

export const FailedStory: Story = {
  name: "MergeDialog Failed to load",
  args: {
    target: {
      status: "failed",
      error: new ResourcesServerError(
        "NOT_FOUND",
        "Reviewflow follows no such repository in your accounts",
      ),
    },
  },
};
