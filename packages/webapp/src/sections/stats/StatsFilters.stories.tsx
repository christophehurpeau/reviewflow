import {
  defaultPrStatsDisplay,
  defaultPrStatsFilters,
} from "@reviewflow/modules";
import type { PrStatsAccount } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { StatsFilters } from "./StatsFilters.tsx";

const reviewflow: PrStatsAccount = {
  id: 2,
  login: "reviewflow",
  paidEnabled: true,
  isOrg: true,
};
const ada: PrStatsAccount = {
  id: 1,
  login: "ada",
  paidEnabled: true,
  isOrg: false,
};
const teams = [
  { _id: 10, name: "Frontend", slug: "frontend" },
  { _id: 11, name: "Backend", slug: "backend" },
];
const repositories = ["api", "reviewflow", "web"];

const meta = {
  component: StatsFilters,
  parameters: {
    componentSubtitle: "What the stats count: over when, for whom, and where",
  },
  args: {
    accounts: [ada, reviewflow],
    account: reviewflow,
    enabled: true,
    filters: defaultPrStatsFilters,
    display: defaultPrStatsDisplay,
    teams,
    repositories,
    onSelectAccountLogin: fn(),
    onFiltersChange: fn(),
    onDisplayChange: fn(),
  },
} satisfies Meta<typeof StatsFilters>;

export default meta;

export const PreviewStory: StoryObj<typeof StatsFilters> = {
  name: "StatsFilters Preview",
  play: async ({ args, canvasElement, step }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await step("repositories are applied together", async () => {
      await userEvent.click(
        canvas.getByRole("button", { name: "Repositories: All" }),
      );
      const dialog = within(
        await page.findByRole("dialog", { name: "Repositories" }),
      );
      await userEvent.click(dialog.getByRole("option", { name: "api" }));
      await userEvent.type(dialog.getByRole("combobox"), "we");
      await expect(
        dialog.queryByRole("option", { name: "reviewflow" }),
      ).not.toBeInTheDocument();
      await userEvent.click(dialog.getByRole("option", { name: "web" }));
      await expect(args.onFiltersChange).not.toHaveBeenCalled();
      await userEvent.click(
        canvas.getByRole("button", { name: "Repositories: All" }),
      );
      await expect(args.onFiltersChange).toHaveBeenCalledWith({
        ...defaultPrStatsFilters,
        repos: ["api", "web"],
      });
    });

    await step(
      "the view is switched without touching the filters",
      async () => {
        await userEvent.click(canvas.getByRole("tab", { name: "Opened" }));
        await expect(args.onDisplayChange).toHaveBeenCalledWith({
          ...defaultPrStatsDisplay,
          view: "opened",
        });
        await userEvent.click(canvas.getByRole("tab", { name: "Delays" }));
        await expect(args.onDisplayChange).toHaveBeenLastCalledWith({
          ...defaultPrStatsDisplay,
          view: "cycle",
        });
        await expect(args.onFiltersChange).toHaveBeenCalledTimes(1);
      },
    );
  },
};

export const VariantsStory: StoryObj<typeof StatsFilters> = {
  name: "StatsFilters Variants",
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const [clearRepositories] = canvas.getAllByRole("button", {
      name: "Show all repositories",
    });
    await userEvent.click(clearRepositories!);
    await expect(args.onFiltersChange).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "team", repos: [] }),
    );

    await userEvent.click(
      canvas.getByRole("button", { name: "Bots: Included" }),
    );
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole(
        "menuitemradio",
        { name: "Excluded" },
      ),
    );
    await expect(args.onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: "team", includeBots: false }),
    );

    const authors = canvas.getAllByRole("button", {
      name: "Authors: My pull requests",
    });
    await expect(authors[0]).toBeDisabled();
    await expect(authors[1]).toBeEnabled();

    const [everyOutcome] = canvas.getAllByRole("checkbox", {
      name: "Closed",
    });
    await userEvent.click(everyOutcome!);
    await expect(args.onDisplayChange).toHaveBeenCalledWith({
      view: "opened",
      outcomes: ["merged", "open"],
    });
  },
  render: (args) => (
    <Story>
      <Story.Section title="no account selected: only the user's own, no repository">
        <StatsFilters
          {...args}
          account={undefined}
          teams={[]}
          repositories={[]}
        />
      </Story.Section>
      <Story.Section title="an only account: no account filter">
        <StatsFilters {...args} accounts={[reviewflow]} />
      </Story.Section>
      <Story.Section title="the user's own account: no team">
        <StatsFilters {...args} account={ada} teams={[]} />
      </Story.Section>
      <Story.Section title="a team, bots included, some repositories, per day">
        <StatsFilters
          {...args}
          filters={{
            scope: "team",
            team: "frontend",
            repos: ["api", "web"],
            granularity: "day",
            range: "30d",
            includeBots: true,
            workingDaysOnly: true,
          }}
        />
      </Story.Section>
      <Story.Section title="everyone, one repository">
        <StatsFilters
          {...args}
          filters={{
            ...defaultPrStatsFilters,
            scope: "account",
            repos: ["api"],
          }}
        />
      </Story.Section>
      <Story.Section title="7 days: per week is unavailable">
        <StatsFilters
          {...args}
          filters={{
            ...defaultPrStatsFilters,
            granularity: "day",
            range: "7d",
          }}
        />
      </Story.Section>
      <Story.Section title="over 90 days: per day is unavailable">
        <StatsFilters
          {...args}
          filters={{ ...defaultPrStatsFilters, range: "12m" }}
        />
      </Story.Section>
      <Story.Section title="opened view: the outcomes counted can be chosen">
        <StatsFilters
          {...args}
          display={{ view: "opened", outcomes: ["merged", "closed", "open"] }}
        />
      </Story.Section>
      <Story.Section title="opened view, one outcome">
        <StatsFilters
          {...args}
          display={{ view: "opened", outcomes: ["open"] }}
        />
      </Story.Section>
      <Story.Section title="opened view, no outcome">
        <StatsFilters {...args} display={{ view: "opened", outcomes: [] }} />
      </Story.Section>
      <Story.Section title="cycle time view: the days off can count">
        <StatsFilters
          {...args}
          display={{ ...defaultPrStatsDisplay, view: "cycle" }}
          filters={{ ...defaultPrStatsFilters, workingDaysOnly: false }}
        />
      </Story.Section>
      <Story.Section title="waiting now: neither a period nor a range">
        <StatsFilters
          {...args}
          display={{ ...defaultPrStatsDisplay, view: "waiting" }}
        />
      </Story.Section>
      <Story.Section title="review load: the scope is the reviewers', bots' pull requests a choice">
        <StatsFilters
          {...args}
          display={{ ...defaultPrStatsDisplay, view: "load" }}
        />
      </Story.Section>
      <Story.Section title="review results">
        <StatsFilters
          {...args}
          display={{ ...defaultPrStatsDisplay, view: "results" }}
        />
      </Story.Section>
      <Story.Section title="teams and repositories not read yet">
        <StatsFilters {...args} teams={[]} repositories={[]} />
      </Story.Section>
      <Story.Section title="account not enabled: only the account can be changed">
        <StatsFilters {...args} enabled={false} />
      </Story.Section>
      <Story.Section title="an only account, not enabled: nothing">
        <StatsFilters {...args} accounts={[reviewflow]} enabled={false} />
      </Story.Section>
    </Story>
  ),
};
