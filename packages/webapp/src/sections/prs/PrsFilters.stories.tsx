import type { PrFilters } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import type { ReactNode } from "react";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PrsFilters } from "#/sections/prs/PrsFilters.tsx";
import { Story } from "#storybook/Story.tsx";

const accounts = [
  { id: 1, login: "octo-org" },
  { id: 2, login: "reviewflow" },
];
const options = {
  repos: ["reviewflow/api", "octo-org/reviewflow"],
  authors: ["ada", "frank"],
  labels: [":green_heart: checks/fail", "cleanup"],
};

const meta = {
  component: PrsFilters,
  parameters: {
    componentSubtitle: "The open or closed view and what narrows its rows",
  },
  args: {
    accounts,
    selectedAccountLogin: undefined,
    state: "open",
    filters: {},
    options,
    onSelectAccountLogin: fn(),
    onStateChange: fn(),
    onFiltersChange: fn(),
  },
} satisfies Meta<typeof PrsFilters>;

export default meta;

export const PreviewStory: StoryObj<typeof PrsFilters> = {
  name: "PrsFilters Preview",
};

export const VariantsStory: StoryObj<typeof PrsFilters> = {
  name: "PrsFilters Variants",
  render: (args) => (
    <Story>
      <Story.Section title="a single account: no account filter">
        <PrsFilters {...args} accounts={[accounts[0]!]} />
      </Story.Section>
      <Story.Section title="closed">
        <PrsFilters {...args} state="closed" />
      </Story.Section>
      <Story.Section title="filters active: they can be cleared">
        <PrsFilters
          {...args}
          selectedAccountLogin="reviewflow"
          filters={{
            repo: "reviewflow/api",
            author: "ada",
            draft: "ready",
            checks: "failed",
            search: "retry",
            review: "approved",
            label: ":green_heart: checks/fail",
          }}
        />
      </Story.Section>
      <Story.Section title="nothing loaded yet">
        <PrsFilters
          {...args}
          options={{ repos: [], authors: [], labels: [] }}
        />
      </Story.Section>
    </Story>
  ),
};

const filtersAppliedAfterMs = 100;

/** Hands a change back some time after it was made, as the route does through its url. */
function FiltersInUrl(): ReactNode {
  const [filters, setFilters] = useState<PrFilters>({});

  return (
    <PrsFilters
      accounts={accounts}
      selectedAccountLogin={undefined}
      state="open"
      filters={filters}
      options={options}
      onSelectAccountLogin={fn()}
      onStateChange={fn()}
      onFiltersChange={(next) => {
        setTimeout(setFilters, filtersAppliedAfterMs, next);
      }}
    />
  );
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export const FiltersInUrlStory: StoryObj<typeof PrsFilters> = {
  name: "PrsFilters Handed back late, as from the url",
  render: () => (
    <Story>
      <FiltersInUrl />
    </Story>
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByLabelText<HTMLInputElement>(
      "Search pull requests",
    );

    await step(
      "the text typed stays while its filter is on its way",
      async () => {
        await userEvent.type(search, "retry");
        const shown = new Set<string>();
        const until = Date.now() + 300 + filtersAppliedAfterMs * 3;
        while (Date.now() < until) {
          shown.add(search.value);
          await wait(10);
        }
        await expect([...shown]).toEqual(["retry"]);
        await expect(search).toHaveFocus();
      },
    );

    await step("a change from outside still replaces the text", async () => {
      await userEvent.click(
        await canvas.findByRole("button", { name: "Clear" }),
      );
      await waitFor(async () => {
        await expect(search).toHaveValue("");
      });
    });
  },
};
