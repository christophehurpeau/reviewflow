import { toPrReviewResultsSeries } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { PrReviewResultsChart } from "./PrReviewResultsChart.tsx";
import {
  buildReviewResults,
  daysOver90Days,
  weeksOver90Days,
} from "./statsFixtures.ts";

const meta = {
  component: PrReviewResultsChart,
  parameters: {
    componentSubtitle:
      "Shares of the merged pull requests, by what their reviews came to",
  },
  args: {
    series: toPrReviewResultsSeries(
      buildReviewResults(weeksOver90Days),
      weeksOver90Days,
    ),
    granularity: "week",
  },
} satisfies Meta<typeof PrReviewResultsChart>;

export default meta;

export const PreviewStory: StoryObj<typeof PrReviewResultsChart> = {
  name: "PrReviewResultsChart Preview",
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await step("each share is said, with how many times", async () => {
      await expect(
        canvas.getByRole("img", {
          name: "28% merged after changes were requested, 26 of 93 pull requests over 14 weeks, since week of Sep 7, 2026 (UTC)",
        }),
      ).toBeVisible();
      await expect(
        canvas.getByText("20 once, 5 twice, 1 more often"),
      ).toBeVisible();
    });

    await step("a bar tells its share and its period on hover", async () => {
      const [, secondBar] = canvas.getAllByTestId("pr-stats-bar");
      await userEvent.hover(secondBar!);
      await expect(
        await page.findByText("60%, 3 of 5, week of Sep 14, 2026"),
      ).toBeVisible();
    });
  },
};

export const VariantsStory: StoryObj<typeof PrReviewResultsChart> = {
  name: "PrReviewResultsChart Variants",
  render: (args) => (
    <Story>
      <Story.Section title="per week, 90 days">
        <PrReviewResultsChart {...args} />
      </Story.Section>
      <Story.Section title="per day, 90 days">
        <PrReviewResultsChart
          {...args}
          granularity="day"
          series={toPrReviewResultsSeries(
            buildReviewResults(daysOver90Days),
            daysOver90Days,
          )}
        />
      </Story.Section>
      <Story.Section title="nothing merged">
        <PrReviewResultsChart
          {...args}
          series={toPrReviewResultsSeries([], weeksOver90Days)}
        />
      </Story.Section>
      <Story.Section title="refreshing: the previous shares, kept in place">
        <PrReviewResultsChart {...args} refreshing />
      </Story.Section>
      <Story.Section title="not read yet">
        <PrReviewResultsChart {...args} series={undefined} />
      </Story.Section>
      <Story.Section title="read failed, nothing read before">
        <PrReviewResultsChart
          {...args}
          series={undefined}
          errorMessage="Could not load"
        />
      </Story.Section>
    </Story>
  ),
};
