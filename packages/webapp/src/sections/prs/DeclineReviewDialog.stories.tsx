import type { ReviewDecline, ReviewDeclineState } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { DeclineReviewDialogContent } from "./DeclineReviewDialog.tsx";

const title = "feat(webapp): decline a review from the lists";

const withState = (
  state: ReviewDeclineState,
): { status: "loaded"; pr: ReviewDecline } => ({
  status: "loaded",
  pr: {
    orgLogin: "reviewflow",
    repoName: "reviewflow",
    number: 436,
    title,
    isClosed: state === "closed",
    state,
  },
});

const meta = {
  component: DeclineReviewDialogContent,
  parameters: {
    componentSubtitle: "Asks why a review is declined, from a row of the lists",
  },
  args: {
    title,
    visible: true,
    target: withState("requested-by-name"),
    onClose: fn(),
    onDecline: fn(() => Promise.resolve()),
    onOpenPullRequest: fn(),
  },
} satisfies Meta<typeof DeclineReviewDialogContent>;

export default meta;

type Story = StoryObj<typeof DeclineReviewDialogContent>;

const typeReason = async (reason: string): Promise<void> => {
  await userEvent.type(
    await screen.findByRole("textbox", { name: /Reason/ }),
    reason,
  );
};

const pressDecline = async (): Promise<void> => {
  await userEvent.click(
    await screen.findByRole("button", { name: "Decline review" }),
  );
};

export const RequestedStory: Story = {
  name: "DeclineReviewDialog Requested by name",
  play: async ({ args }) => {
    await typeReason(" I am away this week ");
    await expect(args.onDecline).not.toHaveBeenCalled();
    await pressDecline();
    await expect(args.onDecline).toHaveBeenCalledExactlyOnceWith(
      "I am away this week",
    );
  },
};

export const MissingReasonStory: Story = {
  name: "DeclineReviewDialog Missing reason",
  play: async ({ args }) => {
    await pressDecline();
    await expect(
      await screen.findByText("A reason is required."),
    ).toBeInTheDocument();
    await expect(args.onDecline).not.toHaveBeenCalled();
  },
};

export const PendingStory: Story = {
  name: "DeclineReviewDialog Declining, cannot be dismissed",
  args: { onDecline: fn(() => new Promise<void>(() => {})) },
  play: async ({ args }) => {
    await typeReason("I am away this week");
    await pressDecline();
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
  name: "DeclineReviewDialog Comment refused by github",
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
  play: async () => {
    await typeReason("I am away this week");
    await pressDecline();
    await expect(await screen.findByText(/issue is locked/)).toBeVisible();
  },
};

export const ReasonPostedStory: Story = {
  name: "DeclineReviewDialog Reason posted, request not removed",
  args: { target: withState("reason-posted") },
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Remove the request" }),
    );
    await expect(args.onDecline).toHaveBeenCalledExactlyOnceWith(null);
  },
};

export const NothingToDeclineStory: Story = {
  name: "DeclineReviewDialog Nothing to decline",
  args: { target: withState("requested-by-team") },
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Open the pull request" }),
    );
    await expect(args.onOpenPullRequest).toHaveBeenCalledOnce();
  },
};

export const LoadingStory: Story = {
  name: "DeclineReviewDialog Loading",
  args: { target: { status: "loading" } },
};

export const FailedStory: Story = {
  name: "DeclineReviewDialog Failed to load",
  args: {
    target: {
      status: "failed",
      error: new ResourcesServerError("NOT_FOUND", "Unknown pull request"),
    },
  },
};
