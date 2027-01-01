import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { expect, fn, userEvent, within } from "storybook/test";
import type { PullRequestToRequestReview } from "./RequestReviewDetails.tsx";
import { RequestReviewScreen } from "./RequestReviewScreen.tsx";

const requestStep = (
  ...logins: string[]
): PullRequestToRequestReview["step"] => ({
  kind: "request",
  logins,
  edit: {
    kind: "reviewers",
    add: logins,
    remove: [],
    addTeams: [],
    removeTeams: [],
  },
});

const withStep = (
  step: PullRequestToRequestReview["step"],
): { status: "loaded"; pr: PullRequestToRequestReview } => ({
  status: "loaded",
  pr: {
    ownerRepo: "reviewflow/reviewflow",
    number: 412,
    title: "feat(webapp): ask a review again from slack",
    step,
  },
});

const refusedWith = (reason: string) => withStep({ kind: "refused", reason });

const meta = {
  component: RequestReviewScreen,
  parameters: {
    componentSubtitle:
      "Names who is requesting changes, asks them again on press, then opens the pull request",
  },
  args: {
    target: withStep(requestStep("octocat")),
    onConfirm: fn(() => Promise.resolve()),
    onOpenPullRequest: fn(),
  },
} satisfies Meta<typeof RequestReviewScreen>;

export default meta;

type Story = StoryObj<typeof RequestReviewScreen>;

export const OneReviewerStory: Story = {
  name: "RequestReviewScreen One reviewer",
  play: async ({ args, canvasElement }) => {
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Re-request review" }),
    );
    await expect(args.onConfirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "reviewers", add: ["octocat"] }),
    );
  },
};

export const SeveralReviewersStory: Story = {
  name: "RequestReviewScreen Several reviewers",
  args: { target: withStep(requestStep("octocat", "hubot", "monalisa")) },
};

export const MergedStory: Story = {
  name: "RequestReviewScreen Merged",
  args: { target: refusedWith("This pull request is already merged.") },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Open the pull request",
      }),
    );
    await expect(args.onOpenPullRequest).toHaveBeenCalledOnce();
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
};

export const ClosedStory: Story = {
  name: "RequestReviewScreen Closed",
  args: { target: refusedWith("This pull request is closed.") },
};

export const NoChangesRequestedStory: Story = {
  name: "RequestReviewScreen No changes requested",
  args: { target: refusedWith("No one is requesting changes.") },
};

export const NothingPushedStory: Story = {
  name: "RequestReviewScreen Nothing pushed since",
  args: {
    target: refusedWith("No commits were pushed since changes were requested."),
  },
};

export const AlreadyAskedStory: Story = {
  name: "RequestReviewScreen Already asked again",
  args: {
    target: refusedWith("A review is already requested again from @octocat."),
  },
};

export const OnlyBotsStory: Story = {
  name: "RequestReviewScreen Only bots",
  args: {
    target: refusedWith(
      "Only bots are requesting changes, and a review cannot be requested from them.",
    ),
  },
};

export const NoPermissionStory: Story = {
  name: "RequestReviewScreen No permission",
  args: {
    target: refusedWith(
      "You do not have permission to request reviews on this pull request.",
    ),
  },
};

export const RefusedByGithubStory: Story = {
  name: "RequestReviewScreen Refused by github",
  args: {
    onConfirm: fn(() =>
      Promise.reject(
        new ResourcesServerError(
          "BAD_REQUEST",
          "Reviews may only be requested from collaborators.",
        ),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Re-request review" }),
    );
    await expect(
      await canvas.findByText(/only be requested from collaborators/),
    ).toBeVisible();
  },
};

export const LoadingStory: Story = {
  name: "RequestReviewScreen Loading",
  args: { target: { status: "loading" } },
};

export const FailedStory: Story = {
  name: "RequestReviewScreen Failed to load",
  args: {
    target: {
      status: "failed",
      error: "You are not a member of this organization",
    },
  },
};
