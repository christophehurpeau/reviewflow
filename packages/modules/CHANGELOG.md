# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.1.0](https://github.com/christophehurpeau/reviewflow/compare/v9.0.0...v9.1.0) (2027-01-01)

### Features

* **webapp:** link to where reviewflow is installed and given repositories

## [9.0.0](https://github.com/christophehurpeau/reviewflow/compare/v8.8.0...v9.0.0) (2027-01-01)

### Features

* **app:** show what was just done in the board before reviewflow does
* decline a review request from its slack message ([#1428](https://github.com/christophehurpeau/reviewflow/issues/1428))
* link failed checks in the pull request lists and the slack home
* **webapp-server:** tell in the api what the viewer may do on a pull request
* **webapp:** merge from the pull request lists ([#1426](https://github.com/christophehurpeau/reviewflow/issues/1426))
* **webapp:** re-request a review from the pull request lists ([#1429](https://github.com/christophehurpeau/reviewflow/issues/1429))
* **webapp:** review changes and decline a review from the lists
* **webapp:** show what was just done in the lists before the server does

### Bug Fixes

* **webapp:** offer no review to start on a row already started

Version bump for dependency: @reviewflow/sdk


## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

### Features

* **reviewflow:** assign a bot's pull request to its reviewer

Version bump for dependency: @reviewflow/sdk


## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

Version bump for dependency: @reviewflow/sdk


## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

Version bump for dependency: @reviewflow/sdk


## [8.5.0](https://github.com/christophehurpeau/reviewflow/compare/v8.4.0...v8.5.0) (2026-12-27)

### Features

* exit without mongo and check what websocket clients send ([#1390](https://github.com/christophehurpeau/reviewflow/issues/1390))
* **webapp:** stack the merged pull requests by account across accounts

## [8.4.0](https://github.com/christophehurpeau/reviewflow/compare/v8.3.0...v8.4.0) (2026-12-27)

### Features

* **deps:** update liwi to v17 ([#1386](https://github.com/christophehurpeau/reviewflow/issues/1386))
* **webapp:** add a last 7 days range to the stats, per day only

## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update liwi to v16 and nightingale to v19
* **webapp:** filter the notifications by account and type
* **webapp:** walk the list a pull request was opened from

### Bug Fixes

* enable auto-merge from the list only on the head it shows
* limit the lists of the account options
* look labels up by name instead of scanning them for each entry
* match name patterns in linear time
* refuse to save options changed since the form was opened
* **reviewflow:** bind approbations to the code they were given for
* **reviewflow:** count a request for changes from someone with write access only
* **reviewflow:** match slack members by github id and escape names
* **webapp-server:** bind sign ins to who started them and end sockets with their session
* **webapp-server:** limit what one user can ask of the server and of github

Version bump for dependency: @reviewflow/sdk


## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

### Features

* list the review requests in a notifications page of the webapp
* show the review load, results and waiting pull requests in the stats
* **webapp-server:** read and edit pull requests on GitHub as the signed-in user
* **webapp:** let each user choose where pull requests open

## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* send a direct message for a mention in an issue comment
* show the cycle time of pull requests in the stats

## [7.20.0](https://github.com/christophehurpeau/reviewflow/compare/v7.19.0...v7.20.0) (2026-12-25)

### Features

* show pull request stats over time

## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update liwi ([#1357](https://github.com/christophehurpeau/reviewflow/issues/1357))
* **reviewflow:** request reviews of an auto-approve label pull request only once its approval fails ([#1352](https://github.com/christophehurpeau/reviewflow/issues/1352))

## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* pick skip-ci when enabling auto-merge from the app and the webapp

## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

### Features

* post in a slack channel when a pull request approved on a label is merged ([#1351](https://github.com/christophehurpeau/reviewflow/issues/1351))
* show the sync repository's refused commits in the webapp

## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Features

* approve on label with several rules, each with its own teams
* document reviewflow.json in a JSON Schema and a generated doc
* edit the account's labels and show the labels of each repository
* move the last code configs to the account options
* store the default options of the pull request comment per account
* store the labels per account instead of in the code configs
* store the remaining code config options per account

### Bug Fixes

* **sdk:** list a reviewer whose latest review was dismissed, to re-request it

## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

### Features

* edit account options from the webapp server
* refuse archived repositories in account options and record when the sync was last known equal
* store account options per account instead of in the code configs

### Bug Fixes

* read auto-approve authors' logins from GitHub by id

## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

### Features

* serve label colors, reviewer avatars and the commit count in the api

## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Features

* list and sign out sessions, require a recent sign in to mint tokens

### Bug Fixes

* **webapp:** confirm before starting a review from a link
* **webapp:** show only known error codes on the landing page

## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

### Features

* make the merge-by setting configurable per organization

## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **deps:** update liwi to v15.3.0 ([#1308](https://github.com/christophehurpeau/reviewflow/issues/1308))
* **webapp-server:** add an operation enabling auto-merge with the user's token
* **webapp:** add the merge-by user setting
* **webapp:** enable auto-merge in my name from my own pull request rows

## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* hold live pull request lists still under the pointer ([#1315](https://github.com/christophehurpeau/reviewflow/issues/1315))

## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **deps:** update liwi to v15.2.0 ([#1269](https://github.com/christophehurpeau/reviewflow/issues/1269))

## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

### Features

* split the closed pull requests by day

## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

## [6.21.0](https://github.com/christophehurpeau/reviewflow/compare/v6.20.0...v6.21.0) (2026-10-18)

### Features

* store check run and status details and expose them in the read api

## [6.20.0](https://github.com/christophehurpeau/reviewflow/compare/v6.19.0...v6.20.0) (2026-10-18)

### Features

* expose labels, review comment and body edit dates in the read api

## [6.19.0](https://github.com/christophehurpeau/reviewflow/compare/v6.18.0...v6.19.0) (2026-10-18)

### Features

* store baseSha and expose it in the read api

## [6.18.0](https://github.com/christophehurpeau/reviewflow/compare/v6.17.0...v6.18.0) (2026-10-18)

### Features

* gate live updates and the read API behind per-account paid features

## [6.17.0](https://github.com/christophehurpeau/reviewflow/compare/v6.16.1...v6.17.0) (2026-10-18)

### Features

* record the last conversation comment activity on pull requests
* tell the user when live updates are paused
* tell the user which live subscription limit paused their updates

## [6.15.0](https://github.com/christophehurpeau/reviewflow/compare/v6.14.0...v6.15.0) (2026-10-16)

### Features

* ask to sign in to slack again when the user token was revoked
* **core:** add PrDetail, the read api pull request shape
* **modules:** show unresolved review threads on pull request rows
* record mergeable on prs, reset it when the base branch moves
* track unresolved review threads on prs
* **webapp-server:** add GET /api/board/v1 and /api/board-bucket/v1

## [6.14.0](https://github.com/christophehurpeau/reviewflow/compare/v6.13.0...v6.14.0) (2026-10-12)

### Features

* add personal api tokens
* let org owners allow personal api tokens

## [6.13.0](https://github.com/christophehurpeau/reviewflow/compare/v6.12.0...v6.13.0) (2026-10-12)

### Features

* **deps:** upgrade liwi to 14 and drop the local prs writer

## [6.11.0](https://github.com/christophehurpeau/reviewflow/compare/v6.10.0...v6.11.0) (2026-09-24)

### Bug Fixes

* sync org throwed error because of unsupported case in liwi dependency

## [6.10.0](https://github.com/christophehurpeau/reviewflow/compare/v6.9.0...v6.10.0) (2026-09-14)

### Features

* prepare for vscode extension

## [6.8.4](https://github.com/christophehurpeau/reviewflow/compare/v6.8.3...v6.8.4) (2026-09-11)

### Bug Fixes

* missing creator and add tests

## [6.8.0](https://github.com/christophehurpeau/reviewflow/compare/v6.7.0...v6.8.0) (2026-09-11)

### Features

* align and improve dashboard slack and webapp
* improve slack blocks by reverting some changes and improving others
* start review button to avoid multiple review starting on the same team

### Bug Fixes

* fixes on urls and missing dates and missing authors/assignees with better harmonized format
* **webapp:** ignore pending checks excluded by configuration

## [6.6.0](https://github.com/christophehurpeau/reviewflow/compare/v6.5.0...v6.6.0) (2026-08-15)

### Features

* implement repository deletion and archiving handling

## [6.5.0](https://github.com/christophehurpeau/reviewflow/compare/v6.4.0...v6.5.0) (2026-08-15)

### Features

* support accounts instead of organizations in PR queries and filters

## [6.4.0](https://github.com/christophehurpeau/reviewflow/compare/v6.3.2...v6.4.0) (2026-08-15)

### Features

* better webapp and split servers

