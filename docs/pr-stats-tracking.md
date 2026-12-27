# Pull request stats: plan and tracking

Goal: a signed-in user sees pull request stats per week or per day, updated
live, for themselves, for a team, or for a whole org, across all repositories
or a chosen set, over up to a year. First the pull requests merged over time;
then the pull requests opened over time, filtered by what became of them
(merged, closed, still open). Read from `prs`, which webhooks already keep up to
date: no new collection, no GitHub call.

Reviewed against `2802f713` (2026-12-10). Status: **accepted** (2026-12-10): every decision is taken as recommended.

Legend: `[ ]` todo, `[~]` in progress, `[x]` done, `[-]` dropped (say why). One lot = one PR.

## Status

| Lot | Title                                                     | Depends on | Status      |
| --- | --------------------------------------------------------- | ---------- | ----------- |
| L1  | `prs`: stored weeks, stats indexes, archive, retention    | none       | done        |
| L2  | Stats pipeline and live service (me, team, org)           | L1         | done        |
| L3  | Webapp: stats screen, merged over time                    | L2         | done        |
| L4  | Webapp: opened over time, by outcome                      | L3         | done        |
| L5  | Prod: backfill the weeks, measure, delete old branches    | L1         | todo        |
| L6  | Weekly rollup collection                                  | L2         | conditional |
| L7  | Cycle time: to first review, approval and merge           | L4         | done        |
| L8  | Prod: backfill the review dates                           | L7, L5     | todo        |
| L9  | Working days, waiting now, sizes, review results and load | L7         | done        |

## What exists today

- **`feat/stats`** (local and origin, one WIP commit, 2022-08-29, based on the
  pre-monorepo `src/`): a `node-schedule` job at 4 AM listing every pull request
  of every repository of every org through the GitHub API, written to one
  `accountDailyStats` document per account and day. Daily, not live, costs API
  quota proportional to the number of repositories, and has two bugs (`return`
  instead of `continue` in the loops, the "closed" pass lists open pull
  requests). Nothing to reuse.
- **`feat/stats2`** (local only, one WIP commit, 2026-06-12): initializes
  `flowDates` in `editOpenedPR` when missing. `main` already does it through
  `getInitialFlowDatesFromPullRequest`. Nothing to reuse.
- **`prs`** (`packages/core/src/mongo.ts`) holds every fact the stats need:
  `flowDates.createdAt`, `isClosed`, `isMerged` (persisted since 2026-10-11 and
  backfilled on closed documents), `flowDates.closedAt`, `creator`, `account`,
  `repo`. It is exact by construction: one document per pull request, already
  written by the handlers.
- **Two things about its lifecycle touch the stats**: documents are deleted
  after 360 days without activity (at process start only), and all the pull
  requests of a repository are deleted when it is archived (D2, D5).
- **Teams**: `orgTeams` and `orgMembers.teams` mirror the GitHub teams, with an
  index on `{ "org.id": 1, "teams.id": 1 }`.
- **Live updates**: the bot writes `prs` through a liwi subscribe store, the
  store relay forwards the written keys to the webapp server, whose
  subscriptions push to the browser.

## Design

### Read `prs` with an aggregation, on a stored week

`statsService.queries.queryPrStats(params)` runs one pipeline on the webapp
server: `$match` on the scope, `$group` by period, counts per outcome.

What costs is not the size of the `prs` documents, which an index covers, but
computing a date per pull request inside `$group`. Measured on a local mongod
6.0.9 (Apple silicon; the prod CPU is several times slower), 125 000 documents
of 2.4 kB, 100 000 of them in one org of 100 users and 30 repositories over 12
months, 85 000 merged by people:

| Org-wide, merged per week, 12 months                      | Median    |
| --------------------------------------------------------- | --------- |
| index scan alone, nothing computed                        | 48 ms     |
| week computed by `$dateTrunc`, UTC                        | 369 ms    |
| week computed by `$dateTrunc`, `Europe/Paris`             | 488 ms    |
| **week stored on the document, grouped as a plain field** | **97 ms** |

