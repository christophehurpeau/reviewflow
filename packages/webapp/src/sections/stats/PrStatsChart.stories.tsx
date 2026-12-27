import type { PrOutcome, PrStatsAccount } from "@reviewflow/modules";
import { toPrStatsSeries } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { PrStatsChart } from "./PrStatsChart.tsx";
import {
  buildMergedSeries,
  buildPoints,
  daysOver90Days,
  weeksOver12Months,
  weeksOver90Days,
} from "./statsFixtures.ts";

const weeklySeries = buildMergedSeries(weeksOver90Days);

const buildAccount = (id: number, login: string): PrStatsAccount => ({
  id,
  login,
  paidEnabled: true,
  isOrg: true,
});
const reviewflow = buildAccount(2, "reviewflow");
const octoOrg = buildAccount(3, "octo-org");

/** six accounts, each merging less than the one before */
const manyAccounts = [
  reviewflow,
  octoOrg,
  buildAccount(4, "octo-tools"),
  buildAccount(5, "octo-docs"),
  buildAccount(6, "octo-labs"),
  buildAccount(7, "octo-archive"),
];
const manyAccountsSeries = toPrStatsSeries(
  buildPoints(weeksOver90Days).map((point) => ({
    ...point,
    merged: 21,
    mergedByAccount: { 2: 6, 3: 5, 4: 4, 5: 3, 6: 2, 7: 1 },
  })),
  { view: "merged", outcomes: ["merged"], ...weeksOver90Days },
);

const buildOpenedSeries = (outcomes: PrOutcome[]) =>
  toPrStatsSeries(buildPoints(weeksOver90Days), {
    view: "opened",
    outcomes,
    ...weeksOver90Days,
  });

const meta = {
  component: PrStatsChart,
  parameters: {
    componentSubtitle: "Pull requests counted per week or per day, as bars",
  },
  args: {
    series: weeklySeries,
    outcomes: ["merged"],
    granularity: "week",
    totalLabel: "pull requests merged",
    emptyTitle: "No pull request merged",
  },
} satisfies Meta<typeof PrStatsChart>;

export default meta;

export const PreviewStory: StoryObj<typeof PrStatsChart> = {
  name: "PrStatsChart Preview",
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("the plot is named with its total", async () => {
      await expect(
        canvas.getByRole("img", {
          name: "93 pull requests merged over 14 weeks, since week of Sep 7, 2026 (UTC)",
        }),
      ).toBeVisible();
    });

    await step("a bar tells its count and its period on hover", async () => {
      const bars = canvas.getAllByTestId("pr-stats-bar");
      await expect(bars).toHaveLength(14);
      await userEvent.hover(bars[1]!);
      await expect(
        await within(canvasElement.ownerDocument.body).findByText(
          "9 merged, week of Sep 14, 2026",
        ),
      ).toBeVisible();
    });
  },
};

