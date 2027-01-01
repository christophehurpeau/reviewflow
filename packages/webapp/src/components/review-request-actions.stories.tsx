import type { Meta, StoryObj } from "@storybook/react-native";
import { PressableListItem, Text, View } from "alouette";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ReviewRequestActions } from "#/components/review-request-actions.tsx";
import { Story } from "#storybook/Story.tsx";

const pullRequest = "reviewflow/reviewflow#412";

const succeeds = (): Promise<void> => Promise.resolve();

const fails = (): Promise<void> =>
  Promise.reject(new Error("You can not review your own pull request"));

const onPressRow = fn();

const meta = {
  component: ReviewRequestActions,
  parameters: {
    componentSubtitle: "What a row offers on a review asked from the viewer",
  },
  args: {
    pullRequest,
    action: "startReview",
    canDecline: true,
    onStartReview: fn(succeeds),
    onReviewChanges: fn(),
    onDecline: fn(),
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
        <ReviewRequestActions {...args} canDecline={false} />
      </Story.Section>
      <Story.Section title="asked again after having decided">
        <ReviewRequestActions {...args} action="reviewChanges" />
      </Story.Section>
      <Story.Section title="asked again through a team">
        <ReviewRequestActions
          {...args}
          action="reviewChanges"
          canDecline={false}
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
  play: async ({ args, canvasElement }) => {
    onPressRow.mockClear();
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
    await expect(args.onDecline).toHaveBeenCalledOnce();
    await expect(onPressRow).not.toHaveBeenCalled();
  },
};

export const StartingStory: StoryObj<typeof ReviewRequestActions> = {
  name: "ReviewRequestActions Starting, cannot be declined meanwhile",
  args: { onStartReview: fn(() => new Promise<void>(() => {})) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /^Start review/ }),
    );
    const decline = canvas.getByRole("button", { name: /^Decline/ });
    await waitFor(async () => {
      await expect(decline).toHaveAttribute("aria-disabled", "true");
    });
    decline.click();
    await expect(args.onDecline).not.toHaveBeenCalled();
  },
};