With the stored week and the same index: 3 chosen repositories 9 ms, a team of
10 people 13 ms. One person over a year, on the index `prs` already has: 5 ms.
The cost follows the number of pull requests in scope; an org ten times
smaller costs about ten times less.

So each `prs` document stores the UTC week of its opening and of its end:

```ts
export interface ReviewflowPr {
  // ...
  /** UTC Monday of `flowDates.createdAt` and of `flowDates.closedAt`: what stats group by */
  statsOpenedWeek?: Date;
  statsEndedWeek?: Date;
}
```

- Per week (up to 12 months): group by the stored week.
- Per day (up to 90 days): range on the stored week, group by the UTC day
  computed from the real date. A quarter of the volume, so the computed date
  stays affordable.
- Days and weeks are both UTC, so the days of a week add up to that week (D3).
- Outcome of a pull request: `open` while not closed, `merged`, otherwise
  `closed`.

```ts
interface QueryPrStatsParams {
  accountId: number | null; // null: every account of the user, scope "me" only
  scope: "me" | "team" | "account";
  teamId?: number; // required when scope is "team"
  repoIds?: number[]; // none: every repository
  includeBots: boolean;
  granularity: "week" | "day";
  from: string; // clamped to 12 months (week) or 90 days (day)
}

interface PrStatsPoint {
  start: string; // YYYY-MM-DD, UTC: the Monday, or the day
  merged: number; // by merge date
  closed: number; // by closing date
  opened: Record<PrOutcome, number>; // by opening date
}
```

Two groups, one on the ending week and one on the opening week, merged into one
series. The client switches between the merged and opened views and filters
outcomes without a new query; scope, repositories, bots, granularity and range
are part of the query.

Indexes added to `prs`, both covering their pipeline:

| Index                                                                                                                                           | For             |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `{ "account.id": 1, statsEndedWeek: 1, "repo.id": 1, "creator.id": 1, "creator.type": 1, isMerged: 1, "flowDates.closedAt": 1 }`                | by ending date  |
| `{ "account.id": 1, statsOpenedWeek: 1, "repo.id": 1, "creator.id": 1, "creator.type": 1, isClosed: 1, isMerged: 1, "flowDates.createdAt": 1 }` | by opening date |

Their keys only change when a pull request is opened, closed or reopened, so
the many other writes to `prs` do not touch them. "Me" uses the existing
`{ "account.id": 1, "creator.id": 1 }`.

### Keeping the stored week true

The two week fields are copies of two dates, so it can drift if a handler writes a date
without it. One helper builds the `$set` (or `$unset`) of a flow date together
with its week, and every write of `flowDates.createdAt` or `flowDates.closedAt`
goes through it: the first insert (`getReviewflowPrContext`), `editOpenedPR`,
`closed.ts`, `reopened.ts`. A one-command backfill (an `updateMany` with a
pipeline, which does not touch `updated`) fills existing documents and repairs
any drift; it can be run again at any time.

### Live updates

The result of a pipeline is not a document a liwi subscription can follow, so
the query is a custom one, like `createScopedQuery`: it listens to the `prs`
store, and when a pull request of an account in scope changes, runs the
pipeline again and pushes the series as an `initial`, only if it differs from
the last one sent. `prs` changes at every check, comment and review, so runs
are throttled per subscription (one at most every 10 seconds, the last change
always served). Registered with spans, so the subscription slots apply unchanged.

### Who sees what

- Stats are a paid feature (D6): only accounts with `paidFeatures.enabled`. An
  explicit account that is not enabled is refused; "me" across accounts counts
  the enabled ones only. The flag is read at each read.
- Me: only the signed-in user's own pull requests; the user id never comes from
  the client.
