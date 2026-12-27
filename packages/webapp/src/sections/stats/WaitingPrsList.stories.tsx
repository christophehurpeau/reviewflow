import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { WaitingPrsList } from "./WaitingPrsList.tsx";
import { noWaitingPrs, today, waitingPrs } from "./statsFixtures.ts";

const meta = {
  component: WaitingPrsList,
  parameters: {
    componentSubtitle:
      "Open pull requests nobody started to review, the longest waiting first",
  },
  args: {
    waiting: waitingPrs,
    isRead: true,
    now: today,
    currentUserLogin: "ada",
    onSelectPr: fn(),
  },
} satisfies Meta<typeof WaitingPrsList>;

export default meta;

export const PreviewStory: StoryObj<typeof WaitingPrsList> = {
  name: "WaitingPrsList Preview",
  play: async ({ args, canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("a wait leaves out the days off", async () => {
      await expect(canvas.getByText("Waiting for 7d 5h")).toBeVisible();
      await expect(canvas.getByText("Waiting for 4h 48m")).toBeVisible();
    });

    await step("what the user cannot read is counted, not listed", async () => {
      await expect(
        canvas.getByText("2 are in repositories GitHub does not show you."),
      ).toBeVisible();
    });

    await step("a row opens its pull request", async () => {
      await userEvent.click(
        canvas.getByRole("listitem", { name: /reviewflow\/api#412/ }),
      );
      await expect(args.onSelectPr).toHaveBeenCalledWith(
        expect.objectContaining({ number: 412 }),
      );
    });
  },
};

export const VariantsStory: StoryObj<typeof WaitingPrsList> = {
  name: "WaitingPrsList Variants",
  render: (args) => (
    <Story>
      <Story.Section title="some, two of them not readable">
        <WaitingPrsList {...args} />
      </Story.Section>
      <Story.Section title="more than listed">
        <WaitingPrsList
          {...args}
          waiting={{ ...waitingPrs, total: 121, notReadable: 1 }}
        />
      </Story.Section>
      <Story.Section title="none">
        <WaitingPrsList {...args} waiting={noWaitingPrs} />
      </Story.Section>
      <Story.Section title="refreshing: the previous list, kept in place">
        <WaitingPrsList {...args} refreshing />
      </Story.Section>
      <Story.Section title="not read yet">
        <WaitingPrsList {...args} waiting={undefined} isRead={false} />
      </Story.Section>
      <Story.Section title="read failed, nothing read before">
        <WaitingPrsList
          {...args}
          waiting={undefined}
          isRead={false}
          errorMessage="Could not check on github which repositories you can read"
        />
      </Story.Section>
    </Story>
  ),
};
