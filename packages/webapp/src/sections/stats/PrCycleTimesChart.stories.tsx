import type { PrCycleTimes } from "@reviewflow/modules";
import { toPrCycleTimesSeries } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { PrCycleTimesChart } from "./PrCycleTimesChart.tsx";
import {
  buildCycleTimes,
  daysOver90Days,
  weeksOver12Months,
  weeksOver90Days,
} from "./statsFixtures.ts";

const minuteMs = 60 * 1000;

const weeklySeries = toPrCycleTimesSeries(
  buildCycleTimes(weeksOver90Days),
  weeksOver90Days,
);

/** merged on its own approval, within the minute, by a bot */
const oneMergedAtOnce: PrCycleTimes[] = [
  { step: "firstReview", points: [], bySize: {} },
  {
    step: "approval",
    overall: { medianMs: 0, count: 1 },
    points: [{ start: "2026-11-02", medianMs: 0, count: 1 }],
    bySize: { small: { medianMs: 0, count: 1 } },
  },
  {
    step: "merge",
    overall: { medianMs: 12 * minuteMs, count: 1 },
    points: [{ start: "2026-11-02", medianMs: 12 * minuteMs, count: 1 }],
    bySize: { small: { medianMs: 12 * minuteMs, count: 1 } },
  },
  { step: "mergeAfterApproval", points: [], bySize: {} },
];

const meta = {
  component: PrCycleTimesChart,
  parameters: {
    componentSubtitle:
      "Median time merged pull requests took to reach each step",
  },
  args: { series: weeklySeries, granularity: "week" },
} satisfies Meta<typeof PrCycleTimesChart>;

export default meta;

export const PreviewStory: StoryObj<typeof PrCycleTimesChart> = {
  name: "PrCycleTimesChart Preview",
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await step("each step has its plot, named with its median", async () => {
      const names = canvas
        .getAllByRole("img")
        .map((plot) => plot.getAttribute("aria-label"));
      await expect(names).toEqual([
        "3h 30m from ready to first review, median of 93 merged pull requests over 14 weeks, since week of Sep 7, 2026 (UTC)",
        "14h from ready to approval, median of 93 merged pull requests over 14 weeks, since week of Sep 7, 2026 (UTC)",
        "1d 8h from ready to merge, median of 93 merged pull requests over 14 weeks, since week of Sep 7, 2026 (UTC)",
        "7h from approval to merge, median of 93 merged pull requests over 14 weeks, since week of Sep 7, 2026 (UTC)",
      ]);
    });

    await step("the sizes are compared in a table", async () => {
      const table = within(
        canvas.getByRole("table", { name: "Median times by lines changed" }),
      );
      const rowTexts = table
        .getAllByRole("row")
        .map((row) => [...row.children].map(({ textContent }) => textContent));
      await expect(rowTexts).toEqual([
        ["Lines changed", "≤ 100", "≤ 500", "> 500"],
        ["To first review", "1h 45m", "3h 30m", "10h 30m"],
        ["To approval", "7h", "14h", "1d 18h"],
        ["To merge", "15h 45m", "1d 8h", "3d 23h"],
        ["Approval to merge", "3h 30m", "7h", "21h"],
        ["Pull requests", "51", "30", "12"],
      ]);
    });

    await step("a bar tells its median and its period on hover", async () => {
      const [, secondBar] = canvas.getAllByTestId("pr-stats-bar");
      await userEvent.hover(secondBar!);
      await expect(
        await page.findByText(
          "6h, median of 2 pull requests, week of Sep 14, 2026",
        ),
      ).toBeVisible();
    });

    await step("a period where nothing merged says so", async () => {
      await userEvent.hover(canvas.getAllByTestId("pr-stats-bar")[4]!);
      await expect(
        await page.findByText("no pull request, week of Oct 5, 2026"),
      ).toBeVisible();
    });
  },
};

export const VariantsStory: StoryObj<typeof PrCycleTimesChart> = {
  name: "PrCycleTimesChart Variants",
  render: (args) => (
    <Story>
      <Story.Section title="per week, 90 days">
        <PrCycleTimesChart {...args} />
      </Story.Section>
      <Story.Section title="per day, 90 days">
        <PrCycleTimesChart
          {...args}
          granularity="day"
          series={toPrCycleTimesSeries(
            buildCycleTimes(daysOver90Days),
            daysOver90Days,
          )}
        />
      </Story.Section>
      <Story.Section title="per week, 12 months, weeks long">
        <PrCycleTimesChart
          {...args}
          series={toPrCycleTimesSeries(
            buildCycleTimes(weeksOver12Months, 10),
            weeksOver12Months,
          )}
        />
      </Story.Section>
      <Story.Section title="one pull request, never reviewed, approved at once">
        <PrCycleTimesChart
          {...args}
          series={toPrCycleTimesSeries(oneMergedAtOnce, weeksOver90Days)}
        />
      </Story.Section>
      <Story.Section title="refreshing: the previous series, kept in place">
        <PrCycleTimesChart {...args} refreshing />
      </Story.Section>
      <Story.Section title="not read yet">
        <PrCycleTimesChart {...args} series={undefined} />
      </Story.Section>
      <Story.Section title="nothing merged">
        <PrCycleTimesChart
          {...args}
          series={toPrCycleTimesSeries([], weeksOver90Days)}
        />
      </Story.Section>
      <Story.Section title="read failed, nothing read before">
        <PrCycleTimesChart
          {...args}
          series={undefined}
          errorMessage="Could not load"
        />
      </Story.Section>
      <Story.Section title="read failed, over the last series read">
        <PrCycleTimesChart {...args} errorMessage="Could not load" />
      </Story.Section>
    </Story>
  ),
};