- Team and org: any member of the org sees the totals of the org and of its
  teams. Nobody selects another person (D9).
- A team is its current members (`orgMembers` by `teams.id`), applied to the
  whole range (D8).
- A membership lost empties the result, as for `queryMyPrs`.

### Screen

`/stats`, in the authenticated layout, with an entry in the sidebar and the
phone navigation. One bar chart and the total of the period. Controls, all kept
in the url: account, scope (me, a team, everyone), repositories (several), week
or day, range (7 days, 30 days, 90 days, 6 months, 12 months), bots. Per day
stops at 90 days, and 7 days are per day only. Bars are plain views, no chart dependency.

Two views of the same result:

- **Merged** (L3): pull requests merged per period, by merge date. Across
  accounts, each bar is stacked by account: up to 4 have their color, the
  smallest ones are then stacked together.
- **Opened** (L4): pull requests opened per period, by opening date, each bar
  stacked by outcome; the outcome filter shows or hides merged, closed and
  still open.

## Decisions

| #   | Decision                                  | Options                                                                                     | Recommendation                                                                                                                                                                                                                                                                                                                    |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Whose pull request is it                  | creator / creator + assignees (what "Your PRs" uses)                                        | Creator only: a pull request counts once, so team and org totals are sums without double counting.                                                                                                                                                                                                                                |
| D2  | Retention                                 | `prs` as it is (360 days without activity) / raised to cover a full year / 24 months        | Raise the `prs` retention from 360 to 400 days so the 12-month view is complete to its first week. 24 months would double a collection of multi-kB documents: go through L6 instead if it is wanted.                                                                                                                              |
| D3  | Day and week boundary                     | UTC / the viewer's timezone                                                                 | UTC, ISO weeks. The viewer's timezone means a computed date per pull request, 5 times slower org-wide. A merge between midnight and 1 or 2 AM on a Monday in Paris lands in the previous week.                                                                                                                                    |
| D4  | Source of the stats                       | `prs` / a dedicated collection, one small document per pull request / counters              | `prs`: already exact, already live, no sync code and no backfill of facts. A dedicated collection measured no faster (the index hides the document size), and counters per repository, user and day hold about one pull request each.                                                                                             |
| D5  | Archived repository                       | drop its pull requests (today) / keep the closed ones                                       | Keep the closed ones, delete only the open ones: archiving a repository must not lower last quarter's totals. They then age out with the normal retention.                                                                                                                                                                        |
| D6  | Paid gate                                 | readable by everyone, live when paid / only for the accounts with the paid features enabled | Only for the accounts with the paid features enabled (decided by the user, 2026-12-10). The server refuses a not-enabled account and counts only the enabled ones when the scope spans several; the screen says which accounts are left out and how to enable them.                                                               |
| D7  | Bots (renovate)                           | always counted / excluded by default, with a switch                                         | Team and org views exclude them by default, a switch includes them: a bot would otherwise dominate the org chart.                                                                                                                                                                                                                 |
| D8  | Members of a team over time               | current members for the whole range / membership at the time of each pull request           | Current members: membership history is not stored. Someone who left the team leaves its past totals too.                                                                                                                                                                                                                          |
| D9  | Looking at someone else's stats           | allowed to org members / self, team and org only                                            | Self, team and org only. Nothing stored prevents it later.                                                                                                                                                                                                                                                                        |
| D10 | Pre-aggregated weekly collection          | from the start / when measured                                                              | When measured (L6). With the stored week, a year of an org of 100 000 pull requests is grouped in about 100 ms locally. The rollup is derived from `prs` and can be added without changing the service or the screen.                                                                                                             |
| D11 | Pull requests a cycle time is measured on | merged ones, by merge date / each step by its own date                                      | Merged ones, by merge date: the three steps describe the same pull requests, and a past period no longer moves. One still waiting for its review only shows once merged.                                                                                                                                                          |
| D12 | Mean or median                            | mean / median / percentiles                                                                 | Median: one pull request left open for months does not hide the others. Computed in node, `$median` being mongo 7.0 and approximate.                                                                                                                                                                                              |
| D13 | Where the time starts                     | opening / ready for review                                                                  | `flowDates.readyAt`, the last time it left draft or was reopened. A step reached before it (reviewed as a draft) has no known delay: the pull request is left out of that step, not counted as 0. Same for a review after the merge.                                                                                              |
| D14 | What a review and an approval are         | any / by a person, counted                                                                  | First review: by a person other than the author, a bot answering within minutes. Approval: since when a counted approval stands with no changes requested, so one dismissed then given again counts from the second. An approval of the bot counts, as everywhere in reviewflow.                                                  |
| D15 | Weekends, public holidays and nights      | elapsed time / days off left out / working hours                                            | Days off left out, whole, with a switch to count them (`days=all`). Which public holidays: an option of the account (`publicHolidays`, `FR` or `FR-57`), one calendar for everyone in it, in the time zone of the country. Without it, weekends only, in UTC. Nights count: working hours need a schedule per person, not stored. |
| D16 | What a stat of people is for              | ranking, goals / description                                                                | Description only. No name, no rank, no target line, no color for good or bad, no delay per reviewer: a number that becomes a target stops describing. The load view says it on screen.                                                                                                                                            |
| D17 | What one review is                        | every submission / one person on one pull request                                           | One person on one pull request, dated by their first submission: coming back, or splitting comments, does not count twice. Bots, `botUsers` and the author are left out.                                                                                                                                                          |
| D18 | How the load is shown                     | by person / spread without names                                                            | Without names (as D9): "2 of 9 members made half of the reviews" and one part per reviewer, only the reader's own told. The server sends no id. From 4 reviewers on, as fewer could be told apart. GitHub shows members who reviewed what: this keeps the screen from being about it, it is not a secret.                         |
| D19 | Listing pull requests of others           | to every member / to who can read them                                                      | Only those in repositories GitHub shows the reader, asked with their own token and kept 10 minutes. The others are counted, not listed: belonging to an org is not reading each of its private repositories.                                                                                                                      |
| D20 | Size of a pull request                    | files / lines added and deleted                                                             | Lines: up to 100, up to 500, over. Lockfiles and generated files count: which they are is not stored.                                                                                                                                                                                                                             |
| D21 | How many times it was sent back           | requests / commits changes were requested on                                                | Commits: two people requesting changes on the same one send it back once. GitHub forgets what a dismissed review asked for, so one dismissed does not count.                                                                                                                                                                      |

