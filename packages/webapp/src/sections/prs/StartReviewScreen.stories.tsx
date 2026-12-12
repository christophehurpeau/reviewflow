import type { Meta, StoryObj } from "@storybook/react-native";
import { ResourcesServerError } from "liwi-resources-client";
import { fn } from "storybook/test";
import { StartReviewScreen } from "./StartReviewScreen.tsx";

const pr = {
  orgLogin: "reviewflow",
  repoName: "reviewflow",
  number: 412,
  title: "feat(webapp): confirm before starting a review",
  isClosed: false,
};

const meta = {
  component: StartReviewScreen,
  parameters: {
    componentSubtitle:
      "Names the pull request, starts the review on press, then leaves for github",
  },
  args: { onStartReview: fn(() => Promise.resolve()) },
} satisfies Meta<typeof StartReviewScreen>;

export default meta;

export const LoadingStory: StoryObj<typeof StartReviewScreen> = {
  name: "StartReviewScreen Loading",
  args: { target: { status: "loading" } },
};

export const LoadedStory: StoryObj<typeof StartReviewScreen> = {
  name: "StartReviewScreen Loaded",
  args: { target: { status: "loaded", pr } },
};

export const ClosedStory: StoryObj<typeof StartReviewScreen> = {
  name: "StartReviewScreen Closed pull request",
  args: { target: { status: "loaded", pr: { ...pr, isClosed: true } } },
};

export const RefusedByGithubStory: StoryObj<typeof StartReviewScreen> = {
  name: "StartReviewScreen Refused by github",
  args: {
    target: { status: "loaded", pr },
    onStartReview: fn(() =>
      Promise.reject(
        new ResourcesServerError(
          "BAD_REQUEST",
          "Can not approve your own pull request",
        ),
      ),
    ),
  },
};

export const NotAMemberStory: StoryObj<typeof StartReviewScreen> = {
  name: "StartReviewScreen Not a member",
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

export const MissingPrIdStory: StoryObj<typeof StartReviewScreen> = {
  name: "StartReviewScreen Missing pull request",
  args: {
    target: {
      status: "failed",
      error: new Error("This link carries no pull request"),
    },
  },
};
