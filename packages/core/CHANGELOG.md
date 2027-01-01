# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.1.0](https://github.com/christophehurpeau/reviewflow/compare/v9.0.0...v9.1.0) (2027-01-01)

Version bump for dependency: @reviewflow/modules


## [9.0.0](https://github.com/christophehurpeau/reviewflow/compare/v8.8.0...v9.0.0) (2027-01-01)

### Features

* **bot:** link failed checks in the slack message ([#1420](https://github.com/christophehurpeau/reviewflow/issues/1420))
* decline a review request from its slack message ([#1428](https://github.com/christophehurpeau/reviewflow/issues/1428))
* link failed checks in the pull request lists and the slack home
* offer in slack to re-request a review once commits are pushed ([#1423](https://github.com/christophehurpeau/reviewflow/issues/1423))
* **reviewflow:** offer merge, re-request, review changes and decline in the slack home
* **webapp-server:** tell in the api what the viewer may do on a pull request
* **webapp:** merge from the pull request lists ([#1426](https://github.com/christophehurpeau/reviewflow/issues/1426))
* **webapp:** re-request a review from the pull request lists ([#1429](https://github.com/christophehurpeau/reviewflow/issues/1429))
* **webapp:** review changes and decline a review from the lists

### Bug Fixes

* **deps:** update nightingale to v19.0.1 ([#1393](https://github.com/christophehurpeau/reviewflow/issues/1393))
* **reviewflow:** forget cancelled checks replaced by a newer workflow run ([#1433](https://github.com/christophehurpeau/reviewflow/issues/1433))

Version bump for dependency: @reviewflow/modules


## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

Version bump for dependency: @reviewflow/modules


## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

Version bump for dependency: @reviewflow/modules


## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

### Bug Fixes

* **core:** keep reviewed open pull requests in the stream scope

Version bump for dependency: @reviewflow/modules


## [8.5.0](https://github.com/christophehurpeau/reviewflow/compare/v8.4.0...v8.5.0) (2026-12-27)

### Features

* exit without mongo and check what websocket clients send ([#1390](https://github.com/christophehurpeau/reviewflow/issues/1390))
* **webapp:** stack the merged pull requests by account across accounts

Version bump for dependency: @reviewflow/modules


## [8.4.0](https://github.com/christophehurpeau/reviewflow/compare/v8.3.0...v8.4.0) (2026-12-27)

### Features

* **deps:** update liwi to v17 ([#1386](https://github.com/christophehurpeau/reviewflow/issues/1386))

Version bump for dependency: @reviewflow/modules


## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update dependency @sentry/node to v11.29.0 ([#1370](https://github.com/christophehurpeau/reviewflow/issues/1370))
* **deps:** update liwi to v16 and nightingale to v19
* **deps:** update nightingale to v18.3.0 ([#1375](https://github.com/christophehurpeau/reviewflow/issues/1375))
* **webapp:** filter the notifications by account and type

### Bug Fixes

* enable auto-merge from the list only on the head it shows
* fail a check concluded neither success, neutral nor skipped
* match name patterns in linear time
* merge and approve only what the screen showed
* **reviewflow:** bind approbations to the code they were given for
* **reviewflow:** handle the refusals of requests nobody awaited
* **reviewflow:** sync an account only with its own installation
* **webapp-server:** limit what one user can ask of the server and of github

### Performance Improvements

* load only the listed pull requests waiting for a review

Version bump for dependency: @reviewflow/modules


## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

### Features

* list the review requests in a notifications page of the webapp
* show the review load, results and waiting pull requests in the stats
* **webapp:** let each user choose where pull requests open

Version bump for dependency: @reviewflow/modules


## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* show the cycle time of pull requests in the stats

Version bump for dependency: @reviewflow/modules


## [7.21.0](https://github.com/christophehurpeau/reviewflow/compare/v7.20.0...v7.21.0) (2026-12-25)

### Features

* **deps:** update dependency @slack/web-api to v8.10.0 ([#1371](https://github.com/christophehurpeau/reviewflow/issues/1371))

## [7.20.0](https://github.com/christophehurpeau/reviewflow/compare/v7.19.0...v7.20.0) (2026-12-25)

### Features

* show pull request stats over time

Version bump for dependency: @reviewflow/modules


## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update dependency @sentry/node to v11.28.0 ([#1344](https://github.com/christophehurpeau/reviewflow/issues/1344))
* **deps:** update liwi ([#1357](https://github.com/christophehurpeau/reviewflow/issues/1357))
* **reviewflow:** request reviews of an auto-approve label pull request only once its approval fails ([#1352](https://github.com/christophehurpeau/reviewflow/issues/1352))

Version bump for dependency: @reviewflow/modules


## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* pick skip-ci when enabling auto-merge from the app and the webapp

Version bump for dependency: @reviewflow/modules


## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

### Features

* show the sync repository's refused commits in the webapp

Version bump for dependency: @reviewflow/modules


## [7.16.1](https://github.com/christophehurpeau/reviewflow/compare/v7.16.0...v7.16.1) (2026-12-20)

### Bug Fixes

* import a repository with no branch yet

## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Features

* approve on label with several rules, each with its own teams
* **deps:** update dependency @slack/web-api to v8.8.0 ([#1340](https://github.com/christophehurpeau/reviewflow/issues/1340))
* move the last code configs to the account options
* **reviewflow:** import the repositories given to an installation with their open pull requests
* **reviewflow:** sync the labels of every repository once the account's labels changed
* store the default options of the pull request comment per account
* store the labels per account instead of in the code configs
* store the remaining code config options per account

### Bug Fixes

* **core:** exclude cowork-plugins from the ticket lint of elax

Version bump for dependency: @reviewflow/modules


## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

### Features

* refuse archived repositories in account options and record when the sync was last known equal
* store account options per account instead of in the code configs

Version bump for dependency: @reviewflow/modules


## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

### Features

* serve label colors, reviewer avatars and the commit count in the api

Version bump for dependency: @reviewflow/modules


## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Features

* **core:** check the content of pull requests the auto-approve label approves for Elax-Energie and ornikar
* **deps:** update dependency @sentry/node to v11.24.0 ([#1328](https://github.com/christophehurpeau/reviewflow/issues/1328))
* list and sign out sessions, require a recent sign in to mint tokens

### Bug Fixes

* **core:** make ornikar body title stripping linear
* key account configs and dm settings cache by account id instead of login
* **reviewflow:** approve on the auto-approve label only pull requests of GitHub Apps or listed bot users
* **reviewflow:** count approvals only from writers and trusted apps
* **reviewflow:** dismiss its own review instead of approving again after a human approval
* **reviewflow:** keep auto approval only while trusted actors pushed the branch
* stop authorizing org members removed while the app was suspended or uninstalled
* **webapp-server:** back auth tokens with revocable server-side sessions

Version bump for dependency: @reviewflow/modules


## [7.11.0](https://github.com/christophehurpeau/reviewflow/compare/v7.10.0...v7.11.0) (2026-12-12)

### Features

* **deps:** update dependency @slack/web-api to v8.6.0 ([#1304](https://github.com/christophehurpeau/reviewflow/issues/1304))
* **reviewflow:** approve dependency updates on label only after checking their changes ([#1330](https://github.com/christophehurpeau/reviewflow/issues/1330))

## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

### Features

* make the merge-by setting configurable per organization
* **reviewflow:** credit commit co-authors in the squash commit reviewflow writes

Version bump for dependency: @reviewflow/modules


## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **deps:** update dependency @sentry/node to v11.23.0 ([#1320](https://github.com/christophehurpeau/reviewflow/issues/1320))
* **deps:** update liwi to v15.3.0 ([#1308](https://github.com/christophehurpeau/reviewflow/issues/1308))
* **reviewflow:** approve on label only commits of configured teams
* **reviewflow:** follow the merge-by setting of who requests the automerge
* **webapp:** add the merge-by user setting
* **webapp:** enable auto-merge in my name from my own pull request rows

Version bump for dependency: @reviewflow/modules


## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* **deps:** update dependency @sentry/node to v11.22.0 ([#1303](https://github.com/christophehurpeau/reviewflow/issues/1303))
* request a human review once an automatic approval no longer holds

### Bug Fixes

* **deps:** update dependency mingo to v7.2.8 ([#1300](https://github.com/christophehurpeau/reviewflow/issues/1300))

Version bump for dependency: @reviewflow/modules


## [7.6.0](https://github.com/christophehurpeau/reviewflow/compare/v7.5.0...v7.6.0) (2026-11-30)

### Features

* **reviewflow:** approve pull requests of configured repositories when one of the configured labels is added

## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **deps:** update dependency emoji-regex to v11 ([#1274](https://github.com/christophehurpeau/reviewflow/issues/1274))
* **deps:** update liwi to v15.2.0 ([#1269](https://github.com/christophehurpeau/reviewflow/issues/1269))

Version bump for dependency: @reviewflow/modules


## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

### Bug Fixes

* exclude draft pull requests from changes requested
* exclude draft pull requests from ready to merge

Version bump for dependency: @reviewflow/modules


## [6.31.0](https://github.com/christophehurpeau/reviewflow/compare/v6.30.1...v6.31.0) (2026-11-12)

### Bug Fixes

* **reviewflow:** propagate team renames and deletions to their embeds

## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

Version bump for dependency: @reviewflow/modules


## [6.29.0](https://github.com/christophehurpeau/reviewflow/compare/v6.28.0...v6.29.0) (2026-11-09)

### Bug Fixes

* **reviewflow:** update excluded repository names in PR title parsing

## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

### Bug Fixes

* **deps:** update dependency mingo to v7.2.7 ([#1246](https://github.com/christophehurpeau/reviewflow/issues/1246))
* **deps:** update vitest to v4.1.12 [security] ([#1240](https://github.com/christophehurpeau/reviewflow/issues/1240))

## [6.21.0](https://github.com/christophehurpeau/reviewflow/compare/v6.20.0...v6.21.0) (2026-10-18)

### Features

* date reviewflow's own comment and description edits
* store check run and status details and expose them in the read api

Version bump for dependency: reviewflow-modules


## [6.20.0](https://github.com/christophehurpeau/reviewflow/compare/v6.19.0...v6.20.0) (2026-10-18)

### Features

* expose labels, review comment and body edit dates in the read api

Version bump for dependency: reviewflow-modules


## [6.19.0](https://github.com/christophehurpeau/reviewflow/compare/v6.18.0...v6.19.0) (2026-10-18)

### Features

* store baseSha and expose it in the read api

Version bump for dependency: reviewflow-modules


## [6.18.0](https://github.com/christophehurpeau/reviewflow/compare/v6.17.0...v6.18.0) (2026-10-18)

### Features

* gate live updates and the read API behind per-account paid features
* report errors to Sentry and log with nightingale in both servers
* switch the store relay off with STORE_RELAY_DISABLED

Version bump for dependency: reviewflow-modules


## [6.17.0](https://github.com/christophehurpeau/reviewflow/compare/v6.16.1...v6.17.0) (2026-10-18)

### Features

* cap live subscriptions, degrade to fetch only past the limit
* record the last conversation comment activity on pull requests
* relay bot writes to the webapp server subscriptions
* report the store relay state in GET /api/health/v1
* stream pull request changes as server-sent events on GET /api/stream/v1

Version bump for dependency: reviewflow-modules


## [6.16.0](https://github.com/christophehurpeau/reviewflow/compare/v6.15.1...v6.16.0) (2026-10-17)

### Features

* add GET /api/health on the bot and webapp servers

## [6.15.0](https://github.com/christophehurpeau/reviewflow/compare/v6.14.0...v6.15.0) (2026-10-16)

### Features

* ask to sign in to slack again when the user token was revoked
* **core:** add PrDetail, the read api pull request shape
* record mergeable on prs, reset it when the base branch moves
* **reviewflow:** strike the slack review message once its threads are resolved
* send a slack dm on merge conflict, struck through once resolved
* show unresolved conversations in the status and retry automerge when resolved
* track unresolved review threads on prs
* **webapp-server:** add the read api with personal token auth and GET /api/me/v1

Version bump for dependency: reviewflow-modules


## [6.14.0](https://github.com/christophehurpeau/reviewflow/compare/v6.13.0...v6.14.0) (2026-10-12)

### Features

* add personal api tokens
* let org owners allow personal api tokens

Version bump for dependency: reviewflow-modules


## [6.13.0](https://github.com/christophehurpeau/reviewflow/compare/v6.12.0...v6.13.0) (2026-10-12)

### Features

* **core:** add prs writer with true prev, revision and updated
* **deps:** upgrade liwi to 14 and drop the local prs writer
* **reviewflow:** backfill head, base, head repo and merged on prs
* **reviewflow:** persist headRef, baseRef and headRepoFullName on prs
* **reviewflow:** persist isMerged on prs
* **reviewflow:** persist lastPushedAt and lastReviewSubmittedAt on prs
* **reviewflow:** persist per-reviewer requestedAt and submittedAt on prs
* **reviewflow:** persist reviewState on prs

### Bug Fixes

* **core:** expose init ready promise and tolerate a missing collection
* **core:** include authored prs in owner buckets

Version bump for dependency: reviewflow-modules


## [6.11.0](https://github.com/christophehurpeau/reviewflow/compare/v6.10.0...v6.11.0) (2026-09-24)

### Bug Fixes

* add criteria to exclude PR author from review buckets
* sync org throwed error because of unsupported case in liwi dependency

Version bump for dependency: reviewflow-modules


## [6.10.0](https://github.com/christophehurpeau/reviewflow/compare/v6.9.0...v6.10.0) (2026-09-14)

### Features

* prepare for vscode extension

Version bump for dependency: reviewflow-modules


## [6.8.4](https://github.com/christophehurpeau/reviewflow/compare/v6.8.3...v6.8.4) (2026-09-11)

Version bump for dependency: reviewflow-modules


## [6.8.0](https://github.com/christophehurpeau/reviewflow/compare/v6.7.0...v6.8.0) (2026-09-11)

### Features

* align and improve dashboard slack and webapp
* enhance PR bucket functionality with new sorting, indexing, and UI improvements
* start review button to avoid multiple review starting on the same team

### Bug Fixes

* fixes on urls and missing dates and missing authors/assignees with better harmonized format
* **webapp:** ignore pending checks excluded by configuration

Version bump for dependency: reviewflow-modules


## [6.6.0](https://github.com/christophehurpeau/reviewflow/compare/v6.5.0...v6.6.0) (2026-08-15)

### Features

* implement repository deletion and archiving handling

Version bump for dependency: reviewflow-modules


## [6.5.0](https://github.com/christophehurpeau/reviewflow/compare/v6.4.0...v6.5.0) (2026-08-15)

### Features

* support accounts instead of organizations in PR queries and filters

Version bump for dependency: reviewflow-modules


## [6.4.0](https://github.com/christophehurpeau/reviewflow/compare/v6.3.2...v6.4.0) (2026-08-15)

### Features

* better webapp and split servers

Version bump for dependency: reviewflow-modules


