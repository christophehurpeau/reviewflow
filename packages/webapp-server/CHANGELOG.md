# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.1.0](https://github.com/christophehurpeau/reviewflow/compare/v9.0.0...v9.1.0) (2027-01-01)

### Features

* **webapp:** link to where reviewflow is installed and given repositories

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [9.0.0](https://github.com/christophehurpeau/reviewflow/compare/v8.8.0...v9.0.0) (2027-01-01)

### Features

* decline a review request from its slack message ([#1428](https://github.com/christophehurpeau/reviewflow/issues/1428))
* **webapp-server:** tell in the api what the viewer may do on a pull request
* **webapp:** review changes and decline a review from the lists

### Bug Fixes

* **deps:** update nightingale to v19.0.1 ([#1393](https://github.com/christophehurpeau/reviewflow/issues/1393))
* do not show GitHub's refusal of the base branch protections

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk


## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk


## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk


## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk


## [8.5.0](https://github.com/christophehurpeau/reviewflow/compare/v8.4.0...v8.5.0) (2026-12-27)

### Features

* exit without mongo and check what websocket clients send ([#1390](https://github.com/christophehurpeau/reviewflow/issues/1390))
* **webapp:** stack the merged pull requests by account across accounts

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [8.4.0](https://github.com/christophehurpeau/reviewflow/compare/v8.3.0...v8.4.0) (2026-12-27)

### Features

* **deps:** update liwi to v17 ([#1386](https://github.com/christophehurpeau/reviewflow/issues/1386))

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update liwi to v16 and nightingale to v19
* **deps:** update nightingale to v18.3.0 ([#1375](https://github.com/christophehurpeau/reviewflow/issues/1375))
* **webapp:** filter the notifications by account and type

### Bug Fixes

* enable auto-merge from the list only on the head it shows
* merge and approve only what the screen showed
* refuse to save options changed since the form was opened
* **reviewflow:** refuse the store relay upgrade without the internal api secret
* **webapp-server:** bind sign ins to who started them and end sockets with their session
* **webapp-server:** end a subscription whose memberships cannot be read again
* **webapp-server:** keep a stream's place until its connection closes
* **webapp-server:** limit websocket message size and open connections
* **webapp-server:** limit what one user can ask of the server and of github
* **webapp-server:** show a secret team to its members and the owners only

### Performance Improvements

* load only the listed pull requests waiting for a review

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk


## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

### Features

* list the review requests in a notifications page of the webapp
* show the review load, results and waiting pull requests in the stats
* **webapp-server:** read and edit pull requests on GitHub as the signed-in user
* **webapp-server:** send a content security policy with the webapp
* **webapp:** let each user choose where pull requests open

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* show the cycle time of pull requests in the stats

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.21.0](https://github.com/christophehurpeau/reviewflow/compare/v7.20.0...v7.21.0) (2026-12-25)

### Features

* **deps:** update dependency @slack/web-api to v8.10.0 ([#1371](https://github.com/christophehurpeau/reviewflow/issues/1371))

Version bump for dependency: @reviewflow/core


## [7.20.0](https://github.com/christophehurpeau/reviewflow/compare/v7.19.0...v7.20.0) (2026-12-25)

### Features

* show pull request stats over time

### Bug Fixes

* crash when a server cannot listen on its port

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update liwi ([#1357](https://github.com/christophehurpeau/reviewflow/issues/1357))

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* pick skip-ci when enabling auto-merge from the app and the webapp

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

### Features

* post in a slack channel when a pull request approved on a label is merged ([#1351](https://github.com/christophehurpeau/reviewflow/issues/1351))
* show the sync repository's refused commits in the webapp

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.16.1](https://github.com/christophehurpeau/reviewflow/compare/v7.16.0...v7.16.1) (2026-12-20)

### Bug Fixes

* import a repository with no branch yet

Version bump for dependency: @reviewflow/core


## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Features

* approve on label with several rules, each with its own teams
* **deps:** update dependency @slack/web-api to v8.8.0 ([#1340](https://github.com/christophehurpeau/reviewflow/issues/1340))
* edit the account's labels and show the labels of each repository
* move the last code configs to the account options
* store the default options of the pull request comment per account
* store the labels per account instead of in the code configs
* store the remaining code config options per account

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

### Features

* edit account options from the webapp server
* refuse archived repositories in account options and record when the sync was last known equal

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.14.0](https://github.com/christophehurpeau/reviewflow/compare/v7.13.0...v7.14.0) (2026-12-13)

### Features

* **deps:** update dependency varlock to v1.26.0 ([#1341](https://github.com/christophehurpeau/reviewflow/issues/1341))

## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Features

* list and sign out sessions, require a recent sign in to mint tokens

### Bug Fixes

* grant the org owner role only to the account id that passed membership
* key account configs and dm settings cache by account id instead of login
* **reviewflow:** key a relinked slack member by its stored login, not the session's
* stop authorizing org members removed while the app was suspended or uninstalled
* **webapp-server:** back auth tokens with revocable server-side sessions
* **webapp-server:** bind github login state to the browser that started it
* **webapp-server:** bind slack oauth state to the browser that started it
* **webapp-server:** close the sockets of ended sessions
* **webapp-server:** fetch a scoped query on the current scope of the user
* **webapp-server:** forget the cached memberships of a connection when it starts watching them
* **webapp-server:** rate limit and dedupe force syncs
* **webapp-server:** refuse mongo operators in websocket params
* **webapp-server:** reserve a failed-auth attempt before the token lookup
* **webapp-server:** share the token lookup of parallel api requests with the same token
* **webapp-server:** subscribe a scoped query on the current scope of the user
* **webapp-server:** sweep expired entries of the token accounts cache
* **webapp-server:** take back personal tokens created past the limit
* **webapp:** confirm before starting a review from a link
* **webapp:** show only known error codes on the landing page

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.11.0](https://github.com/christophehurpeau/reviewflow/compare/v7.10.0...v7.11.0) (2026-12-12)

### Features

* **deps:** update dependency @slack/web-api to v8.6.0 ([#1304](https://github.com/christophehurpeau/reviewflow/issues/1304))

Version bump for dependency: @reviewflow/core


## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

### Features

* make the merge-by setting configurable per organization

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **deps:** update liwi to v15.3.0 ([#1308](https://github.com/christophehurpeau/reviewflow/issues/1308))
* **sdk:** read the expected commit message and enable auto-merge with it
* **webapp-server:** add an operation enabling auto-merge with the user's token
* **webapp:** add the merge-by user setting
* **webapp:** enable auto-merge in my name from my own pull request rows

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [7.7.0](https://github.com/christophehurpeau/reviewflow/compare/v7.6.0...v7.7.0) (2026-12-01)

### Features

* say why a blocked merge is refused and offer auto-merge

## [7.6.0](https://github.com/christophehurpeau/reviewflow/compare/v7.5.0...v7.6.0) (2026-11-30)

Version bump for dependency: @reviewflow/core


## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **deps:** update liwi to v15.2.0 ([#1269](https://github.com/christophehurpeau/reviewflow/issues/1269))

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [6.33.0](https://github.com/christophehurpeau/reviewflow/compare/v6.32.0...v6.33.0) (2026-11-15)

### Features

* **deps:** update dependency express to v5.3.0 ([#1271](https://github.com/christophehurpeau/reviewflow/issues/1271))
* read every pull request of a head branch

## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [6.31.0](https://github.com/christophehurpeau/reviewflow/compare/v6.30.1...v6.31.0) (2026-11-12)

Version bump for dependency: @reviewflow/core


## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

Version bump for dependency: @reviewflow/core
Version bump for dependency: @reviewflow/modules


## [6.29.0](https://github.com/christophehurpeau/reviewflow/compare/v6.28.0...v6.29.0) (2026-11-09)

Version bump for dependency: @reviewflow/core


## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

Version bump for dependency: @reviewflow/core


## [6.21.0](https://github.com/christophehurpeau/reviewflow/compare/v6.20.0...v6.21.0) (2026-10-18)

### Bug Fixes

* coalesce stream events per pull request
* cut an api response that fails after it started
* harden the pull request stream against vanished, slow and failing readers

### Performance Improvements

* wake gated subscriptions only when a relayed write changes the paid flag

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.20.0](https://github.com/christophehurpeau/reviewflow/compare/v6.19.0...v6.20.0) (2026-10-18)

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.19.0](https://github.com/christophehurpeau/reviewflow/compare/v6.18.0...v6.19.0) (2026-10-18)

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.18.0](https://github.com/christophehurpeau/reviewflow/compare/v6.17.0...v6.18.0) (2026-10-18)

### Features

* gate live updates and the read API behind per-account paid features
* report errors to Sentry and log with nightingale in both servers
* switch the store relay off with STORE_RELAY_DISABLED

### Bug Fixes

* refuse the admin to sessions of the editor extension

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.17.0](https://github.com/christophehurpeau/reviewflow/compare/v6.16.1...v6.17.0) (2026-10-18)

### Features

* cap live subscriptions, degrade to fetch only past the limit
* follow org membership changes in live subscriptions
* lower the per user live subscription limit to 45, reword the paused notice
* relay bot writes to the webapp server subscriptions
* report the store relay state in GET /api/health/v1
* stream pull request changes as server-sent events on GET /api/stream/v1
* tell the user when live updates are paused
* tell the user which live subscription limit paused their updates

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.16.1](https://github.com/christophehurpeau/reviewflow/compare/v6.16.0...v6.16.1) (2026-10-17)

### Bug Fixes

* check the slack sign-in token with users.identity

## [6.16.0](https://github.com/christophehurpeau/reviewflow/compare/v6.15.1...v6.16.0) (2026-10-17)

### Features

* add GET /api/health on the bot and webapp servers

Version bump for dependency: reviewflow-core


## [6.15.0](https://github.com/christophehurpeau/reviewflow/compare/v6.14.0...v6.15.0) (2026-10-16)

### Features

* ask to sign in to slack again when the user token was revoked
* **webapp-server:** add GET /api/board/v1 and /api/board-bucket/v1
* **webapp-server:** add GET /api/health/v1
* **webapp-server:** add GET /api/pr/v1/:owner/:repo/:number
* **webapp-server:** add POST /api/prs-lookup/v1
* **webapp-server:** add the read api with personal token auth and GET /api/me/v1
* **webapp-server:** conditional requests on the read api GETs
* **webapp-server:** rate limit the read api per token and failed auth per ip

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.14.0](https://github.com/christophehurpeau/reviewflow/compare/v6.13.0...v6.14.0) (2026-10-12)

### Features

* add personal api tokens
* let org owners allow personal api tokens

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.13.0](https://github.com/christophehurpeau/reviewflow/compare/v6.12.0...v6.13.0) (2026-10-12)

### Features

* **deps:** upgrade liwi to 14 and drop the local prs writer

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.11.0](https://github.com/christophehurpeau/reviewflow/compare/v6.10.0...v6.11.0) (2026-09-24)

### Bug Fixes

* sync org throwed error because of unsupported case in liwi dependency

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.10.0](https://github.com/christophehurpeau/reviewflow/compare/v6.9.0...v6.10.0) (2026-09-14)

### Features

* prepare for vscode extension

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.8.4](https://github.com/christophehurpeau/reviewflow/compare/v6.8.3...v6.8.4) (2026-09-11)

### Bug Fixes

* do not start a review twice from one click

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.8.2](https://github.com/christophehurpeau/reviewflow/compare/v6.8.1...v6.8.2) (2026-09-11)

### Bug Fixes

* add small delay before re-requesting self

## [6.8.0](https://github.com/christophehurpeau/reviewflow/compare/v6.7.0...v6.8.0) (2026-09-11)

### Features

* align and improve dashboard slack and webapp
* enhance PR bucket functionality with new sorting, indexing, and UI improvements
* start review button to avoid multiple review starting on the same team

### Bug Fixes

* **webapp:** ignore pending checks excluded by configuration

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.7.0](https://github.com/christophehurpeau/reviewflow/compare/v6.6.0...v6.7.0) (2026-08-16)

### Features

* add webapp URL configuration and legacy redirects

## [6.6.0](https://github.com/christophehurpeau/reviewflow/compare/v6.5.0...v6.6.0) (2026-08-15)

### Features

* implement repository deletion and archiving handling

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.5.0](https://github.com/christophehurpeau/reviewflow/compare/v6.4.0...v6.5.0) (2026-08-15)

### Features

* support accounts instead of organizations in PR queries and filters

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


## [6.4.0](https://github.com/christophehurpeau/reviewflow/compare/v6.3.2...v6.4.0) (2026-08-15)

### Features

* better webapp and split servers

Version bump for dependency: reviewflow-core
Version bump for dependency: reviewflow-modules


