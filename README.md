<h1 align="center">
  Open source GitHub bot that moves pull requests from opening to merging
</h1>

<p align="center">
  <a href="https://github.com/christophehurpeau/reviewflow/actions/workflows/reviewtools.yml"><img src="https://reviewtools.chapplications.com/api/badges/github/christophehurpeau/reviewflow/coverage.svg?project=reviewflow" alt="coverage"></a>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/ready-dark.svg">
  <img src="packages/webapp/public/pr-comment/ready-light.svg" width="560" alt="">
</picture>
</p>

<p align="center">
  reviewflow tells everyone what a pull request is waiting for, notifies the right person on Slack, and merges it once it is ready.
  <br>
  <a href="https://reviewflow.chapplications.com/"><strong>reviewflow.chapplications.com</strong></a>
</p>

<h3>On every pull request</h3>

reviewflow comments on the pull request with what blocks it, and keeps that
comment up to date as checks, reviews and conversations move:

<table>
<tr>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/checks-running-dark.svg">
  <img src="packages/webapp/public/pr-comment/checks-running-light.svg" width="340" alt="">
</picture>
<br><strong>Waiting for 2 checks</strong>
</td>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/checks-failed-dark.svg">
  <img src="packages/webapp/public/pr-comment/checks-failed-light.svg" width="340" alt="">
</picture>
<br><strong>1 check failed</strong>
</td>
</tr>
<tr>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/waiting-review-dark.svg">
  <img src="packages/webapp/public/pr-comment/waiting-review-light.svg" width="340" alt="">
</picture>
<br><strong>Waiting for a review from ada</strong>
</td>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/changes-requested-dark.svg">
  <img src="packages/webapp/public/pr-comment/changes-requested-light.svg" width="340" alt="">
</picture>
<br><strong>Changes requested by ada</strong>
</td>
</tr>
<tr>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/open-conversations-dark.svg">
  <img src="packages/webapp/public/pr-comment/open-conversations-light.svg" width="340" alt="">
</picture>
<br><strong>Waiting for 3 conversations to be resolved</strong>
</td>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="packages/webapp/public/pr-comment/merged-dark.svg">
  <img src="packages/webapp/public/pr-comment/merged-light.svg" width="340" alt="">
</picture>
<br><strong>Merged</strong>
</td>
</tr>
</table>

- **Automerge**: tick it in the comment, and the pull request is merged once its
  checks and reviews have passed, its branch updated first when it has to be.
- **Slack messages** to reviewers and authors, each member choosing which ones
  they get.
- **Labels** following the state of the checks and reviews, the same in every
  repository.
- **Conventions** reported as commit statuses: conventional commit titles, a
  ticket, a description, branch names, base branches.

<h3>Your pull requests in one place</h3>