## L1: `prs`: stored weeks, stats indexes, archive, retention

- [x] `statsWeeks` on `ReviewflowPr`; `toUtcWeekStart(date)` in `core`, tested on a Sunday, a Monday at 00:00 UTC, a year boundary.
- [x] The helper that writes a flow date with its week, used by every write of `flowDates.createdAt` and `flowDates.closedAt` (insert, `editOpenedPR`, `closed.ts`, `reopened.ts`). `reopened.ts` unsets the ending week with the closing date. A grep for `flowDates.closedAt` and `createdAt` shows no write outside the helper; say so in the report.
- [x] The two stats indexes in `init()`.
- [x] `backfillPrStatsWeeks`: one `updateMany` with a pipeline through `store.collection`, leaving `updated` alone, run by a script whose dry run returns how many documents lack or disagree with their weeks. Idempotent.
- [x] D5: `setRepositoryArchived` deletes only the open pull requests of the repository. Update its comment and tests.
- [x] D2: retention raised to 400 days.
- [x] Tests on the real mongod: each handler leaves dates and weeks in agreement (open, close, reopen, merge); the backfill fills a document without weeks and fixes a wrong one; a second run changes nothing.

Done when: the tests pass, `pnpm tsc` is clean.

Done 2026-12-10. Outcome:

