# CLAUDE.md

## What this monorepo is

Reviewflow is an open source GitHub bot that improves the pull request flow from
opening to merging: it rewrites the PR body with a status checklist, applies
labels, enforces commit/title conventions, tracks reviews and checks, automerges,
and notifies reviewers and authors over Slack (including DMs, whose settings live
under the `dm/` folders). A companion webapp lets a user configure their account
and follow their pull requests. A separate local app, run on the reviewer's
machine, reviews a pull request end to end (conversation, checks, commits,
diff) over the reviewer's own `gh` login.

pnpm workspaces, TypeScript everywhere, ESM only. See [README.md](README.md) for
the architecture (two node processes on one mongo db, the internal api, the
reverse proxy) and for deployment.

## Packages

| Package                                          | Kind          | Role                                                                                                   |
| ------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------ |
| [packages/reviewflow](packages/reviewflow)       | node server   | The bot: GitHub webhook handlers, the Slack home worker, and the loopback-only internal api            |
| [packages/webapp-server](packages/webapp-server) | node server   | Serves the webapp, the GitHub/Slack oauth flows, and the resources websocket                           |
| [packages/webapp](packages/webapp)               | universal app | File-routed app to configure reviewflow (org, repositories, settings, user) and follow pull requests   |
| [packages/core](packages/core)                   | shared lib    | Mongo stores and models, per-account configs (labels, review groups, rules), shared by the two servers |
| [packages/modules](packages/modules)             | shared lib    | Types and resource/service contracts shared by the servers and the webapp                              |
| [packages/app](packages/app)                     | local server  | `npx @reviewflow/app`: loopback-only server, GitHub through the `gh` token, diffs from local checkouts |
| [packages/app-expo](packages/app-expo)           | local app     | Expo client of the app opening any pull request to review it; the board when connected to reviewflow   |
| [packages/desktop](packages/desktop)             | local app     | Electron app around `app` and the `app-expo` export ([docs/desktop.md](docs/desktop.md))               |
| [packages/sdk](packages/sdk)                     | shared lib    | Pull request model, GitHub layer, git diff and reading order, reviewflow api client                    |
| [packages/ui](packages/ui)                       | shared lib    | React Native pull request screens of the app and the webapp, as sources                                |

`core` is node-only; `modules` builds for both node and browser, which is why
anything the webapp needs must live there and not in `core`.