The [webapp](https://reviewflow.chapplications.com/) sorts the pull requests you
author or review, across your accounts, by what they are waiting for. Read,
review and merge them there too.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.webp">
  <img src="docs/images/dashboard-light.webp" alt="Pull requests sorted into requested reviews, drafts and waiting for review">
</picture>

Stats show how work flows, for you, a team or an organization: pull requests
merged and opened, time to review and to merge, review load. They never rank or
name anyone, and are enabled per account on request:
[contact@chapplications.com](mailto:contact@chapplications.com).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/stats-dark.webp">
  <img src="docs/images/stats-light.webp" alt="Bar chart of the pull requests a team merged per week over the last 90 days">
</picture>

<h3>Configuration</h3>

Sign in to the [webapp](https://reviewflow.chapplications.com/) with GitHub. An
account's owners (an organization's GitHub owners, or you for your personal
account) set its options there, for all its repositories, and can keep them in
sync, both ways, with a `reviewflow.json` file in a private repository of the
account. Every option is described in
[docs/account-options.md](docs/account-options.md).

<h3>Review pull requests locally: the app</h3>

[@reviewflow/app](packages/app) is where you review a GitHub pull request
yourself, on your machine: read the conversation, checks, commits and the diff,
then comment and submit your review with your own `gh` login.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/review-dark.webp">
  <img src="docs/images/review-light.webp" alt="A pull request's diff in the app, with a review comment and its suggested change">
</picture>

It is built to be fast: opening a pull request or switching between its tabs
never reloads the page, and the diff is read from your local git checkout
instead of being rendered by github.com.

```sh
npx @reviewflow/app   # http://127.0.0.1:7450
```

It can also be installed as a desktop app on macOS, Windows and Linux:
[download it](https://reviewflow.chapplications.com/desktop).

`npx` runs on macOS and Linux, with node 24.14.1 or later and the
[GitHub CLI](https://cli.github.com) logged in (`gh auth login`).

Connected to reviewflow, it follows your pull requests in real time: the home
page lists them as reviewflow sorts them and changes as they do, and an open
pull request refreshes its conversation, checks, commits and files as soon as
reviewflow sees them change, without reloading. That needs a **reviewflow API
token**, available on request only: contact [contact@chapplications.com](mailto:contact@chapplications.com)
to have your account enabled, then create the token in the webapp under
**Settings → API tokens** and paste it in the app's settings. See
[connecting reviewflow](packages/app-expo/README.md#connect-reviewflow-the-pull-request-list).

<h3>📦 Packages</h3>

This repository is a monorepo using workspaces.

| Package                                             | Version                                                                                                                                | Description                                                                                                                                                                                                                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [@reviewflow/app](packages/app)                     | <a href="https://npmjs.org/package/@reviewflow/app"><img src="https://img.shields.io/npm/v/@reviewflow/app.svg?style=flat-square"></a> | reviewflow app: review any GitHub pull request locally (npx @reviewflow/app), a loopback server on 127.0.0.1:7450 over your gh login serving the expo app                                                                                                                             |
| [@reviewflow/app-expo](packages/app-expo)           |                                                                                                                                        | Expo Router app that opens any GitHub pull request on its local server (@reviewflow/app): conversation, checks, commits and the git diff.                                                                                                                                             |
| [@reviewflow/core](packages/core)                   |                                                                                                                                        | mongo stores, models and account configs shared by the reviewflow servers                                                                                                                                                                                                             |
| [@reviewflow/desktop](packages/desktop)             |                                                                                                                                        | The reviewflow app and its server as a desktop app for macOS, Windows and Linux                                                                                                                                                                                                       |
| [@reviewflow/modules](packages/modules)             |                                                                                                                                        | shared types and service contracts between the reviewflow server and the webapp                                                                                                                                                                                                       |
| [@reviewflow/reviewflow](packages/reviewflow)       |                                                                                                                                        | 🚦 Open Source GitHub bot that improves PR flow from opening to merging.                                                                                                                                                                                                              |
| [@reviewflow/sdk](packages/sdk)                     | <a href="https://npmjs.org/package/@reviewflow/sdk"><img src="https://img.shields.io/npm/v/@reviewflow/sdk.svg?style=flat-square"></a> | pull request model shared by the reviewflow app server and its ui: diff and api types, pure utils, the GitHub layer behind an injected transport, and (node only) reading a diff from a local checkout (@reviewflow/sdk/git) and editing a text file in place (@reviewflow/sdk/files) |
| [@reviewflow/ui](packages/ui)                       | <a href="https://npmjs.org/package/@reviewflow/ui"><img src="https://img.shields.io/npm/v/@reviewflow/ui.svg?style=flat-square"></a>   | react-native pull request screen components. Consumed as SOURCES (no build): exports resolve `default` to ./src/index.ts, which metro transforms like the app&#39;s own files; the consuming app&#39;s css must @source this package&#39;s src so tailwind keeps its classes.         |
| [@reviewflow/webapp](packages/webapp)               |                                                                                                                                        | Expo Router app to configure reviewflow and follow your pull requests.                                                                                                                                                                                                                |
| [@reviewflow/webapp-server](packages/webapp-server) |                                                                                                                                        | serves the reviewflow webapp, its oauth flows and its resources websocket                                                                                                                                                                                                             |

<h3>🏗 Architecture</h3>

Two node processes share the same mongo database, so that webapp traffic cannot
slow down or take down webhook handling:

| Process                                              | Serves                                                                                                                   | Port                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| [reviewflow](packages/reviewflow/src/index.ts)       | `/api/github/webhooks` (probot), the slack home worker, the smee client, and `/api/internal` on a loopback only listener | `PORT`, `3001` (`INTERNAL_API_PORT`, `3002`) |
| [webapp-server](packages/webapp-server/src/index.ts) | the oauth flows under `/app`, the resources websocket on `/ws`, the read api on `/api`, the webapp                       | `PORT`, `3000`                               |

The webapp never calls a REST api: it reads and writes through the
[liwi](https://github.com/christophehurpeau/liwi) resources websocket on `/ws`,
which is authenticated with the same `auth_gh` cookie the oauth flow sets.

Only the webhook server holds the github app credentials, so the webapp server
delegates anything needing them — syncing an org or a user, refreshing slack
after an install — to `/api/internal` on the webhook server, authenticated with
the shared `INTERNAL_API_SECRET`. That api listens on `INTERNAL_API_PORT`, bound
to `INTERNAL_API_HOST` (`127.0.0.1`), not on the public webhook port: it must
never be exposed publicly.

A reverse proxy in front of both must send `/api/github/webhooks` to the webhook
server and everything else to the webapp server. Both servers answer
`GET /api/health` on their public port: `200` with `{"status":"ok"}`, or `503`
when mongo does not answer, for load balancer and container probes (through the
proxy it reaches the webapp server). Set `TRUST_PROXY` on the webapp
server to that proxy (`loopback` when it runs on the same host), so the read api
records callers' ips rather than the proxy's, and failed api authentications and
signed-out websockets are limited per caller: without it they all share the
proxy's ip, and the server logs a warning. The read api, for tools outside the
webapp, is authenticated by personal tokens: see [docs/api.md](docs/api.md). See
[docs/deployment.md](docs/deployment.md).

liwi subscriptions are in-process, so the webhook server relays the keys it
writes to `prs`, `orgs`, `orgMembers`, `repositories` and `users` to the webapp
server, over a websocket on its internal api listener
(`/api/internal/store-relay`, same `INTERNAL_API_SECRET`). The webapp server
re-reads those documents for its subscriptions, and refetches every open
subscription each time the relay connects: writes made while it is down are not
replayed. One instance of each server: several would need a broker.
`STORE_RELAY_DISABLED=true` on both servers switches it off.

<h3>💻 Development</h3>

In two terminals:

```sh
pnpm dev                          # core watch, webhook server :3001, webapp server :3000
pnpm --filter @reviewflow/webapp run start    # http://localhost:8081
```

The two servers load their configuration with [varlock](https://varlock.dev),
validated against the `.env.schema` of their package, which documents each
variable. Create a `.env` next to it first, from the `@example` values for
development: `pnpm exec varlock load` in the package lists what is missing or
invalid. Copy `packages/webapp/.env.example` to `.env`. `MONGO_*`,
`REVIEWFLOW_NAME` and `INTERNAL_API_SECRET` must match between the two servers.
`pnpm dev` resolves each server's env once through `varlock run`: the server
restarted by rollup on each rebuild reuses it instead of decrypting its
`varlock()` secrets again, which would ask for Touch ID on every reload.

Both servers report errors to Sentry when `SENTRY_DSN` is set (nothing is sent
otherwise); `SENTRY_ENVIRONMENT` optionally tags the environment. One Sentry
project fits both. The webapp server sets Sentry up in `initErrorReporting`
(`@reviewflow/core`): logs go through nightingale to the console, and logged
errors are forwarded to Sentry. The webhook server leaves Sentry to probot,
which reports what goes through its logger (`context.log`, `probot.log`); its
own nightingale logs only reach the console.

In development the webapp is served by the expo dev server on another port, so
`REVIEWFLOW_APP_URL` must point at it; in production the webapp server serves
both and no `EXPO_PUBLIC_*` url is needed.