- Helpers in `packages/core/src/prs/statsWeeks.ts` (`toFlowDatesSet`, `toClosedAtSet`, `closedAtUnset`). Three more write sites than listed went through them: `convertedToDraft.ts`, `commentEditedOrDeleted.ts`, `refreshMergeable.ts`.
- An `edited` event brings the stats back in line after a missed webhook: `editOpenedPR.ts` stores `isMerged` with a closing it finds, and removes the closing date and its week from a pull request found open.
- Fixed in passing: `commentEditedOrDeleted.ts` spread the initial flow dates at the top level of the document when it had no `flowDates`. Prod may hold documents with stray top-level `createdAt`, `openedAt`, `readyAt`, `closedAt`.
- Backfill: `node scripts/backfill-pr-stats-weeks.ts [--write]` from `packages/reviewflow` (`@reviewflow/core` built), a dry run without `--write`; prints how many documents are outdated, or were updated. It loads the server's configuration (varlock) for its `MONGO_*` variables and only opens a connection. Needs mongod 5.0 or later (`$dateTrunc`).
- Until the backfill has run, a document closed after the deploy has `statsEndedWeek` without `statsOpenedWeek`: run it before L2 reaches prod.
- Existing documents hold `flowDates.closedAt: null`: pipelines test for a date, not for existence.
- A pull request first seen through a minimal payload has no `flowDates`, so no weeks, until a full event arrives.
- Left for L3: `RepositoryScreen.tsx` still says an archived repository is kept "without its pull requests".

## L2: Stats pipeline and live service (me, team, org)

- [x] `packages/modules/src/stats/`: `StatsService`, `QueryPrStatsParams`, `PrStatsPoint`, `PrOutcome`, and the pure helper, tested: `toPrStatsSeries(points, { view, outcomes, granularity, from, to })` returning a continuous series (zero for an empty period), each point carrying its count per outcome in the opened view.
- [x] `buildPrStatsPipelines(params, scope)` in `core`. Tests on the real mongod: each scope, the repository filter, bots in and out, week and day, a closed pull request whose `isMerged` is unknown counted as closed, the days of a week adding up to the week.
- [x] `explain` on each scope and granularity: no collection scan, no document fetch for the org-wide pipelines.
- [x] `packages/webapp-server/src/resources/statsService.ts`: resolves the scope (`requireAccounts`; team members from `orgMembers`; the team must belong to the account), clamps `from`, runs the pipelines, returns the custom live query (see Live updates). Registered in `resources/index.ts` with spans.
- [x] Tests: another account's pull requests never counted, a team of another org refused, scope "me" ignores any client-sent user, a membership lost empties a live subscription, a burst of changes triggers one run, an unchanged series is not pushed again, a change in another account triggers no run.
- [x] The team list the screen needs: reuse the query that feeds the team silence list if it fits, otherwise add one.
- [x] A benchmark script kept under `packages/core` that seeds a mongod and times the pipelines, so the table of this document can be reproduced.

Done when: the tests pass.

Settled 2026-12-10, before implementation:

- liwi query params only take scalars, dates and arrays: `scope` is a string and `teamId` its own param. `accountId: null` with another scope than "me", or "team" without `teamId`, is a `BAD_REQUEST`.
- Counting is proven in `core` on the real mongod (reading the stats for a resolved scope is a `core` function). The `webapp-server` project keeps its fake stores: its tests assert the scope the service resolves. No websocket check in this lot; it is seen when the screen runs (L3).
- Team list: a new `queryOrgTeams({ orgId })` on `OrgsService`, any member of the org. `orgTeams` is not a subscribe store, so the query answers once, without live update.
- The result needs merged and closed by ending date, so the ending-week pipeline cannot filter on `isMerged: true`: the lot may reorder the L1 index (`statsWeeks.ended` right after `account.id`, `isMerged` as a trailing key) as long as `explain` shows it covered, and reports the timing.
- A deletion relayed from the bot carries only a key: it reruns every stats subscription, bounded by the throttle.
- A team without member, or `repoIds: []`: no query, a series of zeros.
- Throttle: a run 1 second after the first change of a burst, then at most one every 10 seconds, never two at once, the last change always served. A membership change of the user reruns at once.

