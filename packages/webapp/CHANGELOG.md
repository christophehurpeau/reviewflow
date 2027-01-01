# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.1.0](https://github.com/christophehurpeau/reviewflow/compare/v9.0.0...v9.1.0) (2027-01-01)

### Features

* **webapp:** link to where reviewflow is installed and given repositories

Version bump for dependency: @reviewflow/modules


## [9.0.0](https://github.com/christophehurpeau/reviewflow/compare/v8.8.0...v9.0.0) (2027-01-01)

### ⚠ BREAKING CHANGES

* **deps:** `@reviewflow/ui` needs `alouette` 27.7, `alouette-editor` 0.7 and `alouette-file-tree` 0.3.
* **ui:** `alouette-file-tree` is a new peer dependency, whose sources
  the app's css has to scan, and `alouette` 27.5 and `alouette-editor` 0.5 are
  required.
* **deps:** update alouette to 27.12.0 ([#1434](https://github.com/christophehurpeau/reviewflow/issues/1434))

### Features

* **app-expo:** merge, re-request, review changes and decline from the board
* **app:** show what was just done in the board before reviewflow does
* decline a review request from its slack message ([#1428](https://github.com/christophehurpeau/reviewflow/issues/1428))
* **deps:** update alouette to 27.12.0 ([#1434](https://github.com/christophehurpeau/reviewflow/issues/1434))
* **deps:** update alouette to 27.7.0
* **deps:** update dependency @tanstack/react-query to v5.109.0 ([#1397](https://github.com/christophehurpeau/reviewflow/issues/1397))
* desktop app for macOS, Windows and Linux ([#1430](https://github.com/christophehurpeau/reviewflow/issues/1430))
* link a reviewer asked again to the changes since their last review ([#1422](https://github.com/christophehurpeau/reviewflow/issues/1422))
* link failed checks in the pull request lists and the slack home
* merge from the slack message of an approval ([#1421](https://github.com/christophehurpeau/reviewflow/issues/1421))
* offer in slack to re-request a review once commits are pushed ([#1423](https://github.com/christophehurpeau/reviewflow/issues/1423))
* **ui:** use the file trees of alouette-file-tree
* **webapp:** confirm a merge asked from slack under the pull request's diff
* **webapp:** merge from the pull request lists ([#1426](https://github.com/christophehurpeau/reviewflow/issues/1426))
* **webapp:** re-request a review from the pull request lists ([#1429](https://github.com/christophehurpeau/reviewflow/issues/1429))
* **webapp:** review changes and decline a review from the lists
* **webapp:** show what was just done in the lists before the server does

Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

### Features

* **reviewflow:** assign a bot's pull request to its reviewer

Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

### Features

* **deps:** update alouette ([#1385](https://github.com/christophehurpeau/reviewflow/issues/1385))

Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.5.0](https://github.com/christophehurpeau/reviewflow/compare/v8.4.0...v8.5.0) (2026-12-27)

### Features

* exit without mongo and check what websocket clients send ([#1390](https://github.com/christophehurpeau/reviewflow/issues/1390))
* **webapp:** stack the merged pull requests by account across accounts

Version bump for dependency: @reviewflow/modules


## [8.4.0](https://github.com/christophehurpeau/reviewflow/compare/v8.3.0...v8.4.0) (2026-12-27)

### Features

* **deps:** update liwi to v17 ([#1386](https://github.com/christophehurpeau/reviewflow/issues/1386))
* **webapp:** add a last 7 days range to the stats, per day only

Version bump for dependency: @reviewflow/modules


## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update liwi to v16 and nightingale to v19
* **webapp:** filter the notifications by account and type
* **webapp:** walk the list a pull request was opened from

### Bug Fixes

* enable auto-merge from the list only on the head it shows
* keep the drafts of a pull request to the account that wrote them
* limit the lists of the account options
* refuse to save options changed since the form was opened
* **reviewflow:** bind approbations to the code they were given for
* **reviewflow:** count a request for changes from someone with write access only
* **webapp:** open only web links from a pull request row
* **webapp:** show the stats filters as active whenever they filter

Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

### Features

* list the review requests in a notifications page of the webapp
* show the review load, results and waiting pull requests in the stats
* **webapp:** let each user choose where pull requests open
* **webapp:** open the pull request in the webapp once its review is started
* **webapp:** show and edit a pull request in the webapp

Version bump for dependency: @reviewflow/modules
Version bump for dependency: @reviewflow/ui


## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* send a direct message for a mention in an issue comment
* show the cycle time of pull requests in the stats
* show the filters as chips naming the filter over its value
* use the async actions and decision bar of alouette 27

Version bump for dependency: @reviewflow/modules


## [8.0.0](https://github.com/christophehurpeau/reviewflow/compare/v7.21.0...v8.0.0) (2026-12-26)

### ⚠ BREAKING CHANGES

* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))

### Features

* say what blocks the pull request in its comment, with an animation
* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))
* **webapp:** filter the stats repositories by typing
* **webapp:** redraw the merged animation of the comment

## [7.20.0](https://github.com/christophehurpeau/reviewflow/compare/v7.19.0...v7.20.0) (2026-12-25)

### Features

* show pull request stats over time

Version bump for dependency: @reviewflow/modules


## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update alouette to 26.5.0 and react-hook-form to 7.94.0 ([#1359](https://github.com/christophehurpeau/reviewflow/issues/1359))
* **deps:** update liwi ([#1357](https://github.com/christophehurpeau/reviewflow/issues/1357))
* **reviewflow:** request reviews of an auto-approve label pull request only once its approval fails ([#1352](https://github.com/christophehurpeau/reviewflow/issues/1352))

Version bump for dependency: @reviewflow/modules


## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* **deps:** update alouette to 26.4.0
* pick skip-ci when enabling auto-merge from the app and the webapp
* show the author's avatar in the pull request lists

Version bump for dependency: @reviewflow/modules


## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

### Features

* post in a slack channel when a pull request approved on a label is merged ([#1351](https://github.com/christophehurpeau/reviewflow/issues/1351))
* show the sync repository's refused commits in the webapp

Version bump for dependency: @reviewflow/modules


## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Features

* approve on label with several rules, each with its own teams
* document reviewflow.json in a JSON Schema and a generated doc
* edit the account's labels and show the labels of each repository
* move the last code configs to the account options
* store the default options of the pull request comment per account
* store the labels per account instead of in the code configs
* store the remaining code config options per account
* **webapp:** pick a label's color with the browser's color picker
* **webapp:** split account settings into preferences and configuration

### Bug Fixes

* **webapp:** show list fields without per-item headings and keep the last button's shadow in option modals

Version bump for dependency: @reviewflow/modules


## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

### Features

* edit account options from the webapp server
* refuse archived repositories in account options and record when the sync was last known equal
* **webapp:** edit account options and their repository sync

### Bug Fixes

* **webapp:** word the code config apart from the account options, and wait for the options modal to show in stories

Version bump for dependency: @reviewflow/modules


## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

### Features

* serve label colors, reviewer avatars and the commit count in the api

Version bump for dependency: @reviewflow/modules


## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Features

* list and sign out sessions, require a recent sign in to mint tokens

### Bug Fixes

* **webapp:** confirm before starting a review from a link
* **webapp:** show only known error codes on the landing page

Version bump for dependency: @reviewflow/modules


## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

### Features

* make the merge-by setting configurable per organization
* **reviewflow:** credit commit message co-authors and bot pull request approvers in the squash commit

Version bump for dependency: @reviewflow/modules


## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **deps:** update liwi to v15.3.0 ([#1308](https://github.com/christophehurpeau/reviewflow/issues/1308))
* **webapp-server:** add an operation enabling auto-merge with the user's token
* **webapp:** add the merge-by user setting
* **webapp:** enable auto-merge in my name from my own pull request rows

Version bump for dependency: @reviewflow/modules


## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* **deps:** update dependency alouette to v26.1.0 ([#1306](https://github.com/christophehurpeau/reviewflow/issues/1306))
* hold live pull request lists still under the pointer ([#1315](https://github.com/christophehurpeau/reviewflow/issues/1315))

### Bug Fixes

* list hold follow-ups once stories render styled ([#1318](https://github.com/christophehurpeau/reviewflow/issues/1318))

Version bump for dependency: @reviewflow/modules


## [7.0.0](https://github.com/christophehurpeau/reviewflow/compare/v6.34.1...v7.0.0) (2026-11-20)

### Bug Fixes

* **deps:** update dependency tailwindcss to v4.3.5 ([#1276](https://github.com/christophehurpeau/reviewflow/issues/1276))

## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **app:** repository workspace with live updates and a files editor
* **deps:** update liwi to v15.2.0 ([#1269](https://github.com/christophehurpeau/reviewflow/issues/1269))

Version bump for dependency: @reviewflow/modules


## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

### Features

* split the closed pull requests by day

Version bump for dependency: @reviewflow/modules


## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

Version bump for dependency: @reviewflow/modules


## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

### Features

* **webapp:** add a compact density option
* **webapp:** explain why creating a personal token is disabled
* **webapp:** resolve the system color mode in css

### Bug Fixes

* **deps:** update storybook and @storybook/addon-vitest to v10.6.2 [security] ([#1232](https://github.com/christophehurpeau/reviewflow/issues/1232))
* **deps:** update vitest to v4.1.12 [security] ([#1240](https://github.com/christophehurpeau/reviewflow/issues/1240))

## [6.21.0](https://github.com/christophehurpeau/reviewflow/compare/v6.20.0...v6.21.0) (2026-10-18)

Version bump for dependency: reviewflow-modules


## [6.20.0](https://github.com/christophehurpeau/reviewflow/compare/v6.19.0...v6.20.0) (2026-10-18)

Version bump for dependency: reviewflow-modules


## [6.19.0](https://github.com/christophehurpeau/reviewflow/compare/v6.18.0...v6.19.0) (2026-10-18)

### Bug Fixes

* **webapp:** align contact link with the not-enabled message text

Version bump for dependency: reviewflow-modules


## [6.18.0](https://github.com/christophehurpeau/reviewflow/compare/v6.17.0...v6.18.0) (2026-10-18)

### Features

* gate live updates and the read API behind per-account paid features
* show the token controls disabled with a message when the API is not enabled

Version bump for dependency: reviewflow-modules


## [6.17.0](https://github.com/christophehurpeau/reviewflow/compare/v6.16.1...v6.17.0) (2026-10-18)

### Features

* lower the per user live subscription limit to 45, reword the paused notice
* tell the user when live updates are paused
* tell the user which live subscription limit paused their updates

Version bump for dependency: reviewflow-modules


## [6.15.0](https://github.com/christophehurpeau/reviewflow/compare/v6.14.0...v6.15.0) (2026-10-16)

### Features

* ask to sign in to slack again when the user token was revoked
* **modules:** show unresolved review threads on pull request rows
* send a slack dm on merge conflict, struck through once resolved
* track unresolved review threads on prs
* **webapp-server:** add GET /api/board/v1 and /api/board-bucket/v1

Version bump for dependency: reviewflow-modules


## [6.14.0](https://github.com/christophehurpeau/reviewflow/compare/v6.13.0...v6.14.0) (2026-10-12)

### Features

* add personal api tokens
* let org owners allow personal api tokens

Version bump for dependency: reviewflow-modules


## [6.13.0](https://github.com/christophehurpeau/reviewflow/compare/v6.12.0...v6.13.0) (2026-10-12)

### Features

* **deps:** upgrade liwi to 14 and drop the local prs writer

Version bump for dependency: reviewflow-modules


## [6.12.0](https://github.com/christophehurpeau/reviewflow/compare/v6.11.0...v6.12.0) (2026-10-03)

### Features

* **webapp:** add favicon and regenerate logos with the palette on build:theme
* **webapp:** migrate to alouette 24 and the sidebar app layout
* **webapp:** redesign landing page
* **webapp:** tint list section titles with the accent, not only the icon
* **webapp:** update alouette to 23.0.0
* **webapp:** use the checks mark as header brand logo

### Bug Fixes

* **deps:** update storybook react-native to 10.6.0 for valibot alert ([#1217](https://github.com/christophehurpeau/reviewflow/issues/1217))
* **webapp:** give pr rows with actions a listitem role
* **webapp:** show connection banner only on signed in connection drops

## [6.11.0](https://github.com/christophehurpeau/reviewflow/compare/v6.10.0...v6.11.0) (2026-09-24)

### Features

* update icons

### Bug Fixes

* sync org throwed error because of unsupported case in liwi dependency

Version bump for dependency: reviewflow-modules


## [6.10.0](https://github.com/christophehurpeau/reviewflow/compare/v6.9.0...v6.10.0) (2026-09-14)

### Features

* minor cosmetic changes in webapp
* prepare for vscode extension
* update alouette

Version bump for dependency: reviewflow-modules


## [6.8.4](https://github.com/christophehurpeau/reviewflow/compare/v6.8.3...v6.8.4) (2026-09-11)

### Bug Fixes

* do not start a review twice from one click

Version bump for dependency: reviewflow-modules


## [6.8.2](https://github.com/christophehurpeau/reviewflow/compare/v6.8.1...v6.8.2) (2026-09-11)

Note: no notable changes


## [6.8.1](https://github.com/christophehurpeau/reviewflow/compare/v6.8.0...v6.8.1) (2026-09-11)

### Bug Fixes

* move storybook generation inside production check to prevent loading in production builds

## [6.8.0](https://github.com/christophehurpeau/reviewflow/compare/v6.7.0...v6.8.0) (2026-09-11)

### Features

* align and improve dashboard slack and webapp
* enhance PR bucket functionality with new sorting, indexing, and UI improvements
* implement ColorModeProvider and integrate into layout and header components
* improve slack blocks by reverting some changes and improving others
* start review button to avoid multiple review starting on the same team
* update alouette
* visual improvements

### Bug Fixes

* fixes on urls and missing dates and missing authors/assignees with better harmonized format
* **webapp:** ignore pending checks excluded by configuration

Version bump for dependency: reviewflow-modules


## [6.7.0](https://github.com/christophehurpeau/reviewflow/compare/v6.6.0...v6.7.0) (2026-08-16)

### Features

* add webapp URL configuration and legacy redirects
* custom palette

### Bug Fixes

* update icon type to SVGIconElement in LandingScreen

## [6.6.0](https://github.com/christophehurpeau/reviewflow/compare/v6.5.0...v6.6.0) (2026-08-15)

### Features

* **deps:** update dependency alouette to v22.6.0 ([#1200](https://github.com/christophehurpeau/reviewflow/issues/1200))
* implement repository deletion and archiving handling

### Bug Fixes

* **deps:** update dependency react-native-reanimated to v4.5.3 ([#1195](https://github.com/christophehurpeau/reviewflow/issues/1195))
* **deps:** update react monorepo to v19.2.8 ([#1198](https://github.com/christophehurpeau/reviewflow/issues/1198))

Version bump for dependency: reviewflow-modules


## [6.5.0](https://github.com/christophehurpeau/reviewflow/compare/v6.4.0...v6.5.0) (2026-08-15)

### Features

* adjust spacing and font size in PR row component for improved layout
* support accounts instead of organizations in PR queries and filters

### Bug Fixes

* **deps:** update dependency react-native-svg to v15.15.5 ([#1196](https://github.com/christophehurpeau/reviewflow/issues/1196))

Version bump for dependency: reviewflow-modules


## [6.4.0](https://github.com/christophehurpeau/reviewflow/compare/v6.3.2...v6.4.0) (2026-08-15)

### Features

* better webapp and split servers

Version bump for dependency: reviewflow-modules