The account options (`AccountOptions` in `modules`) are stored per account
(`accountOptions` store), edited in the webapp by the account's owners, and
optionally synced both ways with `reviewflow.json` in a private repository of
the account. The bot is their only writer: there are no code configs any more.
A save names the version it was edited from (`basedOn`) and is refused with a
409 once the options changed since, from another form or the repository.
Each option is documented once, in `modules`' `accountOptionsDocs.ts`: the
webapp's labels and descriptions read it, and `pnpm --filter
@reviewflow/modules run build:docs` generates from it
[docs/account-options.md](docs/account-options.md) and the JSON Schema
`packages/webapp/public/reviewflow.schema.json`, served by the webapp and named
by the `$schema` the bot writes in `reviewflow.json`. Both generated, committed
and never edited by hand; a test fails when they are stale.
Repositories, teams and GitHub
accounts in the options are stored by id, the name for display only; options
that target repositories or checks by name take name patterns
(`matchesNamePattern`: `*` for any characters, case aside). `core`'s
`accountOptionsMigration.ts`, `labelsMigration.ts`,
`prDefaultOptionsMigration.ts`, `codeConfigOptionsMigration.ts` and
`prLintOptionsMigration.ts` are frozen
snapshots of the values they had in code: never update them.

One of them, `labels`, lists the labels the bot keeps in every repository of
the account: its `roles` are the labels behind a behavior of the bot
(`LabelRole`: automerge, auto-approve, review states...), its `extra` labels
have none, and its `toRemove` names are deleted. `Repository.labelRoles`
records the id each role's label was last synced with, so a label renamed on
GitHub is renamed back rather than duplicated.

"The app" means `@reviewflow/app` (`packages/app`, published for `npx`, which
embeds the `app-expo` web export at pack time), never the webapp. Every
package is named `@reviewflow/<directory>`. The app (`app`, `app-expo`) shares
no code with the webapp, `core` or `modules`: it reaches reviewflow only through
its public api, with a user's api token. `sdk` and `ui` are shared by the app and
the webapp, and depend on none of the other packages.
When data is available from both, the app reads it from the reviewflow api
rather than through `gh`: its rate limit does not spend the user's GitHub
quota, its data is synced from webhooks, and its endpoints can be extended for
the app's needs ([docs/api.md](docs/api.md)). `gh` is for what reviewflow does
not hold, or when no reviewflow token is set.

The sources of a pull request are parsed in a process of their own
(`createBindingsParser` in `sdk`), never on the server's thread nor in a worker
thread: `oxc-parser` is native and recursive, and a file nested deep enough
crashes the process it runs in.

The webapp's pull request page (`/pr/<owner>/<repo>/<number>`) reads and edits
GitHub through `webapp-server`'s `pullRequests` operations, with the signed-in
user's token: their rate limit is spent, never the installation's. The token
never reaches the page's scripts, a repository outside the user's accounts is refused
before GitHub is asked, and GitHub's answers are not cached on the server, where
they would be served to someone GitHub refuses. `webapp-server` imports
`@reviewflow/sdk` only, never `@reviewflow/sdk/git`, which loads a native parser.

## Technology

- **Runtime / packaging**: node, pnpm workspaces, ESM. Libraries and servers are
  bundled with rollup + esbuild via the `pob` toolchain; `pob` config lives in
  each package's `pob.json`; a package without one is skipped by `pob
  update`. `packages/app` still keeps it under `pob` in its `package.json`,
  so pob leaves it alone: pob would rewrite its `files`, `.gitignore` and
  `start` script and drop the packed `client` directory. pob rewrites `pnpm-workspace.yaml` without comments, so
  its settings are explained here: `allowBuilds.mongodb-memory-server: false`
  because the mongod binary is downloaded on first use and cached, not at
  install; the `minimatch@9`, `semver@~7.7.3` and `tar@7` overrides because
  electron-builder and electron-updater ask for versions with known vulnerabilities, to drop once it no longer does. The
  production server cpu is a Xeon E3-1245 V2 (x86-64-v2, no AVX2):
  a native binary built for a newer cpu crashes there with SIGILL.
- **Bot**: probot on top of express for GitHub App webhooks, octokit (REST and
  GraphQL) for the GitHub api, commitlint for commit/title conventions, the Slack
  web api client for messages and app home, Sentry for error reporting.
- **Webapp server**: express, oauth via simple-oauth2, a signed `auth_gh` cookie
  (jsonwebtoken) shared with the websocket.
- **Data**: mongo through [liwi](https://github.com/christophehurpeau/liwi)
  (`liwi-mongo` stores, `liwi-resources-*` for the websocket resources layer).
  The webapp has no REST api: it reads and writes through liwi resources over the
  websocket, with `react-liwi` bindings.
- **Webapp UI**: Expo (Router, react-native-web) so the same code runs on web and
  native, styled with the `alouette` design system on nativewind/tailwind, icons
  from `alouette-icons` (Phosphor).
- **Tooling**: vitest (root-level, run per package with a path filter; the stores of a test come from `createTestMongoStores`, imported from `@reviewflow/core/tests`: in memory by `liwi-mongo/memory`, or on a real standalone mongod with `mongod: true`, for query plans and what the memory client does not support; `TEST_MONGO=mongod` runs them all on mongod), eslint,
  oxfmt for formatting, renovate for dependency updates, conventional commits.

Prefer the `alouette-*` skills over reading its source when working in the webapp.

## Bot: recovering from missed events

Webhooks can be lost, arrive late or out of order, and a handler can fail
half-way. What the bot stores about a pull request is state it can re-derive
from GitHub: a later event that finds it stale brings it back in line, and
editing the pull request is the way to trigger that by hand. For example:

- labels: every pull request event resyncs the stored labels from its payload,
  so a missed `labeled` event is caught up by the next one;
- head: `headSha` is the last head whose push was processed. No merge is
  decided on another head, and `edited` processes the head it finds as a push.
  Who pushed it is then unknown, so on a fork the automerge request ends as
  after a push without write access. A pull request with no `headSha` yet
  (met first by `edited`) has its head recorded there, without that ending.
- checks: their events find the pull request by `headSha`, stored at the end of
  the processing of a head. Those received before are ignored, so the checks are
  read again once it is stored (`catchUpMissedChecks`).
- base: `autoMergeRequestedBy.baseRef` is the base branch an automerge was
  requested for. reviewflow merges into no other one: the request is made again
  after a change of base.
- reviews: what the stats read of them (`flowDates.firstReviewedAt` and
  `approvedAt`, `sentBackCount`, `reviews.reviewed`) is computed whole from
  GitHub's list of reviews at each review event, never from the one received.
- repositories given to an installation (`installation.created`,
  `installation_repositories.added`, `repository.created`) are imported with
  their open pull requests by `repository-import`: jobs stored in
  `repositoryImports`, resumed after a restart, a step a minute per
  installation and none while its rate limit is under half. A pull request is
  imported by replaying `pull_request.edited`.
- installation: no webhook reaches a suspended or uninstalled installation,
  so its stored org members may include people removed meanwhile. Readers
  refuse an org whose `status` is `suspended` or `deleted`
  (`isOrgInstallationActive`); `created` and `unsuspend` resync the members,
  and so does the next event whose installation id is not the stored one. An
  account is synced under `lockAccount`, with an installation GitHub says is
  its own (`readInstallationAccount`): another one reads only what is public,
  which would empty its members and teams.

## Stats

They describe how work flows and are never a target: no name, rank, goal nor
good or bad color on what people do, and no id of a person sent to the client
([docs/pr-stats-tracking.md](docs/pr-stats-tracking.md), D16 to D19). A pull
request of someone else is listed only when GitHub shows its repository to the
reader (`createReadableRepositories`).

## Bot: notifications

What is asked from a person is a document of the `notifications` store, one per
person and pull request, listed by the webapp's `/notifications`. Its status
(`todo`, `done`) is derived from the state of the pull request after each of its
events (`syncReviewRequestNotifications`, run by `createPullRequestHandler`),
never set by the handler of one event: a missed event is caught up by the next
one. The Slack message follows the notification, whose `slack` field holds it.

Only review requests are notifications so far. The other messages still go
straight to Slack, tracked in `slackSentMessages`: to move a category, derive its
notifications from the state and add it to `feedMessageCategories` (`modules`),
which lists the ones a member can set for the webapp. A member's Slack settings
and webapp settings are apart, in the same `userDmSettings` document; the
account's `defaultDmSettings` is the default of both.

A GitHub write asked from Slack opens a webapp page that confirms it with the
user's session, as `/start-review` does: their GitHub token lives in that
session and nowhere else.

## Bot: identifying GitHub accounts

A login can be renamed, then registered by another account, and GitHub sends
no webhook for a user rename. Anything that grants a right or matches an account
against stored data (team membership, approvals, cache keys) goes by the
account's numeric id, never by its login.

GitHub has two ids per object. The REST and webhook `id` is the numeric one,
which is what the stores hold (`users._id`, `orgMembers.user.id`). The GraphQL
`id` is a node id string (`U_kgDO…`). Its numeric counterpart is `databaseId`,
the one to read in a GraphQL query whose result is compared with stored ids.
Octokit types integers as `number | bigint`: convert them with `Number()`.

## Commands

```sh
pnpm test                         # vitest, whole repo
pnpm --filter @reviewflow/reviewflow run test # vitest, one package
pnpm tsc                          # typecheck the whole build graph
pnpm lint                         # oxfmt + eslint
pnpm dev:desktop                  # the desktop app; its window takes the focus
```

Desktop app: check the packaged app with `packages/desktop/scripts/try.ts`,
never by starting Electron, which takes the user's focus. On an Apple silicon
Mac, never run the Intel build. pob generates the config files of
`packages/desktop` whose header says so; the `tsconfig.json` of
`packages/app`, which it references, is edited by hand and must stay composite.

## UI language

The UI is in English, Slack messages included: quote labels and messages in
English, in proposals too, whatever the language of the conversation.

## Webapp UI (alouette)

Never nest raised surfaces. `<Box className="surface">` (and `SettingsSection`,
which wraps it) and `PressableListItem` / `PressableBox` (default `tonal`
variant) each carry their own `shadow-s`, background and radius, so one inside
the other reads as a double elevation.

- A list of pressable rows goes on the screen background, wrapped in
  `ListSection` for its heading.
- The `surface` class / `SettingsSection` is for static content only.
- Exception: a raised surface may sit inside another when it stands on a
  distinct background between them, not on the outer surface's own ground. A
  diff annotation in `packages/ui` (a comment thread, the comment composer)
  stands on the code's background inside the file's raised card, so it carries
  its own `bg-highlight` + `shadow-s`.

A list fed by a subscription (a `react-liwi` resource read with
`subscribe: true`, the board's data source) can move under the pointer and send
a press to another row. Whether to hold it still (the entries of `useHeldList`
inside a `ListHoldScope`, each row in a `HeldListItem`: use the
`alouette-live-lists` skill) is judged on how often its rows change while it is
on screen and on what a press on the wrong row costs. The pull request lists are
held; a list whose rows cannot be pressed is not. A `ListHoldScope` covers every
live list of its column, since a list above pushes the rows below, and what can
appear above the rows without a gesture (a read error) is held with them.

The webapp ships its own palette instead of alouette's default: GitHub-Primer
hues (green `brand` and `success`, Primer blue, red, amber, cool grays) declared
in [packages/webapp/build-theme.ts](packages/webapp/build-theme.ts). It generates
`src/palette.css`, `src/palette-oklch.css`, `src/themeVariables.ts` and
`src/chart-palette.css` (the fills of the stats chart) — all four generated,
committed and never edited by hand. Change a hue in the script
then `pnpm --filter @reviewflow/webapp run build:theme`, which also regenerates the bot logos
and the webapp favicon from the new brand green (`build:logos`). It ends with
`build:comment-animations`, which generates
`packages/webapp/public/pr-comment/`, the animations heading the bot's pull
request comment, one per status, loaded by GitHub from the webapp.

The app (`app-expo`) has its own palette, whose spec lives in
[packages/ui/src/palette.ts](packages/ui/src/palette.ts). `pnpm --filter
@reviewflow/app-expo run build:theme` generates the app's `src/palette.css`,
`src/palette-oklch.css`, `src/themeVariables.ts` and, from the same spec, the
`reviewflow` code theme by `packages/ui/build-code-theme.ts`: the diff's
(`packages/ui/src/components/branch-diff/reviewflow-diff-themes.ts`, Pierre's
themes recolored) and that of the `alouette-editor` package, which provides the
markdown and code editors (`packages/ui/src/editor-colors.css`, its `--editor-*`
variables).
Syntax colors are picked per role there (`roleInks`), from the palette plus
the hues alouette has no accent for (`reviewflowCodePalette`, a purple). All
generated, committed and never edited by hand.

The `springbok` diff theme is springbok-vscode-theme's VS Code themes, read by
shiki as they are: `packages/ui/src/components/branch-diff/springbok-diff-themes.ts`
is generated by `pnpm --filter @reviewflow/ui run build:springbok-diff-theme`
from the release tag pinned in `packages/ui/build-springbok-diff-theme.ts`.

## Storybook (webapp)

Stories live next to their subject as `<component>.stories.tsx`. Use the
`storybook` skill before writing or reviewing one — it holds the conventions, the
two configs and how each runs.

`pnpm test` renders every story in a browser, so a story that no longer renders
fails the suite.