Done 2026-12-10. Outcome:

- The stored weeks moved to two top-level fields, `statsOpenedWeek` and `statsEndedWeek`: mongo cannot answer a `$group` on a dotted path from the index as fast, and the planning benchmark had measured a top-level field. The L1 files were updated with it; the backfill also removes a leftover nested `statsWeeks` and a week stored as `null`.
- `packages/core/scripts/bench-pr-stats.ts` (needs `@reviewflow/modules` built), in-memory mongod 7.0.37, 100 000 pull requests of one org over 12 months, both pipelines in parallel: org per week 162 ms (184 ms with bots), 3 repositories 18 ms, team of 10 people 20 ms, one person 3 ms, org per day over 90 days 115 ms. On mongod 6.0.9 the single org-wide pipelines measured about 200 ms each.
- The stats index is forced with a hint, except for a single creator: left alone, the planner picked an index that fetches every document of the account.
- Paid gate (D6): an explicit account without the paid features is `FORBIDDEN`; "me" across accounts counts the enabled ones; the flag is read at each read and a change wakes the subscription.
- Not covered by the document, decided in the lot: a team of another org or a deleted team is `NOT_FOUND`; `repoIds` is capped at 500; `includeBots` is ignored for "me" (bots are a filter of the team and org views); `from` is clamped again at each read; team members are read at each read, not watched.
- Pieces: `readPrStats` and `buildPrStatsPipelines` (`core/src/prs/prStats.ts`), `createComputedQuery` and `createThrottledRunner` (`webapp-server/src/resources/`), `toPrStatsSeries`, `clampPrStatsFrom` and the UTC period helpers (`modules/src/stats/`), `queryOrgTeams` on `OrgsService`.
- Left for L3: the client side of `statsService` and of `queryOrgTeams` in `ReviewflowServicesProvider.tsx`.

## L3: Webapp: stats screen, merged over time

Load the `storybook`, `dataviz` and relevant `alouette-*` skills first.

- [x] Route `(authenticated)/stats.tsx`, `sections/stats/StatsScreen.tsx`, `statsHref` in `app-chrome.tsx`, navigation entry in the sidebar and on the phone.
- [x] `PrStatsChart`: bars as views, a tooltip per bar (period and count), a text alternative carrying the total; states for loading, empty, and read error. Built to take stacked segments, used with one here.
- [x] Controls in the url (`account`, `scope`, `team`, `repo` repeated, `by`, `range`, `bots`); an unknown value falls back to the default instead of an empty screen. Team and repository choices need an account selected. Per day is unavailable above 90 days and says why.
- [x] The live-updates paused notice, as on the pull requests screen.
- [x] Paid gate (D6): a selected account that is not enabled shows `NotEnabledMessage` instead of the chart; across accounts, the chart counts the enabled ones and a line names the others, as `TokenReachList` does; no enabled account at all shows the message only. The navigation entry stays visible either way.
- [x] `RepositoryScreen.tsx`: an archived repository is now kept "without its open pull requests".
- [x] Stories: `Preview` and `Variants` for the chart, one story per case for the screen (loading, empty, me, a team, everyone, per week, per day).

Done when: `pnpm test` renders the stories, and merging a pull request on the test repository moves the current bar without a reload.

Done 2026-12-10, except the live check on the test repository, left to the user: the websocket path of `queryPrStats` has not been exercised end to end. Outcome:

