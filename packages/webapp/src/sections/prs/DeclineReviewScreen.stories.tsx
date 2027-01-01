import type { ReviewDecline, ReviewDeclineState } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { expect, fn, userEvent, within } from "storybook/test";
import { DeclineReviewScreen } from "./DeclineReviewScreen.tsx";

const withState = (
  state: ReviewDeclineState,
): { status: "loaded"; pr: ReviewDecline } => ({
  status: "loaded",
  pr: {
    orgLogin: "reviewflow",
    repoName: "reviewflow",
    number: 412,
    title: "feat(webapp): decline a review asked from slack",
    isClosed: state === "closed",
    state,
  },
});

const meta = {
  component: DeclineReviewScreen,
  parameters: {
    componentSubtitle:
      "Names the pull request, asks why the review is declined, then declines it",
  },
  args: {
    target: withState("requested-by-name"),
    onDecline: fn(() => Promise.resolve()),
    onOpenPullRequest: fn(),
  },
} satisfies Meta<typeof DeclineReviewScreen>;

export default meta;

type Story = StoryObj<typeof DeclineReviewScreen>;

export const RequestedStory: Story = {
  name: "DeclineReviewScreen Requested by name",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: /Reason/ }),
      " I am away this week ",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Decline review" }),
    );
    await expect(args.onDecline).toHaveBeenCalledExactlyOnceWith(
      "I am away this week",
    );
  },
};

export const MissingReasonStory: Story = {
  name: "DeclineReviewScreen Missing reason",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Decline review" }),
    );
    await expect(
      await canvas.findByText("A reason is required."),
    ).toBeInTheDocument();
    await expect(args.onDecline).not.toHaveBeenCalled();
  },
};

export const RefusedByGithubStory: Story = {
  name: "DeclineReviewScreen Comment refused by github",
  args: {
    onDecline: fn(() =>
      Promise.reject(
        new ResourcesServerError(
          "FORBIDDEN",
          "Unable to create comment because issue is locked.",
        ),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: /Reason/ }),
      "I am away this week",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Decline review" }),
    );
    await expect(
      await canvas.findByText(/issue is locked/),
    ).toBeInTheDocument();
  },
};

export const ReasonPostedStory: Story = {
  name: "DeclineReviewScreen Reason posted, request not removed",
  args: { target: withState("reason-posted") },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Remove the request" }),
    );
    await expect(args.onDecline).toHaveBeenCalledExactlyOnceWith(null);
  },
};

export const RemovalRefusedStory: Story = {
  name: "DeclineReviewScreen Request not removed again",
  args: {
    target: withState("reason-posted"),
    onDecline: fn(() =>
      Promise.reject(
        new ResourcesServerError(
          "UNAVAILABLE",
          "Could not reach the reviewflow bot",
        ),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Remove the request" }),
    );
    await expect(
      await canvas.findByText(/Could not reach the reviewflow bot/),
    ).toBeInTheDocument();
  },
};

export const DeclinedStory: Story = {
  name: "DeclineReviewScreen Declined",
  args: { target: withState("declined") },
};

export const NotRequestedStory: Story = {
  name: "DeclineReviewScreen Not requested",
  args: { target: withState("not-requested") },
};

export const ReviewedStory: Story = {
  name: "DeclineReviewScreen Already reviewed",
  args: { target: withState("reviewed") },
};

export const RequestedByTeamStory: Story = {
  name: "DeclineReviewScreen Requested by team",
  args: { target: withState("requested-by-team") },
};

export const ClosedStory: Story = {
  name: "DeclineReviewScreen Closed pull request",
  args: { target: withState("closed") },
};

export const LoadingStory: Story = {
  name: "DeclineReviewScreen Loading",
  args: { target: { status: "loading" } },
};

export const NotAMemberStory: Story = {
  name: "DeclineReviewScreen Not a member",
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
