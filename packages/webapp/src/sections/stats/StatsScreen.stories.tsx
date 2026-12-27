import type {
  OrgSummary,
  PrStatsDisplay,
  PrStatsFilters,
  UserSummary,
} from "@reviewflow/modules";
import {
  defaultPrStatsDisplay,
  defaultPrStatsFilters,
} from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import type { StatsReads } from "./StatsScreen.tsx";
import { StatsScreen } from "./StatsScreen.tsx";
import {
  buildCycleTimes,
  buildPoints,
  buildReviewResults,
  buildTeamReviewLoad,
  daysOver90Days,
  failed,
  loaded,
  loading,
  today,
  waitingPrs,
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
  fullName: `reviewflow/${name}`,
  emoji: "",
  accountLogin: "reviewflow",
  archived: false,
});

const teamFilters: PrStatsFilters = {
  ...defaultPrStatsFilters,
  scope: "team",
  team: "frontend",
};

/** the other views are not read */
const readsOf = (reads: Partial<StatsReads>): StatsReads => ({
  stats: { resource: loading(), periods: undefined },
  cycleTimes: { resource: loading(), periods: undefined },
  reviewResults: { resource: loading(), periods: undefined },
  reviewLoad: { resource: loading(), periods: undefined },
  waitingPrs: loading(),
  ...reads,
});

const meta = {
  component: StatsScreen,
  parameters: {
    componentSubtitle: "Pull requests merged over time",
  },
  args: {
    me: loaded(me),
    orgs: loaded([buildOrg(2, "reviewflow"), buildOrg(3, "octo-org")]),
    accountLogin: "reviewflow",
    filters: defaultPrStatsFilters,
    display: defaultPrStatsDisplay,
    teams: loaded(teams),
    repositories: loaded([
      buildRepository(100, "api"),
      buildRepository(101, "reviewflow"),
      buildRepository(102, "web"),
    ]),
    calendars: loaded([{ accountId: 2, publicHolidaysOf: "France" }]),
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver90Days)),
        periods: weeksOver90Days,
      },
    }),
    now: today,
    onSelectAccountLogin: fn(),
    onFiltersChange: fn(),
    onDisplayChange: fn(),
    onSelectPr: fn(),
  },
} satisfies Meta<typeof StatsScreen>;

export default meta;

export const LoadingStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Loading",
  args: {
    reads: readsOf({ stats: { resource: loading(), periods: undefined } }),
  },
};

export const EmptyStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Empty",
  args: {
    reads: readsOf({
      stats: { resource: loaded([]), periods: weeksOver90Days },
    }),
  },
};

export const ReadFailedStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Read failed",
  args: {
    reads: readsOf({ stats: { resource: failed(), periods: undefined } }),
  },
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
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver90Days, 4)),
        periods: weeksOver90Days,
      },
    }),
  },
};

export const EveryoneStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Everyone, bots included",
  args: {
    filters: { ...defaultPrStatsFilters, scope: "account", includeBots: true },
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver90Days, 12)),
        periods: weeksOver90Days,
      },
    }),
  },
};

export const PerWeekStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Per week, 12 months",
  args: {
    filters: { ...teamFilters, range: "12m" },
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver12Months, 4)),
        periods: weeksOver12Months,
      },
    }),
  },
};

export const PerDayStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Per day",
  args: {
    filters: { ...teamFilters, granularity: "day" },
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(daysOver90Days)),
        periods: daysOver90Days,
      },
    }),
  },
};

export const NotEnabledStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Account not enabled",
  args: {
    accountLogin: "ada",
    teams: loading(),
    repositories: loading(),
    reads: readsOf({}),
  },
};

export const OpenedStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Opened, every outcome",
  args: {
    filters: teamFilters,
    display: { view: "opened", outcomes: ["merged", "closed", "open"] },
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver90Days, 4)),
        periods: weeksOver90Days,
      },
    }),
  },
};

export const OpenedOneOutcomeStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Opened, one outcome",
  args: {
    filters: teamFilters,
    display: { view: "opened", outcomes: ["open"] },
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver90Days, 4)),
        periods: weeksOver90Days,
      },
    }),
  },
};

export const OpenedNoOutcomeStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Opened, no outcome selected",
  args: {
    filters: teamFilters,
    display: { view: "opened", outcomes: [] },
    reads: readsOf({
      stats: {
        resource: loaded(buildPoints(weeksOver90Days, 4)),
        periods: weeksOver90Days,
      },
    }),
  },
};

const cycleDisplay: PrStatsDisplay = {
  ...defaultPrStatsDisplay,
  view: "cycle",
};

export const CycleTimeStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Cycle time",
  args: {
    filters: teamFilters,
    display: cycleDisplay,
    reads: readsOf({
      cycleTimes: {
        resource: loaded(buildCycleTimes(weeksOver90Days)),
        periods: weeksOver90Days,
      },
    }),
  },
};

export const CycleTimeLoadingStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Cycle time, loading",
  args: { filters: teamFilters, display: cycleDisplay, reads: readsOf({}) },
};

export const WaitingStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Waiting now",
  args: {
    filters: teamFilters,
    display: { ...defaultPrStatsDisplay, view: "waiting" },
    reads: readsOf({ waitingPrs: loaded([waitingPrs]) }),
  },
};

export const ReviewLoadStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Review load of a team",
  args: {
    filters: teamFilters,
    display: { ...defaultPrStatsDisplay, view: "load" },
    reads: readsOf({
      reviewLoad: {
        resource: loaded([buildTeamReviewLoad(weeksOver90Days)]),
        periods: weeksOver90Days,
      },
    }),
  },
};

export const ReviewResultsStory: StoryObj<typeof StatsScreen> = {
  name: "StatsScreen Review results",
  args: {
    filters: teamFilters,
    display: { ...defaultPrStatsDisplay, view: "results" },
    reads: readsOf({
      reviewResults: {
        resource: loaded(buildReviewResults(weeksOver90Days)),
        periods: weeksOver90Days,
      },
    }),
  },
};