- Url: `account`, `scope` (`me`, `team`, `account`), `team` (slug), `repo` repeated (name), `by`, `range`, `bots`. Defaults: my pull requests, per week, 90 days. Parsing and selection in `modules/src/stats/` (`prStatsFilters.ts`, `prStatsSelection.ts`, `prStatsChart.ts`).
- Repositories are picked in a modal and applied once, alouette having no multi-select menu. No search field in it yet.
- A not-enabled account shows `NotEnabledMessage` and the stats query is not opened.
- The chart has a hover tooltip per bar and an accessible name carrying the total; per-bar values are not reachable by keyboard or touch, and there is no table twin.
- The bar color borrowed an interactive hover token, the only existing one passing the dataviz check in both modes: L4 replaces it with chart colors of its own.
- Noticed: the "Nothing installed yet" block is now duplicated between the pull requests and stats sections; `PrsAccountFilter` is imported across sections.

## L4: Webapp: opened over time, by outcome

- [x] View switch (merged, opened) in the url (`view`), default merged.
- [x] Opened view: bars stacked by outcome, a legend, the outcome filter in the url (`outcome`, several values), the total following the filter. Outcome colors from the existing palette, told apart without relying on color alone.
- [x] Stories for the stacked chart and for the screen in the opened view (all outcomes, one outcome, none selected).

Done when: `pnpm test` renders the stories, and on the test repository a pull request opened then merged moves from the "open" to the "merged" segment of its opening week without a reload.

Done 2026-12-11, except the live check on the test repository, left to the user. Outcome:

- `view` and `outcome` are in the url and open no query. No outcome selected is written `outcome=none`.
- Chart colors are tokens of their own, not "from the existing palette" as written above: steps of the palette's scales declared in `build-theme.ts` and generated into `src/chart-palette.css` (merged `#0e853e`, closed `#f22939`, open `#228adf`), one value for light and dark, validated pair by pair with the dataviz validator. Merged against closed sits exactly on the validator's threshold: a hue change needs a new validation.
- `build:theme` was run in full afterwards: palette, logos and favicon come out unchanged.
- The outcome filter is a checkbox row above the chart, separate from the legend.

## L5: Prod

- [x] Deploy L1, run the weeks backfill script as a dry run, then with `--write`.
- [x] Count the closed documents without `flowDates.closedAt` or with `isMerged` unknown: they are what the first weeks of the chart may miss. Counted 2026-12-25, out of 8,968: 4 and 1, and 17 without any flow date. The real gap is the author: 4,707 documents have none, it was not stored before 2026-09-11. They are missing from the "me" and team scopes, and a bot's count as a person's.
- [ ] Run `node scripts/backfill-pr-facts.ts` from `packages/reviewflow` as a dry run, then with `--write`: it fills these from GitHub, weeks included, and closes the documents left open whose closing was missed.
- [ ] After L2: time the org-wide query over 12 months on the largest org, and compare one org and month against GitHub (`is:pr is:merged author:<login> merged:<month>`, `is:pr author:<login> created:<month>`).
- [ ] Delete `feat/stats` (local and origin) and `feat/stats2` (local).

## L6 (conditional): weekly rollup collection

Build only if L5's timing of the org-wide view is too slow to rerun on live
updates (suggested threshold: over 300 ms in prod), or if more than 12 months
of history is wanted.

- One document per repository, creator and UTC week: `merged`, `closed`,
  `opened` by outcome.
- Recomputed, never incremented: when a pull request is opened, closed or
  reopened, the cells it touches (its opening week and its ending week) are
  counted again from `prs` and written whole. A missed recompute is repaired by
  the next one.
- A cell older than the `prs` retention is frozen: `prs` no longer holds what
  it was counted from. That is also what lets the rollup keep 24 months.
- Read instead of `prs` for the per-week views; per day stays on `prs`.

## L7: Cycle time: to first review, approval and merge

The dates it needed were not all stored: `flowDates.approvedAt` was declared
and read, but nothing wrote it, and `reviewStartedAt` is the first review
_request_ seen, not the first review.

