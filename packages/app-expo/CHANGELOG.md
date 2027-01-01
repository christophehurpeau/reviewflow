# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.0.0](https://github.com/christophehurpeau/reviewflow/compare/v8.8.0...v9.0.0) (2027-01-01)

### ⚠ BREAKING CHANGES

* **deps:** `@reviewflow/ui` needs `alouette` 27.7, `alouette-editor` 0.7 and `alouette-file-tree` 0.3.
* **ui:** `alouette-file-tree` is a new peer dependency, whose sources
  the app's css has to scan, and `alouette` 27.5 and `alouette-editor` 0.5 are
  required.
* **deps:** update alouette to 27.12.0 ([#1434](https://github.com/christophehurpeau/reviewflow/issues/1434))

### Features

* **app-expo:** merge, re-request, review changes and decline from the board
* **app:** commit some of a checkout's uncommitted files ([#1410](https://github.com/christophehurpeau/reviewflow/issues/1410))
* **app:** create a worktree from a branch or a pull request ([#1416](https://github.com/christophehurpeau/reviewflow/issues/1416))
* **app:** list the repositories with work in progress first, with search and pull ([#1405](https://github.com/christophehurpeau/reviewflow/issues/1405))
* **app:** search a repository's worktrees and branches, and clean up the finished ones ([#1407](https://github.com/christophehurpeau/reviewflow/issues/1407))
* **deps:** update alouette to 27.12.0 ([#1434](https://github.com/christophehurpeau/reviewflow/issues/1434))
* **deps:** update alouette to 27.7.0
* **deps:** update dependency @tanstack/react-query to v5.109.0 ([#1397](https://github.com/christophehurpeau/reviewflow/issues/1397))
* desktop app for macOS, Windows and Linux ([#1430](https://github.com/christophehurpeau/reviewflow/issues/1430))
* **ui:** use the file trees of alouette-file-tree

### Bug Fixes

* **app-expo:** remove the back button of the settings ([#1431](https://github.com/christophehurpeau/reviewflow/issues/1431))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

### Features

* **deps:** update alouette ([#1385](https://github.com/christophehurpeau/reviewflow/issues/1385))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Bug Fixes

* merge and approve only what the screen showed

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

Version bump for dependency: @reviewflow/ui


## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* show the filters as chips naming the filter over its value

### Bug Fixes

* **deps:** update dependency @tanstack/react-query to v5.108.9 ([#1363](https://github.com/christophehurpeau/reviewflow/issues/1363))

Version bump for dependency: @reviewflow/ui


## [8.0.0](https://github.com/christophehurpeau/reviewflow/compare/v7.21.0...v8.0.0) (2026-12-26)

### ⚠ BREAKING CHANGES

* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))

### Features

* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))

Version bump for dependency: @reviewflow/ui


## [7.21.0](https://github.com/christophehurpeau/reviewflow/compare/v7.20.0...v7.21.0) (2026-12-25)

Version bump for dependency: @reviewflow/ui


## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update alouette to 26.5.0 and react-hook-form to 7.94.0 ([#1359](https://github.com/christophehurpeau/reviewflow/issues/1359))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* **deps:** update alouette to 26.4.0
* pick skip-ci when enabling auto-merge from the app and the webapp

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

Version bump for dependency: @reviewflow/ui


## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.14.1](https://github.com/christophehurpeau/reviewflow/compare/v7.14.0...v7.14.1) (2026-12-13)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.14.0](https://github.com/christophehurpeau/reviewflow/compare/v7.13.0...v7.14.0) (2026-12-13)

### Features

* **app:** previous and next pull request of the board list on the pull request screen
* **ui:** show failing checks in the side card and while the pull request loads

### Bug Fixes

* **app-expo:** read reviewflow's copy again when the pull request's detail changes

### Performance Improvements

* **app:** skip re-reading a part whose last read shows the reviewflow change

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

### Features

* **app-expo:** head the pull request with reviewflow's copy and read its checks from reviewflow
* **app-expo:** read ahead only reviewflow's copy of the first requested reviews, and head a pull request with its board row
* **app-expo:** read the first two requested reviews ahead, and a pull request as soon as it is pressed
* **app-expo:** show reviewflow's copy of a pull request until GitHub answers

### Performance Improvements

* **app-expo:** ask GitHub again only for the parts reviewflow says changed, and for candidates only on the conversation tab

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Bug Fixes

* **app:** require the app header on api requests naming no site
* **deps:** update dependency @tanstack/react-query to v5.108.7 ([#1332](https://github.com/christophehurpeau/reviewflow/issues/1332))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.11.0](https://github.com/christophehurpeau/reviewflow/compare/v7.10.0...v7.11.0) (2026-12-12)

### Bug Fixes

* **deps:** update dependency @tanstack/react-query to v5.108.6 ([#1324](https://github.com/christophehurpeau/reviewflow/issues/1324))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* **deps:** update dependency @tanstack/react-query to v5.108.4 ([#1305](https://github.com/christophehurpeau/reviewflow/issues/1305))
* **deps:** update dependency alouette to v26.1.0 ([#1306](https://github.com/christophehurpeau/reviewflow/issues/1306))
* hold live pull request lists still under the pointer ([#1315](https://github.com/christophehurpeau/reviewflow/issues/1315))

### Bug Fixes

* **app-expo:** give the started reviews query a queryFn

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.7.0](https://github.com/christophehurpeau/reviewflow/compare/v7.6.0...v7.7.0) (2026-12-01)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.6.0](https://github.com/christophehurpeau/reviewflow/compare/v7.5.0...v7.6.0) (2026-11-30)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.5.0](https://github.com/christophehurpeau/reviewflow/compare/v7.4.0...v7.5.0) (2026-11-26)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.4.0](https://github.com/christophehurpeau/reviewflow/compare/v7.3.0...v7.4.0) (2026-11-23)

Version bump for dependency: @reviewflow/ui


## [7.3.0](https://github.com/christophehurpeau/reviewflow/compare/v7.2.0...v7.3.0) (2026-11-23)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.2.0](https://github.com/christophehurpeau/reviewflow/compare/v7.1.0...v7.2.0) (2026-11-23)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [7.1.0](https://github.com/christophehurpeau/reviewflow/compare/v7.0.0...v7.1.0) (2026-11-20)

Version bump for dependency: @reviewflow/ui


## [7.0.0](https://github.com/christophehurpeau/reviewflow/compare/v6.34.1...v7.0.0) (2026-11-20)

### Bug Fixes

* **deps:** update dependency tailwindcss to v4.3.5 ([#1276](https://github.com/christophehurpeau/reviewflow/issues/1276))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.34.1](https://github.com/christophehurpeau/reviewflow/compare/v6.34.0...v6.34.1) (2026-11-15)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **app:** clone a repository without checkout into a repositories folder
* **app:** repository workspace with live updates and a files editor

### Bug Fixes

* **app-expo:** pre-bundle the diff worker so storybook tests do not reload mid-run

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.33.0](https://github.com/christophehurpeau/reviewflow/compare/v6.32.0...v6.33.0) (2026-11-15)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.31.0](https://github.com/christophehurpeau/reviewflow/compare/v6.30.1...v6.31.0) (2026-11-12)

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.30.1](https://github.com/christophehurpeau/reviewflow/compare/v6.30.0...v6.30.1) (2026-11-09)

Version bump for dependency: @reviewflow/ui


## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* **app:** run on linux ([#1256](https://github.com/christophehurpeau/reviewflow/issues/1256))
* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.29.0](https://github.com/christophehurpeau/reviewflow/compare/v6.28.0...v6.29.0) (2026-11-09)

### Features

* **app:** show a branch's pull requests, merged ones included, on the branch and checkout screens
* **app:** show a local branch's merged or closed pull request in the repository list, from reviewflow

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.28.0](https://github.com/christophehurpeau/reviewflow/compare/v6.27.0...v6.28.0) (2026-11-08)

Version bump for dependency: @reviewflow/ui


## [6.27.0](https://github.com/christophehurpeau/reviewflow/compare/v6.26.0...v6.27.0) (2026-11-08)

### Features

* **app:** branch screen, and pressable branch rows opening it or their checkout
* **app:** edit the repositories folder (defaultRepoPath) in settings
* **app:** list the configured repositories and diff their checked-out branch
* **app:** open a checkout on its uncommitted changes, branch or history
* **app:** open the repository screen from a pull request's repository name
* **app:** pull a checked-out branch from the repository screen, board-style pull request rows
* **app:** recent commits, pull and push, and checkouts found under the repositories folder
* **app:** remove a worktree from the repository screen
* **app:** repository screen with worktrees, branches and their pull requests
* **app:** several repositories folders, autodiscover, cached scan
* **sdk:** read worktrees, local branches and open pull requests of a repository
* **ui:** branch diff view, a checked-out branch against its base

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.26.0](https://github.com/christophehurpeau/reviewflow/compare/v6.25.0...v6.26.0) (2026-11-08)

### Features

* **ui:** status accents slot, violet merged in the app

Version bump for dependency: @reviewflow/ui


## [6.25.0](https://github.com/christophehurpeau/reviewflow/compare/v6.24.0...v6.25.0) (2026-11-08)

### Features

* **app:** find checkouts under defaultRepoPath, ~/dev/ by default
* **app:** settings in cards, two columns on a large screen
* **ui:** custom diff font
* **ui:** diff settings section, used by the app's settings
* **ui:** reviewflow code theme by role, GitHub-like, also in the editors
* **ui:** reviewflow diff theme and alouette mono font, both by default
* **ui:** tooltips on icon buttons, default tab by viewer role

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.24.0](https://github.com/christophehurpeau/reviewflow/compare/v6.23.0...v6.24.0) (2026-11-08)

### Features

* **ui:** fold files changed into the review tab

### Bug Fixes

* **ui:** size the split diff to the screen, not the window

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.23.0](https://github.com/christophehurpeau/reviewflow/compare/v6.22.2...v6.23.0) (2026-11-08)

### Features

* **app:** expand ~ in checkout paths of config.json

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


## [6.22.2](https://github.com/christophehurpeau/reviewflow/compare/v6.22.1...v6.22.2) (2026-11-08)

Version bump for dependency: @reviewflow/ui


## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

### Features

* add the local review app

Version bump for dependency: @reviewflow/sdk
Version bump for dependency: @reviewflow/ui


