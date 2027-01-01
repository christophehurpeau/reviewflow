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
* **app:** show what was just done in the board before reviewflow does
* **deps:** update alouette to 27.12.0 ([#1434](https://github.com/christophehurpeau/reviewflow/issues/1434))
* **deps:** update alouette to 27.7.0
* desktop app for macOS, Windows and Linux ([#1430](https://github.com/christophehurpeau/reviewflow/issues/1430))
* link a reviewer asked again to the changes since their last review ([#1422](https://github.com/christophehurpeau/reviewflow/issues/1422))
* merge from the slack message of an approval ([#1421](https://github.com/christophehurpeau/reviewflow/issues/1421))
* offer in slack to re-request a review once commits are pushed ([#1423](https://github.com/christophehurpeau/reviewflow/issues/1423))
* prefill the merge dialog with reviewflow's commit message ([#1427](https://github.com/christophehurpeau/reviewflow/issues/1427))
* **ui:** let an app show the questions to the agent beside the diff
* **ui:** say why the changes since your last review are not shown
* **ui:** show the reading order with the FileOutline of alouette
* **ui:** use the file trees of alouette-file-tree
* **webapp:** confirm a merge asked from slack under the pull request's diff
* **webapp:** merge from the pull request lists ([#1426](https://github.com/christophehurpeau/reviewflow/issues/1426))
* **webapp:** re-request a review from the pull request lists ([#1429](https://github.com/christophehurpeau/reviewflow/issues/1429))
* **webapp:** show what was just done in the lists before the server does

### Bug Fixes

* **ui:** give the reading order the git colors of the diff's theme ([#1404](https://github.com/christophehurpeau/reviewflow/issues/1404))

Version bump for dependency: @reviewflow/sdk


## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

### Bug Fixes

* **sdk:** show the images of a private repository's pull request

Version bump for dependency: @reviewflow/sdk


## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

### Features

* **ui:** show the images of a checkout

Version bump for dependency: @reviewflow/sdk


## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

### Features

* **deps:** update alouette ([#1385](https://github.com/christophehurpeau/reviewflow/issues/1385))
* **ui:** ask an agent about a pull request

### Bug Fixes

* **ui:** mark only the shown part of a file viewed in a walkthrough

Version bump for dependency: @reviewflow/sdk


## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update dependency @pierre/trees to v1.5.0 ([#1379](https://github.com/christophehurpeau/reviewflow/issues/1379))
* **webapp:** walk the list a pull request was opened from

### Bug Fixes

* bound what a comment costs to read and commit only a suggestion it shows
* **deps:** update dependency @tanstack/markdown to v1.2.4 ([#1383](https://github.com/christophehurpeau/reviewflow/issues/1383))
* keep the drafts of a pull request to the account that wrote them
* merge and approve only what the screen showed
* show every file and line of a crafted patch
* **ui:** bound how deep a comment nests across its blocks
* **ui:** spell out the characters that hide or reorder code

Version bump for dependency: @reviewflow/sdk


## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

### Features

* **ui:** accept a data source reading from GitHub only
* **ui:** link to GitHub before the pull request is read

## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* show the filters as chips naming the filter over its value
* use the async actions and decision bar of alouette 27

## [8.0.0](https://github.com/christophehurpeau/reviewflow/compare/v7.21.0...v8.0.0) (2026-12-26)

### ⚠ BREAKING CHANGES

* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))

### Features

* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))

### Bug Fixes

* **deps:** update dependency @codemirror/view to v6.44.4 ([#1378](https://github.com/christophehurpeau/reviewflow/issues/1378))

## [7.21.0](https://github.com/christophehurpeau/reviewflow/compare/v7.20.0...v7.21.0) (2026-12-25)

### Features

* **deps:** update dependency alouette to ^26.5.0 ([#1372](https://github.com/christophehurpeau/reviewflow/issues/1372))

### Bug Fixes

* **ui:** make the auto-merge status readable in dark mode

## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update alouette to 26.5.0 and react-hook-form to 7.94.0 ([#1359](https://github.com/christophehurpeau/reviewflow/issues/1359))
* **deps:** update dependency @pierre/trees to v1.4.0 ([#1348](https://github.com/christophehurpeau/reviewflow/issues/1348))

### Bug Fixes

* **deps:** update codemirror ([#1360](https://github.com/christophehurpeau/reviewflow/issues/1360))
* **deps:** update dependency @tanstack/markdown to v1.2.3 ([#1361](https://github.com/christophehurpeau/reviewflow/issues/1361))

Version bump for dependency: @reviewflow/sdk


## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* **app:** merge a blocked pull request as an admin
* **app:** pick reviewers from a filterable panel, with avatars
* **deps:** update alouette to 26.4.0
* discard approved uncommitted files when removing a worktree
* pick skip-ci when enabling auto-merge from the app and the webapp
* show the author's avatar in the pull request lists

Version bump for dependency: @reviewflow/sdk


## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

### Features

* **ui:** show the title, size, labels and description in the side card

## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Features

* **ui:** edit comments on the code and show their history from the diff
* **ui:** open the worktree removal confirmation from any gesture

Version bump for dependency: @reviewflow/sdk


## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

Version bump for dependency: @reviewflow/sdk


## [7.14.1](https://github.com/christophehurpeau/reviewflow/compare/v7.14.0...v7.14.1) (2026-12-13)

Version bump for dependency: @reviewflow/sdk


## [7.14.0](https://github.com/christophehurpeau/reviewflow/compare/v7.13.0...v7.14.0) (2026-12-13)

### Features

* **app:** previous and next pull request of the board list on the pull request screen
* **ui:** keep the loading bar visible once the header scrolls away
* **ui:** show failing checks as the pull request status
* **ui:** show failing checks in the side card and while the pull request loads

### Bug Fixes

* **ui:** color the review dialog by its verdict, neutral for a comment

Version bump for dependency: @reviewflow/sdk


## [7.13.0](https://github.com/christophehurpeau/reviewflow/compare/v7.12.0...v7.13.0) (2026-12-12)

### Features

* **app-expo:** read ahead only reviewflow's copy of the first requested reviews, and head a pull request with its board row
* **app-expo:** show reviewflow's copy of a pull request until GitHub answers
* **ui:** approve now from the review changes button menu
* **ui:** fit the auto-merge status beside the tabs, its details in a tooltip
* **ui:** name the reviews reviewflow awaits among the merge blockers
* **ui:** only comment when reviewing a closed or merged pull request
* **ui:** pin a compact title and the tabs while scrolling a pull request
* **ui:** say impacts are not analyzed when no changed file is TypeScript

### Bug Fixes

* **ui:** say who enabled auto-merge, not its method
* **ui:** stop repeating the checks in the merge blockers banner

### Performance Improvements

* **app-expo:** ask GitHub again only for the parts reviewflow says changed, and for candidates only on the conversation tab

Version bump for dependency: @reviewflow/sdk


## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Bug Fixes

* **deps:** update dependency @pierre/diffs to v1.7.3 ([#1329](https://github.com/christophehurpeau/reviewflow/issues/1329))
* **sdk:** only accept web urls for walkthrough sources and ticket
* **sdk:** refuse to commit a suggestion edited since the screen read it
* **sdk:** refuse to commit a suggestion other than the one shown
* **ui:** link a check only when its url is http or https

### Performance Improvements

* **ui:** cap the open html tags paired in markdown at 100 deep

Version bump for dependency: @reviewflow/sdk


## [7.11.0](https://github.com/christophehurpeau/reviewflow/compare/v7.10.0...v7.11.0) (2026-12-12)

### Features

* **deps:** update dependency @pierre/trees to v1.1.1 ([#1327](https://github.com/christophehurpeau/reviewflow/issues/1327))
* **deps:** update dependency @tanstack/markdown to v1 ([#1311](https://github.com/christophehurpeau/reviewflow/issues/1311))

Version bump for dependency: @reviewflow/sdk


## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

Version bump for dependency: @reviewflow/sdk


## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **sdk:** read the expected commit message and enable auto-merge with it
* **ui:** enable auto-merge in the viewer's name with reviewflow's commit message
* **ui:** place notes under or beside TextHighlights passages

### Bug Fixes

* **ui:** always enable auto-merge in the viewer's name from the app
* **ui:** say a bot pull request waits for its approval before reviewflow merges

Version bump for dependency: @reviewflow/sdk


## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* add springbok diff theme
* **deps:** update codemirror ([#1292](https://github.com/christophehurpeau/reviewflow/issues/1292))
* **deps:** update dependency @lezer/markdown to v1.8.3 ([#1302](https://github.com/christophehurpeau/reviewflow/issues/1302))
* **deps:** update dependency @pierre/diffs to v1.7.2 ([#1298](https://github.com/christophehurpeau/reviewflow/issues/1298))
* **deps:** update dependency alouette to v26.1.0 ([#1306](https://github.com/christophehurpeau/reviewflow/issues/1306))
* hold live pull request lists still under the pointer ([#1315](https://github.com/christophehurpeau/reviewflow/issues/1315))
* **ui:** let MarkdownText render another dialect's HTML tags
* **ui:** show a loader while the worktree removal check runs

### Bug Fixes

* **deps:** update dependency @lezer/common to v1.5.7 ([#1294](https://github.com/christophehurpeau/reviewflow/issues/1294))
* **deps:** update dependency @tanstack/markdown to v0.0.16 ([#1261](https://github.com/christophehurpeau/reviewflow/issues/1261))
* list hold follow-ups once stories render styled ([#1318](https://github.com/christophehurpeau/reviewflow/issues/1318))

Version bump for dependency: @reviewflow/sdk


## [7.7.0](https://github.com/christophehurpeau/reviewflow/compare/v7.6.0...v7.7.0) (2026-12-01)

### Features

* say why a blocked merge is refused and offer auto-merge
* **ui:** full-row review verdicts, a neutral editor and a danger dialog on requested changes
* **ui:** warn at the top of the review tab what blocks the merge

Version bump for dependency: @reviewflow/sdk


## [7.6.0](https://github.com/christophehurpeau/reviewflow/compare/v7.5.0...v7.6.0) (2026-11-30)

Version bump for dependency: @reviewflow/sdk


## [7.5.0](https://github.com/christophehurpeau/reviewflow/compare/v7.4.0...v7.5.0) (2026-11-26)

### Features

* **ui:** read the diff through a walkthrough or step by step from its entry points

### Bug Fixes

* **ui:** say how to reach the reading steps while the walkthrough is shown

Version bump for dependency: @reviewflow/sdk


## [7.4.0](https://github.com/christophehurpeau/reviewflow/compare/v7.3.0...v7.4.0) (2026-11-23)

### Features

* **ui:** virtualize the diff viewers

### Bug Fixes

* **ui:** keep the review diff in place when its range changes

## [7.3.0](https://github.com/christophehurpeau/reviewflow/compare/v7.2.0...v7.3.0) (2026-11-23)

Version bump for dependency: @reviewflow/sdk


## [7.2.0](https://github.com/christophehurpeau/reviewflow/compare/v7.1.0...v7.2.0) (2026-11-23)

### Features

* **sdk:** move DiffFileOrder from the ui to the sdk

Version bump for dependency: @reviewflow/sdk


## [7.1.0](https://github.com/christophehurpeau/reviewflow/compare/v7.0.0...v7.1.0) (2026-11-20)

### Features

* **ui:** align table columns and space a document in MarkdownText
* **ui:** color the code blocks MarkdownText renders
* **ui:** set markdown text in text-base and space headings in plain rendering

## [7.0.0](https://github.com/christophehurpeau/reviewflow/compare/v6.34.1...v7.0.0) (2026-11-20)

### ⚠ BREAKING CHANGES

* **sdk:** WorktreeRemovalStatus.processesInside is a ProcessInside[]
  (pid, command, startedAt, launchedBy) instead of a count, and
  countProcessesInside is renamed listProcessesInside.

### Features

* **sdk:** name the processes running inside a worktree
* **ui:** mark passages and act on the selection in rendered content
* **ui:** mark passages and act on the selection in the editors

### Bug Fixes

* **ui:** give the editor's bold its weight
* **ui:** set the editor's passages over the text they come with

Version bump for dependency: @reviewflow/sdk


## [6.34.1](https://github.com/christophehurpeau/reviewflow/compare/v6.34.0...v6.34.1) (2026-11-15)

Version bump for dependency: @reviewflow/sdk


## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **app:** clone a repository without checkout into a repositories folder
* **app:** repository workspace with live updates and a files editor
* **deps:** update dependency @pierre/diffs to v1.6.4 ([#1268](https://github.com/christophehurpeau/reviewflow/issues/1268))

Version bump for dependency: @reviewflow/sdk


## [6.33.0](https://github.com/christophehurpeau/reviewflow/compare/v6.32.0...v6.33.0) (2026-11-15)

### Bug Fixes

* **deps:** update dependency @pierre/trees to v1.0.0 ([#1267](https://github.com/christophehurpeau/reviewflow/issues/1267))

Version bump for dependency: @reviewflow/sdk


## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

### Features

* split the closed pull requests by day
* **ui:** add a pull request card for a side column
* **ui:** export a changed files tree and render one file of a diff

Version bump for dependency: @reviewflow/sdk


## [6.31.0](https://github.com/christophehurpeau/reviewflow/compare/v6.30.1...v6.31.0) (2026-11-12)

### Features

* **ui:** let a host offer to close the processes inside a worktree before removing it
* **ui:** show who resolved a review thread

Version bump for dependency: @reviewflow/sdk


## [6.30.1](https://github.com/christophehurpeau/reviewflow/compare/v6.30.0...v6.30.1) (2026-11-09)

### Bug Fixes

* **ui:** lay out the commit message fields full width in the merge and suggestion dialogs ([#1263](https://github.com/christophehurpeau/reviewflow/issues/1263))

## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

Version bump for dependency: @reviewflow/sdk


## [6.29.0](https://github.com/christophehurpeau/reviewflow/compare/v6.28.0...v6.29.0) (2026-11-09)

### Features

* **app:** show a local branch's merged or closed pull request in the repository list, from reviewflow
* **ui:** branch pull request buttons, merged and closed ones included
* **ui:** say when commit by commit is turned on by default

### Bug Fixes

* **deps:** update dependency @lezer/highlight to v1.2.5 ([#1254](https://github.com/christophehurpeau/reviewflow/issues/1254))
* **sdk:** name an ignored directory once before a worktree removal, regenerable ones unread
* **ui:** never render another range's diff under the commit stepped to

Version bump for dependency: @reviewflow/sdk


## [6.28.0](https://github.com/christophehurpeau/reviewflow/compare/v6.27.0...v6.28.0) (2026-11-08)

### Features

* **ui:** wording props on the worktree removal button, export formatDataAge

## [6.27.0](https://github.com/christophehurpeau/reviewflow/compare/v6.26.0...v6.27.0) (2026-11-08)

### Features

* **app:** branch screen, and pressable branch rows opening it or their checkout
* **app:** pull a checked-out branch from the repository screen, board-style pull request rows
* **ui:** branch diff view, a checked-out branch against its base
* **ui:** checkout view with uncommitted, branch and history tabs
* **ui:** file tree beside the checkout and branch diffs
* **ui:** link the repository name above a pull request when the app gives a link
* **ui:** read-only DiffViewer, change marks with tooltips, shared diff helpers exported
* **ui:** recent commits tab, shared commit list, pull and push buttons
* **ui:** repository overview, checkout view tabs and base slot
* **ui:** repository rows' actions at the bottom, as tonal text and icon buttons
* **ui:** worktree removal confirmation, and worktree rows with an actions slot
* **ui:** worktree rows open on press, with text and icon actions at the bottom

### Bug Fixes

* **ui:** review status from reviewflow, repo name in header, centered badges
* **ui:** title the branches section as local branches

Version bump for dependency: @reviewflow/sdk


## [6.26.0](https://github.com/christophehurpeau/reviewflow/compare/v6.25.0...v6.26.0) (2026-11-08)

### Features

* **ui:** status accents slot, violet merged in the app

## [6.25.0](https://github.com/christophehurpeau/reviewflow/compare/v6.24.0...v6.25.0) (2026-11-08)

### Features

* **app:** settings in cards, two columns on a large screen
* **ui:** browse the diff's files as a tree beside it
* **ui:** custom diff font
* **ui:** diff settings section, used by the app's settings
* **ui:** reading order list as tree rows, like the file tree
* **ui:** reviewflow code theme by role, GitHub-like, also in the editors
* **ui:** reviewflow diff theme and alouette mono font, both by default
* **ui:** tooltips on icon buttons, default tab by viewer role

### Bug Fixes

* **ui:** added and deleted lines of the reviewflow theme between pierre's and too light
* **ui:** diff comments raised on a highlight ground
* **ui:** lighter added and deleted lines in the reviewflow theme
* **ui:** lighter changed lines in the reviewflow theme
* **ui:** reviewflow theme modified color in the accent's ink, like the file lists
* **ui:** reviewflow theme's changed lines at 6% light, 15% dark
* **ui:** reviewflow theme's changed lines through pierre's mix, not mixed twice

Version bump for dependency: @reviewflow/sdk


## [6.24.0](https://github.com/christophehurpeau/reviewflow/compare/v6.23.0...v6.24.0) (2026-11-08)

### Features

* **deps:** update codemirror ([#1251](https://github.com/christophehurpeau/reviewflow/issues/1251))
* **ui:** fold files changed into the review tab

### Bug Fixes

* **ui:** size the split diff to the screen, not the window

Version bump for dependency: @reviewflow/sdk


## [6.23.0](https://github.com/christophehurpeau/reviewflow/compare/v6.22.2...v6.23.0) (2026-11-08)

### Features

* **sdk:** share pr status, board facts and relative date

### Bug Fixes

* **ui:** dark editor tokens under the system color mode

Version bump for dependency: @reviewflow/sdk


## [6.22.2](https://github.com/christophehurpeau/reviewflow/compare/v6.22.1...v6.22.2) (2026-11-08)

### Bug Fixes

* **deps:** update dependency @lezer/common to v1.5.5 ([#1252](https://github.com/christophehurpeau/reviewflow/issues/1252))

## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

### Features

* add the local review app

Version bump for dependency: @reviewflow/sdk