- [x] Bot: `flowDates.firstReviewedAt` (new) and `approvedAt`, computed by `toReviewDates` from GitHub's whole list of reviews at each review event, and when a pull request already reviewed is first stored.
- [x] Bot: `readyAt` is no longer set on a draft reopened, nor by an event received after the closing.
- [x] `readPrCycleTimes` in `core`, on a partial index of the merged pull requests (`prCycleTimesIndex`), without fetching a document.
- [x] `queryPrCycleTimes` on `StatsService`: same params, authorization, paid gate and live updates as `queryPrStats`. A query of its own, only open while the view is shown.
- [x] Webapp: a third view, `view=cycle`, one chart per step on its own axis.
- [x] `backfillPrReviewDates` and its script; the loop over the repositories is shared with `backfillPrFacts` (`backfillRepositories.ts`).

Done 2026-12-26, except the live check on the test repository. Outcome:

- An approved open pull request now shows "approved" and its date in the rows of the webapp, of the Slack home and of the app, instead of its opening date: they already read `approvedAt`.
- `firstReviewedAt` is added to the `flowDates` of the public api.
- `bench-pr-stats.ts` on 100 000 pull requests of one org over 12 months, on a loaded machine: 500 ms to 1 s for the org, 3 to 5 times the counts, 50 ms for 3 repositories, 60 to 80 ms for a team of 10, 5 to 15 ms for one person. Pushing raw dates or returning rows measured the same. L6 would not help here: a median cannot be added up.

## L8: Prod: review dates

- [ ] Run `node scripts/backfill-pr-facts.ts` first (L5): a pull request without its opening date is not looked at.
- [ ] Run `node scripts/backfill-pr-review-dates.ts` from `packages/reviewflow` as a dry run, then with `--write`. About one GraphQL request per 50 pull requests reviewed. Until then, the view only times the pull requests reviewed since the deploy.

## L9: Working days, waiting now, sizes, review results and load

The views are in three groups: volume (merged, opened), delays (cycle time,
waiting now), reviews (load, results).

- [x] Working days (D15): `packages/core/src/workingDays/`, on `date-holidays` (server only: 45 MB with its dependencies). The `publicHolidays` account option, edited in the webapp and in `reviewflow.json`.
- [x] Cycle time: a fourth step, from approval to merge, and the medians by size. Computed in node from `readMergedPrFacts`, an account's days off not being something mongo knows.
- [x] Waiting now: `queryWaitingPrs`, the open pull requests ready without a review by a person.
- [x] Results: `queryPrReviewResults`, the share merged without a review, without an approval, and after changes were requested.
- [x] Load: `queryReviewLoad`, on `reviews.reviewed[].firstSubmittedAt` and its index.
- [x] Bot: `sentBackCount`, and `type` and `firstSubmittedAt` on each entry of `reviews.reviewed`.
- [x] `backfillPrReviewDates` fills these three as well.

Done 2026-12-26, except the live check on the test repository. Outcome:

- `mergedPrFactsIndex` replaces the index of L7, which the start of either server drops.
- `bench-pr-stats.ts`, 100 000 pull requests of one org over 12 months: cycle time 1.1 s, load 0.7 s for the org; 0.1 s and 0.2 s for a team of 10. A review found by its date fetches its pull request: an index on an array covers no query. If it gets too slow, a collection of one document per review is the way.
- "Start review" posts a comment on GitHub: it counts as the review, from then.
- Until the backfill has run, a pull request reviewed before this version has no review to count, and reads as merged without one.

In prod: run the script of L8, whether or not it already ran.

## Out of scope, kept possible

- How long a reviewer takes to answer a request: left out on purpose (D16).
- Days a company closes, and a calendar per person or per team.

- Breakdown by repository within a team or org: another `$group` in the same pipeline.
- Closed-without-merge over time: already in the result, only the view is missing.
- The app and the public api (`docs/api.md`): a `GET` over the same pipeline.
