# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.0.0](https://github.com/christophehurpeau/reviewflow/compare/v8.8.0...v9.0.0) (2027-01-01)

### Features

* **app-expo:** merge, re-request, review changes and decline from the board
* **app:** commit some of a checkout's uncommitted files ([#1410](https://github.com/christophehurpeau/reviewflow/issues/1410))
* **app:** create a worktree from a branch or a pull request ([#1416](https://github.com/christophehurpeau/reviewflow/issues/1416))
* **app:** list the repositories with work in progress first, with search and pull ([#1405](https://github.com/christophehurpeau/reviewflow/issues/1405))
* **app:** search a repository's worktrees and branches, and clean up the finished ones ([#1407](https://github.com/christophehurpeau/reviewflow/issues/1407))
* **app:** show what was just done in the board before reviewflow does
* **deps:** update dependency oxc-parser to v0.165.1 ([#1424](https://github.com/christophehurpeau/reviewflow/issues/1424))
* desktop app for macOS, Windows and Linux ([#1430](https://github.com/christophehurpeau/reviewflow/issues/1430))
* link a reviewer asked again to the changes since their last review ([#1422](https://github.com/christophehurpeau/reviewflow/issues/1422))
* offer in slack to re-request a review once commits are pushed ([#1423](https://github.com/christophehurpeau/reviewflow/issues/1423))
* **webapp:** re-request a review from the pull request lists ([#1429](https://github.com/christophehurpeau/reviewflow/issues/1429))

### Bug Fixes

* do not show GitHub's refusal of the base branch protections

## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

### Bug Fixes

* **sdk:** show the images of a private repository's pull request

## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

### Features

* **ui:** show the images of a checkout

## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

### Features

* **ui:** ask an agent about a pull request

### Bug Fixes

* **core:** keep reviewed open pull requests in the stream scope

## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update dependency oxc-parser to v0.164.0 ([#1374](https://github.com/christophehurpeau/reviewflow/issues/1374))

### Bug Fixes

* bound what a comment costs to read and commit only a suggestion it shows
* **deps:** update dependency @tanstack/markdown to v1.2.4 ([#1383](https://github.com/christophehurpeau/reviewflow/issues/1383))
* merge and approve only what the screen showed
* **sdk:** analyze the sources of a pull request in a bounded process of its own
* **sdk:** read crafted paths, commits and branch names for what they are
* show every file and line of a crafted patch

## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **reviewflow:** request reviews of an auto-approve label pull request only once its approval fails ([#1352](https://github.com/christophehurpeau/reviewflow/issues/1352))

### Bug Fixes

* **deps:** update dependency @tanstack/markdown to v1.2.3 ([#1361](https://github.com/christophehurpeau/reviewflow/issues/1361))

## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* **app:** merge a blocked pull request as an admin
* **app:** pick reviewers from a filterable panel, with avatars
* discard approved uncommitted files when removing a worktree
* pick skip-ci when enabling auto-merge from the app and the webapp
* show the author's avatar in the pull request lists

## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Bug Fixes

* **sdk:** list a reviewer whose latest review was dismissed, to re-request it

## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

### Performance Improvements

* **sdk:** parse impacts bindings in a worker thread, abortable

## [7.14.1](https://github.com/christophehurpeau/reviewflow/compare/v7.14.0...v7.14.1) (2026-12-13)

### Bug Fixes

* **sdk:** export partFingerprint again, which vigie's daemon keys its cached reads with

## [7.14.0](https://github.com/christophehurpeau/reviewflow/compare/v7.13.0...v7.14.0) (2026-12-13)

### Features

* **ui:** show failing checks as the pull request status
* **ui:** show failing checks in the side card and while the pull request loads

### Performance Improvements

* **app:** skip re-reading a part whose last read shows the reviewflow change

## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

### Features

* **app-expo:** head the pull request with reviewflow's copy and read its checks from reviewflow
* **app-expo:** read ahead only reviewflow's copy of the first requested reviews, and head a pull request with its board row
* **app-expo:** read the first two requested reviews ahead, and a pull request as soon as it is pressed
* **app-expo:** show reviewflow's copy of a pull request until GitHub answers
* **app:** drop a pull request from the review requests as soon as the viewer reviews it
* **sdk:** read a pull request from a request's fields or from its GitHub url
* **ui:** only comment when reviewing a closed or merged pull request

### Bug Fixes

* **sdk:** export PullRequestSummaryResponse again, which vigie's daemon answers
* **sdk:** fetch the pull request heads a worktree lacks before counting its unpushed commits
* **sdk:** read the GitHub repository of origin as git fetches it
* **sdk:** refuse a reviewflow token that is not a personal one, and keep the token out of every client failure
* **sdk:** tell a pull request's screen when it leaves reviewflow's scope

## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Bug Fixes

* **app:** require the app header on api requests naming no site
* **sdk:** only accept web urls for walkthrough sources and ticket
* **sdk:** read diff file headers only before the first hunk
* **sdk:** refuse to commit a suggestion edited since the screen read it
* **sdk:** refuse to commit a suggestion other than the one shown

## [7.11.0](https://github.com/christophehurpeau/reviewflow/compare/v7.10.0...v7.11.0) (2026-12-12)

### Features

* **deps:** update dependency oxc-parser to v0.162.0 ([#1307](https://github.com/christophehurpeau/reviewflow/issues/1307))

## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

### Features

* make the merge-by setting configurable per organization

## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **sdk:** read the expected commit message and enable auto-merge with it

## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* add springbok diff theme

### Bug Fixes

* **sdk:** show each reviewer's latest approval or change request, not a later comment

## [7.7.0](https://github.com/christophehurpeau/reviewflow/compare/v7.6.0...v7.7.0) (2026-12-01)

### Features

* say why a blocked merge is refused and offer auto-merge

## [7.6.0](https://github.com/christophehurpeau/reviewflow/compare/v7.5.0...v7.6.0) (2026-11-30)

### Bug Fixes

* **sdk:** do not count ssh connection masters as processes inside a worktree

## [7.5.0](https://github.com/christophehurpeau/reviewflow/compare/v7.4.0...v7.5.0) (2026-11-26)

### Features

* **ui:** read the diff through a walkthrough or step by step from its entry points

## [7.3.0](https://github.com/christophehurpeau/reviewflow/compare/v7.2.0...v7.3.0) (2026-11-23)

### Features

* **sdk:** raise the diff file budget to 1000 files

## [7.2.0](https://github.com/christophehurpeau/reviewflow/compare/v7.1.0...v7.2.0) (2026-11-23)

### Features

* **sdk:** move DiffFileOrder from the ui to the sdk

## [7.0.0](https://github.com/christophehurpeau/reviewflow/compare/v6.34.1...v7.0.0) (2026-11-20)

### ⚠ BREAKING CHANGES

* **sdk:** WorktreeRemovalStatus.processesInside is a ProcessInside[]
  (pid, command, startedAt, launchedBy) instead of a count, and
  countProcessesInside is renamed listProcessesInside.

### Features

* **sdk:** name the processes running inside a worktree
* **sdk:** read the pull request title in the branch query

## [6.34.1](https://github.com/christophehurpeau/reviewflow/compare/v6.34.0...v6.34.1) (2026-11-15)

### Bug Fixes

* **sdk:** do not list a nested worktree as a checkout file

## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **app:** clone a repository without checkout into a repositories folder
* **app:** repository workspace with live updates and a files editor
* **deps:** update dependency oxc-parser to v0.158.0 ([#1272](https://github.com/christophehurpeau/reviewflow/issues/1272))

### Performance Improvements

* **sdk:** skip the pull request head check merge-base already makes

## [6.33.0](https://github.com/christophehurpeau/reviewflow/compare/v6.32.0...v6.33.0) (2026-11-15)

### Features

* read every pull request of a head branch

## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

### Features

* **sdk:** count the passed, failed and pending checks of a pull request
* **sdk:** report each file's status and line counts in a checkout diff

## [6.31.0](https://github.com/christophehurpeau/reviewflow/compare/v6.30.1...v6.31.0) (2026-11-12)

### Features

* **ui:** show who resolved a review thread

## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

## [6.29.0](https://github.com/christophehurpeau/reviewflow/compare/v6.28.0...v6.29.0) (2026-11-09)

### Features

* **app:** show a local branch's merged or closed pull request in the repository list, from reviewflow
* **sdk:** a branch's pull requests in every state, a reused name's older ones left out

### Bug Fixes

* **sdk:** name an ignored directory once before a worktree removal, regenerable ones unread
* **sdk:** read a pending review request as review required in the gh pr query

## [6.27.0](https://github.com/christophehurpeau/reviewflow/compare/v6.26.0...v6.27.0) (2026-11-08)

### Features

* **app:** edit the repositories folder (defaultRepoPath) in settings
* **app:** several repositories folders, autodiscover, cached scan
* **sdk:** read a checkout's branch diff against its default branch
* **sdk:** read the commits and the diff of a local branch that is not checked out
* **sdk:** read worktrees, local branches and open pull requests of a repository
* **sdk:** recent commits, a commit's diff, and pull or push of a checkout
* **sdk:** uncommitted diff scope, pushed commits and branch commit count
* **sdk:** uninterruptible git option for commands that delete files
* **sdk:** worktree removal status, shared refusals and a removal that never forces

### Bug Fixes

* **sdk:** never mark the base branch merged

## [6.25.0](https://github.com/christophehurpeau/reviewflow/compare/v6.24.0...v6.25.0) (2026-11-08)

### Features

* **app:** find checkouts under defaultRepoPath, ~/dev/ by default
* **sdk:** put the root group last in the diff
* **ui:** custom diff font
* **ui:** reviewflow diff theme and alouette mono font, both by default

## [6.24.0](https://github.com/christophehurpeau/reviewflow/compare/v6.23.0...v6.24.0) (2026-11-08)

### Features

* **ui:** fold files changed into the review tab

## [6.23.0](https://github.com/christophehurpeau/reviewflow/compare/v6.22.2...v6.23.0) (2026-11-08)

### Features

* **sdk:** share pr status, board facts and relative date

## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

### Features

* add the local review app

