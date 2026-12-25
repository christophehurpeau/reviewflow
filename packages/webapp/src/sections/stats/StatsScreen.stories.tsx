import type {
  OrgSummary,
  PrStatsFilters,
  UserSummary,
} from "@reviewflow/modules";
import {
  defaultPrStatsDisplay,
  defaultPrStatsFilters,
} from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { StatsScreen } from "./StatsScreen.tsx";
import {
  buildPoints,
  daysOver90Days,
  failed,
  loaded,
  loading,
  weeksOver12Months,
  weeksOver90Days,
} from "./statsFixtures.ts";

const me: UserSummary = {
  _id: 1,
  login: "ada",
  installed: true,
  paidEnabled: false,
};

const buildOrg = (_id: number, login: string): OrgSummary => ({
  _id,
  login,
  status: "active",
  allowPersonalTokens: true,
  paidEnabled: true,
});

const teams = [
  { _id: 10, name: "Frontend", slug: "frontend" },
  { _id: 11, name: "Backend", slug: "backend" },
];

const buildRepository = (_id: number, name: string) => ({
  _id,
  name,
  fullName: `elax/${name}`,
  emoji: "",
  accountLogin: "elax",
  archived: false,
});

const teamFilters: PrStatsFilters = {
  ...defaultPrStatsFilters,
  scope: "team",
  team: "frontend",
};

const meta = {
  component: StatsScreen,
  parameters: {
    componentSubtitle: "Pull requests merged over time",
  },
  args: {
    me: loaded(me),
    orgs: loaded([buildOrg(2, "elax"), buildOrg(3, "reviewflow")]),
    accountLogin: "elax",
    filters: defaultPrStatsFilters,
    display: defaultPrStatsDisplay,
    teams: loaded(teams),
    repositories: loaded([
      buildRepository(100, "api"),
      buildRepository(101, "reviewflow"),
      buildRepository(102, "web"),
    ]),
    stats: loaded(buildPoints(weeksOver90Days)),
    periods: weeksOver90Days,
    onSelectAccountLogin: fn(),
    onFiltersChange: fn(),
    onDisplayChange: fn(),
  },
} satisfies Meta<typeof StatsScreen>;

export default meta;

export const LoadingStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Loading",
  args: { stats: loading(), periods: undefined },
};

export const EmptyStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Empty",
  args: { stats: loaded([]) },
};

export const ReadFailedStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Read failed",
  args: { stats: failed(), periods: undefined },
};

export const MeStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Me, an account left out",
  args: {
    accountLogin: undefined,
    teams: loading(),
    repositories: loading(),
  },
};

export const TeamStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen A team",
  args: {
    filters: teamFilters,
    stats: loaded(buildPoints(weeksOver90Days, 4)),
  },
};

export const EveryoneStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Everyone, bots included",
  args: {
    filters: { ...defaultPrStatsFilters, scope: "account", includeBots: true },
    stats: loaded(buildPoints(weeksOver90Days, 12)),
  },
};

export const PerWeekStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Per week, 12 months",
  args: {
    filters: { ...teamFilters, range: "12m" },
    stats: loaded(buildPoints(weeksOver12Months, 4)),
    periods: weeksOver12Months,
  },
};

export const PerDayStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Per day",
  args: {
    filters: { ...teamFilters, granularity: "day" },
    stats: loaded(buildPoints(daysOver90Days)),
    periods: daysOver90Days,
  },
};

export const NotEnabledStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Account not enabled",
  args: {
    accountLogin: "ada",
    teams: loading(),
    repositories: loading(),
    stats: loading(),
    periods: undefined,
  },
};

export const OpenedStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Opened, every outcome",
  args: {
    filters: teamFilters,
    display: { view: "opened", outcomes: ["merged", "closed", "open"] },
    stats: loaded(buildPoints(weeksOver90Days, 4)),
  },
};

export const OpenedOneOutcomeStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Opened, one outcome",
  args: {
    filters: teamFilters,
    display: { view: "opened", outcomes: ["open"] },
    stats: loaded(buildPoints(weeksOver90Days, 4)),
  },
};

export const OpenedNoOutcomeStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Opened, no outcome selected",
  args: {
    filters: teamFilters,
    display: { view: "opened", outcomes: [] },
    stats: loaded(buildPoints(weeksOver90Days, 4)),
  },
};
