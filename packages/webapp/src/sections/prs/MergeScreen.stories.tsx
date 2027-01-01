import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { expect, fn, userEvent, within } from "storybook/test";
import type { PullRequestToMerge } from "./MergeDetails.tsx";
import { MergeScreen } from "./MergeScreen.tsx";

const headSha = "9f2c1d7a4b3e8f60a1b2c3d4e5f60718293a4b5c";
const commitMessage = {
  title: "feat(webapp): confirm a merge asked from slack (#412)",
  body: "",
};

const mergeStep: PullRequestToMerge["step"] = {
  kind: "merge",
  edit: {
    kind: "merge",
    method: "squash",
    expectedHeadSha: headSha,
    commitMessage,
  },
  commitTitle: commitMessage.title,
  note: null,
};

const withStep = (
  step: PullRequestToMerge["step"],
): { status: "loaded"; pr: PullRequestToMerge } => ({
  status: "loaded",
  pr: {
    ownerRepo: "reviewflow/reviewflow",
    number: 412,
    title: "feat(webapp): confirm a merge asked from slack",
    baseRef: "main",
    step,
  },
});

const meta = {
  component: MergeScreen,
  parameters: {
    componentSubtitle:
      "Names the pull request and the commit, merges on press, then opens it",
  },
  args: {
    target: withStep(mergeStep),
    onConfirm: fn(() => Promise.resolve()),
    onReadAgain: fn(() => Promise.resolve()),
    onOpenPullRequest: fn(),
  },
} satisfies Meta<typeof MergeScreen>;

export default meta;

type Story = StoryObj<typeof MergeScreen>;

export const MergeStory: Story = {
  name: "MergeScreen Merge",
  play: async ({ args, canvasElement }) => {
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Merge" }),
    );
    await expect(args.onConfirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "merge", expectedHeadSha: headSha }),
    );
  },
};

export const EnableAutoMergeStory: Story = {
  name: "MergeScreen Enable auto-merge",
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

export const RebaseStory: Story = {
  name: "MergeScreen Rebase, without a commit",
  args: {
    target: withStep({
      kind: "merge",
      edit: { kind: "merge", method: "rebase", expectedHeadSha: headSha },
      commitTitle: null,
      note: null,
    }),
  },
};

export const RefusedStory: Story = {
  name: "MergeScreen Nothing to do",
  args: {
    target: withStep({
      kind: "refused",
      reason: "The branch has conflicts that must be resolved.",
    }),
  },
};

export const ComputingStory: Story = {
  name: "MergeScreen Mergeability not known yet",
  args: {
    target: withStep({
      kind: "computing",
      reason: "GitHub is still computing mergeability: refresh in a moment.",
    }),
  },
};

export const RefusedByGithubStory: Story = {
  name: "MergeScreen Refused by github",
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
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Merge" }));
    await expect(
      await canvas.findByText(/Head branch was modified/),
    ).toBeVisible();
  },
};

export const LoadingStory: Story = {
  name: "MergeScreen Loading",
  args: { target: { status: "loading" } },
};

export const FailedStory: Story = {
  name: "MergeScreen Failed to load",
  args: {
    target: {
      status: "failed",
      error: new ResourcesServerError(
        "FORBIDDEN",
        "You are not a member of this organization",
      ),
    },
  },
};