export const VariantsStory: StoryObj<typeof PrStatsChart> = {
  name: "PrStatsChart Variants",
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const stacked = canvas.getByRole("img", {
      name: "125 pull requests opened over 14 weeks, since week of Sep 7, 2026 (UTC): 93 merged, 13 closed, 19 open",
    });

    await step("the legend counts each outcome", async () => {
      const card = stacked.parentElement!;
      await expect(within(card).getByText("93")).toBeVisible();
      await expect(within(card).getByText("13")).toBeVisible();
      await expect(within(card).getByText("19")).toBeVisible();
    });

    await step("a bar split by account names its total and each", async () => {
      const split = canvas.getByRole("img", {
        name: "93 pull requests merged over 14 weeks, since week of Sep 7, 2026 (UTC): 62 in reviewflow, 31 in octo-org",
      });
      const [, secondBar] = within(split).getAllByTestId("pr-stats-bar");
      await userEvent.hover(secondBar!);
      await expect(
        await within(canvasElement.ownerDocument.body).findByText(
          "9 merged: 6 in reviewflow, 3 in octo-org, week of Sep 14, 2026",
        ),
      ).toBeVisible();
    });

    await step("a stacked bar names each of its counts on hover", async () => {
      const [, secondBar] = within(stacked).getAllByTestId("pr-stats-bar");
      await userEvent.hover(secondBar!);
      await expect(
        await within(canvasElement.ownerDocument.body).findByText(
          "9 merged, 1 closed, 1 open, week of Sep 14, 2026",
        ),
      ).toBeVisible();
    });
  },
  render: (args) => (
    <Story>
      <Story.Section title="per week, 90 days">
        <PrStatsChart {...args} />
      </Story.Section>
      <Story.Section title="per day, 90 days: no bar on weekends">
        <PrStatsChart
          {...args}
          granularity="day"
          series={buildMergedSeries(daysOver90Days)}
        />
      </Story.Section>
      <Story.Section title="per week, 12 months">
        <PrStatsChart {...args} series={buildMergedSeries(weeksOver12Months)} />
      </Story.Section>
      <Story.Section title="a single pull request">
        <PrStatsChart
          {...args}
          series={toPrStatsSeries(
            [
              {
                start: "2026-11-02",
                merged: 1,
                mergedByAccount: { 2: 1 },
                closed: 0,
                opened: { merged: 1, closed: 0, open: 0 },
              },
            ],
            { view: "merged", outcomes: ["merged"], ...weeksOver90Days },
          )}
        />
      </Story.Section>
      <Story.Section title="thousands">
        <PrStatsChart
          {...args}
          series={buildMergedSeries(weeksOver90Days, 240)}
        />
      </Story.Section>
      <Story.Section title="tens of thousands: the axis is compact">
        <PrStatsChart
          {...args}
          series={buildMergedSeries(weeksOver90Days, 2400)}
        />
      </Story.Section>
      <Story.Section title="merged across accounts, stacked by account">
        <PrStatsChart {...args} accounts={[reviewflow, octoOrg]} />
      </Story.Section>
      <Story.Section title="merged across six accounts: the smallest ones together">
        <PrStatsChart
          {...args}
          accounts={manyAccounts}
          series={manyAccountsSeries}
        />
      </Story.Section>
      <Story.Section title="opened, stacked by outcome">
        <PrStatsChart
          {...args}
          outcomes={["merged", "closed", "open"]}
          totalLabel="pull requests opened"
          emptyTitle="No pull request opened"
          series={buildOpenedSeries(["merged", "closed", "open"])}
        />
      </Story.Section>
      <Story.Section title="opened, two outcomes: the others keep their color and their place">
        <PrStatsChart
          {...args}
          outcomes={["merged", "open"]}
          totalLabel="pull requests opened, merged or still open"
          emptyTitle="No pull request with the outcomes selected"
          series={buildOpenedSeries(["merged", "open"])}
        />
      </Story.Section>
      <Story.Section title="opened, one outcome: no legend">
        <PrStatsChart
          {...args}
          outcomes={["closed"]}
          totalLabel="pull requests opened, closed"
          emptyTitle="No pull request with the outcomes selected"
          series={buildOpenedSeries(["closed"])}
        />
      </Story.Section>
      <Story.Section title="opened, no outcome selected">
        <PrStatsChart
          {...args}
          outcomes={[]}
          totalLabel="pull requests opened"
          emptyTitle="No outcome selected"
          series={buildOpenedSeries([])}
        />
      </Story.Section>
      <Story.Section title="refreshing: the previous series, kept in place">
        <PrStatsChart {...args} refreshing />
      </Story.Section>
      <Story.Section title="not read yet">
        <PrStatsChart {...args} series={undefined} />
      </Story.Section>
      <Story.Section title="nothing counted">
        <PrStatsChart
          {...args}
          series={buildMergedSeries(weeksOver90Days, 0)}
        />
      </Story.Section>
      <Story.Section title="no period">
        <PrStatsChart {...args} series={[]} />
      </Story.Section>
      <Story.Section title="read failed, nothing read before">
        <PrStatsChart
          {...args}
          series={undefined}
          errorMessage="Could not load"
        />
      </Story.Section>
      <Story.Section title="read failed, over the last series read">
        <PrStatsChart {...args} errorMessage="Could not load" />
      </Story.Section>
    </Story>
  ),
};
