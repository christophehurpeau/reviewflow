import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { ReviewLoadChart } from "./ReviewLoadChart.tsx";
import {
  buildMyReviewLoad,
  buildTeamReviewLoad,
  daysOver90Days,
  weeksOver90Days,
} from "./statsFixtures.ts";

const teamLoad = buildTeamReviewLoad(weeksOver90Days);

const meta = {
  component: ReviewLoadChart,
  parameters: {
    componentSubtitle: "How much is reviewed, and how evenly, nobody named",
  },
  args: { load: teamLoad, periods: weeksOver90Days },
} satisfies Meta<typeof ReviewLoadChart>;

export default meta;

export const PreviewStory: StoryObj<typeof ReviewLoadChart> = {
  name: "ReviewLoadChart Preview",
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await step(
      "the spread is said, and named nobody but the user",
      async () => {
        await expect(
          canvas.getByRole("img", {
            name: "2 of 10 members made half of the reviews",
          }),
        ).toBeVisible();
        await expect(canvas.getByText("You, 18%")).toBeVisible();
        await expect(canvas.getByText("8 others, 82%")).toBeVisible();
      },
    );

    await step("only the user's part says whose it is", async () => {
      const parts = canvas.getAllByTestId("review-spread-part");
      await expect(parts).toHaveLength(9);
      await userEvent.hover(parts[0]!);
      await expect(await page.findByText("34 reviews, 34%")).toBeVisible();
      await userEvent.hover(parts[2]!);
      await expect(await page.findByText("You: 18 reviews, 18%")).toBeVisible();
    });
  },
};

export const VariantsStory: StoryObj<typeof ReviewLoadChart> = {
  name: "ReviewLoadChart Variants",
  render: (args) => (
    <Story>
      <Story.Section title="a team, the user among its reviewers">
        <ReviewLoadChart {...args} />
      </Story.Section>
      <Story.Section title="the user's own, against those received">
        <ReviewLoadChart {...args} load={buildMyReviewLoad(weeksOver90Days)} />
      </Story.Section>
      <Story.Section title="everyone, the user reviewed nothing, per day">
        <ReviewLoadChart
          {...args}
          periods={daysOver90Days}
          load={{
            ...buildTeamReviewLoad(daysOver90Days),
            scope: "account",
            reviewers: 4,
            spread: { counts: [40, 30, 20, 10] },
          }}
        />
      </Story.Section>
      <Story.Section title="too few reviewers to show the spread">
        <ReviewLoadChart
          {...args}
          load={{ ...teamLoad, reviewers: 3, spread: undefined }}
        />
      </Story.Section>
      <Story.Section title="nothing reviewed, some received">
        <ReviewLoadChart
          {...args}
          load={{
            scope: "me",
            reviews: 0,
            reviewers: 0,
            received: 4,
            points: [],
          }}
        />
      </Story.Section>
      <Story.Section title="nothing reviewed">
        <ReviewLoadChart {...args} load={undefined} />
      </Story.Section>
      <Story.Section title="refreshing: the previous load, kept in place">
        <ReviewLoadChart {...args} refreshing />
      </Story.Section>
      <Story.Section title="not read yet">
        <ReviewLoadChart {...args} load={undefined} periods={undefined} />
      </Story.Section>
      <Story.Section title="read failed, nothing read before">
        <ReviewLoadChart
          {...args}
          load={undefined}
          periods={undefined}
          errorMessage="Could not load"
        />
      </Story.Section>
    </Story>
  ),
};
