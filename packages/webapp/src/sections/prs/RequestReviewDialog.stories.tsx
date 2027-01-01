import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { expect, fn, screen, userEvent } from "storybook/test";
import type { PullRequestToRequestReview } from "./RequestReviewDetails.tsx";
import { RequestReviewDialogContent } from "./RequestReviewDialog.tsx";

const title = "feat(webapp): ask a review again from the board";

const withStep = (
  step: PullRequestToRequestReview["step"],
): { status: "loaded"; pr: PullRequestToRequestReview } => ({
  status: "loaded",
  pr: { ownerRepo: "reviewflow/reviewflow", number: 434, title, step },
});

const meta = {
  component: RequestReviewDialogContent,
  parameters: {
    componentSubtitle: "Confirms a review asked again from a row of the board",
  },
  args: {
    title,
    visible: true,
    target: withStep({
      kind: "request",
      logins: ["octocat", "monalisa"],
      edit: {
        kind: "reviewers",
        add: ["octocat", "monalisa"],
        remove: [],
        addTeams: [],
        removeTeams: [],
      },
    }),
    onClose: fn(),
    onConfirm: fn(() => Promise.resolve()),
    onOpenPullRequest: fn(),
  },
} satisfies Meta<typeof RequestReviewDialogContent>;

export default meta;

type Story = StoryObj<typeof RequestReviewDialogContent>;

export const RequestStory: Story = {
  name: "RequestReviewDialog Request",
  play: async ({ args }) => {
    const request = await screen.findByRole("button", {
      name: "Re-request review",
    });
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(request);
    await expect(args.onConfirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        kind: "reviewers",
        add: ["octocat", "monalisa"],
      }),
    );
  },
};

export const RefusedStory: Story = {
  name: "RequestReviewDialog Nothing to do",
  args: {
    target: withStep({
      kind: "refused",
      reason: "A review is already requested again from @octocat.",
    }),
  },
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Open the pull request" }),
    );
    await expect(args.onOpenPullRequest).toHaveBeenCalledOnce();
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
};

export const RefusedByGithubStory: Story = {
  name: "RequestReviewDialog Refused by github",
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
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Re-request review" }),
    );
    await expect(
      await screen.findByText(/only be requested from collaborators/),
    ).toBeVisible();
  },
};

export const LoadingStory: Story = {
  name: "RequestReviewDialog Loading",
  args: { target: { status: "loading" } },
};

export const FailedStory: Story = {
  name: "RequestReviewDialog Failed to load",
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
