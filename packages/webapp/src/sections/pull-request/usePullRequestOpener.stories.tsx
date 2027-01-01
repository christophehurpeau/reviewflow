import type { Meta, StoryObj } from "@storybook/react-native";
import { Button, View } from "alouette";
import type { ReactNode } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { pullRequestKey, queryClient } from "./pullRequestQueries.ts";
import { createPullRequestOpener } from "./usePullRequestOpener.ts";

const pr = { orgLogin: "reviewflow", repoName: "reviewflow", number: 440 };
const readKey = [
  ...pullRequestKey({ ownerRepo: "reviewflow/reviewflow", number: 440 }),
  "part",
  "detail",
];

const push = fn();

function Opener(): ReactNode {
  const { openReviewChanges } = createPullRequestOpener({
    push,
    place: "github",
  });
  return (
    <View className="items-start p-l">
      <Button
        text="Review changes"
        onPress={() => {
          openReviewChanges(pr);
        }}
      />
    </View>
  );
}

const meta = {
  title: "sections/pull-request/usePullRequestOpener",
  component: Opener,
  parameters: {
    componentSubtitle: "Opens a pull request where the user chose to",
  },
} satisfies Meta<typeof Opener>;

export default meta;

export const ReviewChangesStory: StoryObj<typeof Opener> = {
  name: "usePullRequestOpener Review changes, in the webapp whatever the choice",
  play: async ({ canvasElement }) => {
    push.mockClear();
    queryClient.setQueryData(readKey, "read before the last push");
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Review changes" }),
    );
    await expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/pr/[owner]/[repo]/[number]",
      params: {
        owner: "reviewflow",
        repo: "reviewflow",
        number: "440",
        tab: "review",
        scope: "since",
      },
    });
    await expect(queryClient.getQueryData(readKey)).toBeUndefined();
  },
};
