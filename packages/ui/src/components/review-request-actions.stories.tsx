import type { Meta, StoryObj } from "@storybook/react-native";
import { PressableListItem, Text, View } from "alouette";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import { ReviewRequestActions } from "./review-request-actions.tsx";

const pullRequest = "reviewflow/reviewflow#412";

const succeeds = (): Promise<void> => Promise.resolve();

const fails = (): Promise<void> =>
  Promise.reject(new Error("You can not review your own pull request"));

const onPressRow = fn();
const onDecline = fn();

const meta = {
  component: ReviewRequestActions,
  parameters: {
    componentSubtitle: "What a row offers on a review asked from the viewer",
  },
  args: {
    pullRequest,
    action: "startReview",
    decline: { onPress: onDecline },
    onStartReview: fn(succeeds),
    onReviewChanges: fn(),
  },
} satisfies Meta<typeof ReviewRequestActions>;

export default meta;

export const PreviewStory: StoryObj<typeof ReviewRequestActions> = {
  name: "ReviewRequestActions Preview",
};

export const VariantsStory: StoryObj<typeof ReviewRequestActions> = {
  name: "ReviewRequestActions Variants",
  render: (args) => (
    <Story>
      <Story.Section title="asked by name">
        <ReviewRequestActions {...args} />
      </Story.Section>
      <Story.Section title="asked through a team">
        <ReviewRequestActions {...args} decline={null} />
      </Story.Section>
      <Story.Section title="asked again after having decided">
        <ReviewRequestActions {...args} action="reviewChanges" />
      </Story.Section>
      <Story.Section title="asked again through a team">
        <ReviewRequestActions {...args} action="reviewChanges" decline={null} />
      </Story.Section>
      <Story.Section title="declined outside the app">
        <ReviewRequestActions
          {...args}
          decline={{
            href: "https://reviewflow.example.com/decline-review?prId=412",
          }}
        />
      </Story.Section>
      <Story.Section title="only started">
        <ReviewRequestActions {...args} action={null} />
      </Story.Section>
      {/* the row press must not fire, and the failure message stays flat */}
      <Story.Section title="in a row as wide as a phone's, start refused">
        <View role="list" className="w-[320px]">
          <PressableListItem
            role="listitem"
            actions={
              <ReviewRequestActions
                {...args}
                pullRequest="reviewflow/reviewflow#415"
                onStartReview={fails}
              />
            }
            onPress={onPressRow}
          >
            <Text className="font-body-bold">Fix flaky worker retry loop</Text>
          </PressableListItem>
        </View>
      </Story.Section>
    </Story>
  ),
  play: async ({ canvasElement }) => {
    onPressRow.mockClear();
    onDecline.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Start review on reviewflow/reviewflow#415",
      }),
    );
    await expect(
      await canvas.findByText("You can not review your own pull request"),
    ).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Decline review on reviewflow/reviewflow#415",
      }),
    );
    await expect(onDecline).toHaveBeenCalledOnce();
    await expect(onPressRow).not.toHaveBeenCalled();
  },
};

export const StartingStory: StoryObj<typeof ReviewRequestActions> = {
  name: "ReviewRequestActions Starting, cannot be declined meanwhile",
  args: { onStartReview: fn(() => new Promise<void>(() => {})) },
  play: async ({ canvasElement }) => {
    onDecline.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /^Start review/ }),
    );
    const decline = canvas.getByRole("button", { name: /^Decline/ });
    await waitFor(async () => {
      await expect(decline).toHaveAttribute("aria-disabled", "true");
    });
    decline.click();
    await expect(onDecline).not.toHaveBeenCalled();
  },
};
