# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [9.1.0](https://github.com/christophehurpeau/reviewflow/compare/v9.0.0...v9.1.0) (2027-01-01)

### Features

* **webapp:** link to where reviewflow is installed and given repositories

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
* **bot:** link failed checks in the slack message ([#1420](https://github.com/christophehurpeau/reviewflow/issues/1420))
* decline a review request from its slack message ([#1428](https://github.com/christophehurpeau/reviewflow/issues/1428))
* **deps:** update alouette to 27.12.0 ([#1434](https://github.com/christophehurpeau/reviewflow/issues/1434))
* **deps:** update alouette to 27.7.0
* **deps:** update dependency @tanstack/react-query to v5.109.0 ([#1397](https://github.com/christophehurpeau/reviewflow/issues/1397))
* **deps:** update dependency oxc-parser to v0.165.1 ([#1424](https://github.com/christophehurpeau/reviewflow/issues/1424))
* desktop app for macOS, Windows and Linux ([#1430](https://github.com/christophehurpeau/reviewflow/issues/1430))
* link a reviewer asked again to the changes since their last review ([#1422](https://github.com/christophehurpeau/reviewflow/issues/1422))
* link failed checks in the pull request lists and the slack home
* merge from the slack message of an approval ([#1421](https://github.com/christophehurpeau/reviewflow/issues/1421))
* offer in slack to re-request a review once commits are pushed ([#1423](https://github.com/christophehurpeau/reviewflow/issues/1423))
* prefill the merge dialog with reviewflow's commit message ([#1427](https://github.com/christophehurpeau/reviewflow/issues/1427))
* **reviewflow:** offer merge, re-request, review changes and decline in the slack home
* **ui:** let an app show the questions to the agent beside the diff
* **ui:** say why the changes since your last review are not shown
* **ui:** show the reading order with the FileOutline of alouette
* **ui:** use the file trees of alouette-file-tree
* **webapp-server:** tell in the api what the viewer may do on a pull request
* **webapp:** confirm a merge asked from slack under the pull request's diff
* **webapp:** merge from the pull request lists ([#1426](https://github.com/christophehurpeau/reviewflow/issues/1426))
* **webapp:** re-request a review from the pull request lists ([#1429](https://github.com/christophehurpeau/reviewflow/issues/1429))
* **webapp:** review changes and decline a review from the lists
* **webapp:** show what was just done in the lists before the server does

### Bug Fixes

* **app-expo:** remove the back button of the settings ([#1431](https://github.com/christophehurpeau/reviewflow/issues/1431))
* **deps:** refresh minimatch ([#1412](https://github.com/christophehurpeau/reviewflow/issues/1412))
* **deps:** refresh node-forge, js-yaml, ws ([#1411](https://github.com/christophehurpeau/reviewflow/issues/1411))
* **deps:** update nightingale to v19.0.1 ([#1393](https://github.com/christophehurpeau/reviewflow/issues/1393))
* do not show GitHub's refusal of the base branch protections
* **reviewflow:** do not promise that automerge updates the branch
* **reviewflow:** forget cancelled checks replaced by a newer workflow run ([#1433](https://github.com/christophehurpeau/reviewflow/issues/1433))
* **ui:** give the reading order the git colors of the diff's theme ([#1404](https://github.com/christophehurpeau/reviewflow/issues/1404))
* **webapp:** offer no review to start on a row already started

## [8.8.0](https://github.com/christophehurpeau/reviewflow/compare/v8.7.0...v8.8.0) (2026-12-30)

### Features

* **reviewflow:** assign a bot's pull request to its reviewer

### Bug Fixes

* **sdk:** show the images of a private repository's pull request

## [8.7.0](https://github.com/christophehurpeau/reviewflow/compare/v8.6.0...v8.7.0) (2026-12-30)

### Features

* **ui:** show the images of a checkout

### Bug Fixes

* **reviewflow:** catch up the checks concluded while a head is processed
* **reviewflow:** keep an action ticked in the comment when another event unticks it

## [8.6.0](https://github.com/christophehurpeau/reviewflow/compare/v8.5.0...v8.6.0) (2026-12-29)

### Features

* **deps:** update alouette ([#1385](https://github.com/christophehurpeau/reviewflow/issues/1385))
* **ui:** ask an agent about a pull request

### Bug Fixes

* **core:** keep reviewed open pull requests in the stream scope
* **ui:** mark only the shown part of a file viewed in a walkthrough

## [8.5.0](https://github.com/christophehurpeau/reviewflow/compare/v8.4.0...v8.5.0) (2026-12-27)

### Features

* exit without mongo and check what websocket clients send ([#1390](https://github.com/christophehurpeau/reviewflow/issues/1390))
* **webapp:** stack the merged pull requests by account across accounts

### Bug Fixes

* **deps:** update dependency liwi-mongo to v17.0.1 ([#1392](https://github.com/christophehurpeau/reviewflow/issues/1392))

## [8.4.0](https://github.com/christophehurpeau/reviewflow/compare/v8.3.0...v8.4.0) (2026-12-27)

### Features

* **deps:** update liwi to v17 ([#1386](https://github.com/christophehurpeau/reviewflow/issues/1386))
* **webapp:** add a last 7 days range to the stats, per day only

## [8.3.0](https://github.com/christophehurpeau/reviewflow/compare/v8.2.0...v8.3.0) (2026-12-27)

### Features

* **deps:** update dependency @pierre/trees to v1.5.0 ([#1379](https://github.com/christophehurpeau/reviewflow/issues/1379))
* **deps:** update dependency @sentry/node to v11.29.0 ([#1370](https://github.com/christophehurpeau/reviewflow/issues/1370))
* **deps:** update dependency oxc-parser to v0.164.0 ([#1374](https://github.com/christophehurpeau/reviewflow/issues/1374))
* **deps:** update liwi to v16 and nightingale to v19
* **deps:** update nightingale to v18.3.0 ([#1375](https://github.com/christophehurpeau/reviewflow/issues/1375))
* **reviewflow:** add a script filling the privacy of the stored teams
* **webapp:** filter the notifications by account and type
* **webapp:** walk the list a pull request was opened from

### Bug Fixes

* bound what a comment costs to read and commit only a suggestion it shows
* **deps:** update dependency @tanstack/markdown to v1.2.4 ([#1383](https://github.com/christophehurpeau/reviewflow/issues/1383))
* enable auto-merge from the list only on the head it shows
* fail a check concluded neither success, neutral nor skipped
* keep the drafts of a pull request to the account that wrote them
* limit the lists of the account options
* look labels up by name instead of scanning them for each entry
* match name patterns in linear time
* merge and approve only what the screen showed
* refuse to save options changed since the form was opened
* **reviewflow:** apply pushed options only when an owner made the change
* **reviewflow:** ask automerge on opening only for a bot with write access
* **reviewflow:** bind approbations to the code they were given for
* **reviewflow:** bound the commit messages given to the parser
* **reviewflow:** count a request for changes from someone with write access only
* **reviewflow:** cut every markdown body converted for Slack
* **reviewflow:** decide merges on the state of the handled head and base
* **reviewflow:** escape the team name of a removed review request
* **reviewflow:** give up on allowed file globs too long to match
* **reviewflow:** handle the refusals of requests nobody awaited
* **reviewflow:** ignore a check of another head than the pull request's
* **reviewflow:** leave the pull requests of a fork out of check events
* **reviewflow:** match slack members by github id and escape names
* **reviewflow:** read commit notes without backtracking
* **reviewflow:** read every page of checks and statuses
* **reviewflow:** read the mentions of a comment in linear time
* **reviewflow:** refuse a webhook larger than the 25 MB of GitHub
* **reviewflow:** refuse the store relay upgrade without the internal api secret
* **reviewflow:** sync an account only with its own installation
* **reviewflow:** wait for every step before merging a pull request leaving draft
* **reviewflow:** write commit notes as code in the comment
* **sdk:** analyze the sources of a pull request in a bounded process of its own
* **sdk:** read crafted paths, commits and branch names for what they are
* show every file and line of a crafted patch
* **ui:** bound how deep a comment nests across its blocks
* **ui:** spell out the characters that hide or reorder code
* **webapp-server:** bind sign ins to who started them and end sockets with their session
* **webapp-server:** end a subscription whose memberships cannot be read again
* **webapp-server:** keep a stream's place until its connection closes
* **webapp-server:** limit websocket message size and open connections
* **webapp-server:** limit what one user can ask of the server and of github
* **webapp-server:** show a secret team to its members and the owners only
* **webapp:** open only web links from a pull request row
* **webapp:** show the stats filters as active whenever they filter

### Performance Improvements

* load only the listed pull requests waiting for a review
* **reviewflow:** read once an account named by several options

### Reverts

* ci: keep the deploy key away from the code of an updated dependency

## [8.2.0](https://github.com/christophehurpeau/reviewflow/compare/v8.1.0...v8.2.0) (2026-12-26)

### Features

* list the review requests in a notifications page of the webapp
* show the review load, results and waiting pull requests in the stats
* **ui:** accept a data source reading from GitHub only
* **ui:** link to GitHub before the pull request is read
* **webapp-server:** read and edit pull requests on GitHub as the signed-in user
* **webapp-server:** send a content security policy with the webapp
* **webapp:** let each user choose where pull requests open
* **webapp:** open the pull request in the webapp once its review is started
* **webapp:** show and edit a pull request in the webapp

## [8.1.0](https://github.com/christophehurpeau/reviewflow/compare/v8.0.0...v8.1.0) (2026-12-26)

### Features

* **reviewflow:** add script filling the review dates of stored pull requests
* send a direct message for a mention in an issue comment
* show the cycle time of pull requests in the stats
* show the filters as chips naming the filter over its value
* use the async actions and decision bar of alouette 27

### Bug Fixes

* **deps:** update dependency @tanstack/react-query to v5.108.9 ([#1363](https://github.com/christophehurpeau/reviewflow/issues/1363))

## [8.0.0](https://github.com/christophehurpeau/reviewflow/compare/v7.21.0...v8.0.0) (2026-12-26)

### ⚠ BREAKING CHANGES

* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))

### Features

* add prelint script to build @reviewflow/app before linting
* make the comment of a closed pull request read-only
* say what blocks the pull request in its comment, with an animation
* **ui:** use the editors of alouette-editor ([#1380](https://github.com/christophehurpeau/reviewflow/issues/1380))
* **webapp:** filter the stats repositories by typing
* **webapp:** redraw the merged animation of the comment

### Bug Fixes

* **deps:** update dependency @codemirror/view to v6.44.4 ([#1378](https://github.com/christophehurpeau/reviewflow/issues/1378))

## [7.21.0](https://github.com/christophehurpeau/reviewflow/compare/v7.20.0...v7.21.0) (2026-12-25)

### Features

* **deps:** update dependency @slack/web-api to v8.10.0 ([#1371](https://github.com/christophehurpeau/reviewflow/issues/1371))
* **deps:** update dependency alouette to ^26.5.0 ([#1372](https://github.com/christophehurpeau/reviewflow/issues/1372))
* **reviewflow:** add script filling the authors and dates missing from stored pull requests

### Bug Fixes

* **deps:** update dependency conventional-changelog-conventionalcommits to v10.4.3 ([#1366](https://github.com/christophehurpeau/reviewflow/issues/1366))
* **ui:** make the auto-merge status readable in dark mode

## [7.20.0](https://github.com/christophehurpeau/reviewflow/compare/v7.19.0...v7.20.0) (2026-12-25)

### Features

* show pull request stats over time

### Bug Fixes

* crash when a server cannot listen on its port

## [7.19.0](https://github.com/christophehurpeau/reviewflow/compare/v7.18.0...v7.19.0) (2026-12-25)

### Features

* **deps:** update alouette to 26.5.0 and react-hook-form to 7.94.0 ([#1359](https://github.com/christophehurpeau/reviewflow/issues/1359))
* **deps:** update dependency @octokit/webhooks to v14.4.0 ([#1346](https://github.com/christophehurpeau/reviewflow/issues/1346))
* **deps:** update dependency @pierre/trees to v1.4.0 ([#1348](https://github.com/christophehurpeau/reviewflow/issues/1348))
* **deps:** update dependency @sentry/node to v11.28.0 ([#1344](https://github.com/christophehurpeau/reviewflow/issues/1344))
* **deps:** update liwi ([#1357](https://github.com/christophehurpeau/reviewflow/issues/1357))
* **reviewflow:** request reviews of an auto-approve label pull request only once its approval fails ([#1352](https://github.com/christophehurpeau/reviewflow/issues/1352))

### Bug Fixes

* **deps:** refresh parse5, domutils ([#1358](https://github.com/christophehurpeau/reviewflow/issues/1358))
* **deps:** update codemirror ([#1360](https://github.com/christophehurpeau/reviewflow/issues/1360))
* **deps:** update dependency @tanstack/markdown to v1.2.3 ([#1361](https://github.com/christophehurpeau/reviewflow/issues/1361))
* **reviewflow:** tell assignees whose pull request was commented

## [7.18.0](https://github.com/christophehurpeau/reviewflow/compare/v7.17.0...v7.18.0) (2026-12-23)

### Features

* **app:** merge a blocked pull request as an admin
* **app:** pick reviewers from a filterable panel, with avatars
* **deps:** update alouette to 26.4.0
* discard approved uncommitted files when removing a worktree
* pick skip-ci when enabling auto-merge from the app and the webapp
* show automerge as read-only in the comment when it is not available
* show the author's avatar in the pull request lists

### Bug Fixes

* **reviewflow:** keep the approver's unanswered threads open on approval
* say "their own" in slack messages when the sender is the author

## [7.17.0](https://github.com/christophehurpeau/reviewflow/compare/v7.16.1...v7.17.0) (2026-12-21)

### Features

* post in a slack channel when a pull request approved on a label is merged ([#1351](https://github.com/christophehurpeau/reviewflow/issues/1351))
* show the sync repository's refused commits in the webapp
* **ui:** show the title, size, labels and description in the side card

## [7.16.1](https://github.com/christophehurpeau/reviewflow/compare/v7.16.0...v7.16.1) (2026-12-20)

### Bug Fixes

* import a repository with no branch yet

## [7.16.0](https://github.com/christophehurpeau/reviewflow/compare/v7.15.0...v7.16.0) (2026-12-20)

### Features

* approve on label with several rules, each with its own teams
* **deps:** update dependency @slack/web-api to v8.8.0 ([#1340](https://github.com/christophehurpeau/reviewflow/issues/1340))
* document reviewflow.json in a JSON Schema and a generated doc
* edit the account's labels and show the labels of each repository
* move the last code configs to the account options
* **reviewflow:** import the repositories given to an installation with their open pull requests
* **reviewflow:** resolve the approver's threads on approval
* **reviewflow:** sync the labels of every repository once the account's labels changed
* store the default options of the pull request comment per account
* store the labels per account instead of in the code configs
* store the remaining code config options per account
* **ui:** edit comments on the code and show their history from the diff
* **ui:** open the worktree removal confirmation from any gesture
* **webapp:** pick a label's color with the browser's color picker
* **webapp:** split account settings into preferences and configuration

### Bug Fixes

* **core:** exclude cowork-plugins from the ticket lint of elax
* **reviewflow:** record the head of a pull request first met by edited
* **sdk:** list a reviewer whose latest review was dismissed, to re-request it
* **webapp:** show list fields without per-item headings and keep the last button's shadow in option modals

## [7.15.0](https://github.com/christophehurpeau/reviewflow/compare/v7.14.1...v7.15.0) (2026-12-15)

### Features

* apply account options pushed to the sync repository
* edit account options from the webapp server
* refuse archived repositories in account options and record when the sync was last known equal
* store account options per account instead of in the code configs
* **webapp:** edit account options and their repository sync
* write account options through the bot's internal api

### Bug Fixes

* read auto-approve authors' logins from GitHub by id
* **webapp:** word the code config apart from the account options, and wait for the options modal to show in stories

### Performance Improvements

* **sdk:** parse impacts bindings in a worker thread, abortable

## [7.14.1](https://github.com/christophehurpeau/reviewflow/compare/v7.14.0...v7.14.1) (2026-12-13)

### Bug Fixes

* **sdk:** export partFingerprint again, which vigie's daemon keys its cached reads with

## [7.14.0](https://github.com/christophehurpeau/reviewflow/compare/v7.13.0...v7.14.0) (2026-12-13)

### Features

* **app:** previous and next pull request of the board list on the pull request screen
* **deps:** update dependency varlock to v1.26.0 ([#1341](https://github.com/christophehurpeau/reviewflow/issues/1341))
* **ui:** keep the loading bar visible once the header scrolls away
* **ui:** show failing checks as the pull request status
* **ui:** show failing checks in the side card and while the pull request loads

### Bug Fixes

* **app-expo:** read reviewflow's copy again when the pull request's detail changes
* **ui:** color the review dialog by its verdict, neutral for a comment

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
* serve label colors, reviewer avatars and the commit count in the api
* **ui:** approve now from the review changes button menu
* **ui:** fit the auto-merge status beside the tabs, its details in a tooltip
* **ui:** name the reviews reviewflow awaits among the merge blockers
* **ui:** only comment when reviewing a closed or merged pull request
* **ui:** pin a compact title and the tabs while scrolling a pull request
* **ui:** say impacts are not analyzed when no changed file is TypeScript

### Bug Fixes

* **sdk:** export PullRequestSummaryResponse again, which vigie's daemon answers
* **sdk:** fetch the pull request heads a worktree lacks before counting its unpushed commits
* **sdk:** read the GitHub repository of origin as git fetches it
* **sdk:** refuse a reviewflow token that is not a personal one, and keep the token out of every client failure
* **sdk:** tell a pull request's screen when it leaves reviewflow's scope
* **ui:** say who enabled auto-merge, not its method
* **ui:** stop repeating the checks in the merge blockers banner

### Performance Improvements

* **app-expo:** ask GitHub again only for the parts reviewflow says changed, and for candidates only on the conversation tab

## [7.12.0](https://github.com/christophehurpeau/reviewflow/compare/v7.11.0...v7.12.0) (2026-12-12)

### Features

* **core:** check the content of pull requests the auto-approve label approves for Elax-Energie and ornikar
* **deps:** update dependency @sentry/node to v11.24.0 ([#1328](https://github.com/christophehurpeau/reviewflow/issues/1328))
* list and sign out sessions, require a recent sign in to mint tokens

### Bug Fixes

* **app:** accept only checkouts with their own .git when searching repoPaths
* **app:** forbid framing of the local app
* **app:** require the app header on api requests naming no site
* **core:** make ornikar body title stripping linear
* **deps:** update dependency @pierre/diffs to v1.7.3 ([#1329](https://github.com/christophehurpeau/reviewflow/issues/1329))
* **deps:** update dependency @tanstack/react-query to v5.108.7 ([#1332](https://github.com/christophehurpeau/reviewflow/issues/1332))
* grant the org owner role only to the account id that passed membership
* ignore bypass label on repos where bypass is disabled
* key account configs and dm settings cache by account id instead of login
* **reviewflow:** approve again only after an approval that counts
* **reviewflow:** approve on the auto-approve label only pull requests of GitHub Apps or listed bot users
* **reviewflow:** approve on the renovate auto-approve label only after checking the pull request
* **reviewflow:** check the steps again before a rescheduled automerge merges
* **reviewflow:** count approvals only from reviewers with access to the repository
* **reviewflow:** count approvals only from writers and trusted apps
* **reviewflow:** count no app approval but reviewflow's own
* **reviewflow:** dismiss its own review instead of approving again after a human approval
* **reviewflow:** end the automerge request when someone without write access changes a fork pull request
* **reviewflow:** escape check names in the slack home
* **reviewflow:** escape pr titles and review bodies in slack messages
* **reviewflow:** follow account renames and release logins held by stale accounts
* **reviewflow:** keep auto approval only while trusted actors pushed the branch
* **reviewflow:** keep check names and comment link urls from opening Slack control sequences
* **reviewflow:** key a relinked slack member by its stored login, not the session's
* **reviewflow:** key account contexts by account id instead of login
* **reviewflow:** key cached team members by user id and drop removed members
* **reviewflow:** leave a head whose push is not handled yet to the event of that push
* **reviewflow:** process a head whose push was missed when the pull request is edited
* **reviewflow:** propagate account renames to the documents embedding the login
* **reviewflow:** read the pushes to a branch again until they reach its head
* **reviewflow:** rebuild the repo context cached for the previous owner of a transferred repository
* **reviewflow:** request automerge on open only for a bot pull request from the repository
* **reviewflow:** stop messaging members removed from the org on slack
* **reviewflow:** stop reading options injected through breaking-change notes
* **sdk:** only accept web urls for walkthrough sources and ticket
* **sdk:** read diff file headers only before the first hunk
* **sdk:** refuse to commit a suggestion edited since the screen read it
* **sdk:** refuse to commit a suggestion other than the one shown
* stop authorizing org members removed while the app was suspended or uninstalled
* **ui:** link a check only when its url is http or https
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

### Performance Improvements

* **reviewflow:** find the deprecated body markers without backtracking over the body
* **ui:** cap the open html tags paired in markdown at 100 deep

## [7.11.0](https://github.com/christophehurpeau/reviewflow/compare/v7.10.0...v7.11.0) (2026-12-12)

### Features

* **deps:** update dependency @pierre/trees to v1.1.1 ([#1327](https://github.com/christophehurpeau/reviewflow/issues/1327))
* **deps:** update dependency @slack/web-api to v8.6.0 ([#1304](https://github.com/christophehurpeau/reviewflow/issues/1304))
* **deps:** update dependency @tanstack/markdown to v1 ([#1311](https://github.com/christophehurpeau/reviewflow/issues/1311))
* **deps:** update dependency oxc-parser to v0.162.0 ([#1307](https://github.com/christophehurpeau/reviewflow/issues/1307))
* **reviewflow:** approve dependency updates on label only after checking their changes ([#1330](https://github.com/christophehurpeau/reviewflow/issues/1330))

### Bug Fixes

* **deps:** update dependency @tanstack/react-query to v5.108.6 ([#1324](https://github.com/christophehurpeau/reviewflow/issues/1324))
* **deps:** update dependency mongodb-memory-server to v12 ([#1326](https://github.com/christophehurpeau/reviewflow/issues/1326))

## [7.10.0](https://github.com/christophehurpeau/reviewflow/compare/v7.9.0...v7.10.0) (2026-12-11)

### Features

* make the merge-by setting configurable per organization
* **reviewflow:** credit commit co-authors in the squash commit reviewflow writes
* **reviewflow:** credit commit message co-authors and bot pull request approvers in the squash commit

## [7.9.0](https://github.com/christophehurpeau/reviewflow/compare/v7.8.0...v7.9.0) (2026-12-11)

### Features

* **deps:** update dependency @sentry/node to v11.23.0 ([#1320](https://github.com/christophehurpeau/reviewflow/issues/1320))
* **deps:** update liwi to v15.3.0 ([#1308](https://github.com/christophehurpeau/reviewflow/issues/1308))
* **reviewflow:** approve on label only commits of configured teams
* **reviewflow:** follow the merge-by setting of who requests the automerge
* **reviewflow:** wait for an approval before merging a bot pull request
* **sdk:** read the expected commit message and enable auto-merge with it
* **ui:** enable auto-merge in the viewer's name with reviewflow's commit message
* **ui:** place notes under or beside TextHighlights passages
* **webapp-server:** add an operation enabling auto-merge with the user's token
* **webapp:** add the merge-by user setting
* **webapp:** enable auto-merge in my name from my own pull request rows

### Bug Fixes

* **ui:** always enable auto-merge in the viewer's name from the app
* **ui:** say a bot pull request waits for its approval before reviewflow merges

## [7.8.0](https://github.com/christophehurpeau/reviewflow/compare/v7.7.0...v7.8.0) (2026-12-06)

### Features

* add springbok diff theme
* **deps:** update codemirror ([#1292](https://github.com/christophehurpeau/reviewflow/issues/1292))
* **deps:** update dependency @lezer/markdown to v1.8.3 ([#1302](https://github.com/christophehurpeau/reviewflow/issues/1302))
* **deps:** update dependency @pierre/diffs to v1.7.2 ([#1298](https://github.com/christophehurpeau/reviewflow/issues/1298))
* **deps:** update dependency @sentry/node to v11.22.0 ([#1303](https://github.com/christophehurpeau/reviewflow/issues/1303))
* **deps:** update dependency @tanstack/react-query to v5.108.4 ([#1305](https://github.com/christophehurpeau/reviewflow/issues/1305))
* **deps:** update dependency alouette to v26.1.0 ([#1306](https://github.com/christophehurpeau/reviewflow/issues/1306))
* **deps:** update dependency conventional-changelog-conventionalcommits to v10 ([#1186](https://github.com/christophehurpeau/reviewflow/issues/1186))
* **deps:** update octokit monorepo ([#1293](https://github.com/christophehurpeau/reviewflow/issues/1293))
* hold live pull request lists still under the pointer ([#1315](https://github.com/christophehurpeau/reviewflow/issues/1315))
* request a human review once an automatic approval no longer holds
* **ui:** let MarkdownText render another dialect's HTML tags
* **ui:** show a loader while the worktree removal check runs

### Bug Fixes

* **app-expo:** give the started reviews query a queryFn
* **automerge:** merge right away when github reports the pull request is already clean
* **deps:** update dependency @lezer/common to v1.5.7 ([#1294](https://github.com/christophehurpeau/reviewflow/issues/1294))
* **deps:** update dependency @tanstack/markdown to v0.0.16 ([#1261](https://github.com/christophehurpeau/reviewflow/issues/1261))
* **deps:** update dependency mingo to v7.2.8 ([#1300](https://github.com/christophehurpeau/reviewflow/issues/1300))
* **deps:** update dependency probot to v14.3.7 ([#1248](https://github.com/christophehurpeau/reviewflow/issues/1248))
* list hold follow-ups once stories render styled ([#1318](https://github.com/christophehurpeau/reviewflow/issues/1318))
* only re-approve on an approval from someone who can write to the repository
* refresh stored reviews when the wait for a human review is dismissed
* **sdk:** show each reviewer's latest approval or change request, not a later comment
* update minimatch 11 to 11.0.10 ([#1299](https://github.com/christophehurpeau/reviewflow/issues/1299))
* update ws 7 to 7.5.14 ([#1291](https://github.com/christophehurpeau/reviewflow/issues/1291))

## [7.7.0](https://github.com/christophehurpeau/reviewflow/compare/v7.6.0...v7.7.0) (2026-12-01)

### Features

* say why a blocked merge is refused and offer auto-merge
* **ui:** full-row review verdicts, a neutral editor and a danger dialog on requested changes
* **ui:** warn at the top of the review tab what blocks the merge

## [7.6.0](https://github.com/christophehurpeau/reviewflow/compare/v7.5.0...v7.6.0) (2026-11-30)

### Features

* **reviewflow:** approve pull requests of configured repositories when one of the configured labels is added

### Bug Fixes

* **sdk:** do not count ssh connection masters as processes inside a worktree

## [7.5.0](https://github.com/christophehurpeau/reviewflow/compare/v7.4.0...v7.5.0) (2026-11-26)

### Features

* **ui:** read the diff through a walkthrough or step by step from its entry points

### Bug Fixes

* **ui:** say how to reach the reading steps while the walkthrough is shown

## [7.4.0](https://github.com/christophehurpeau/reviewflow/compare/v7.3.0...v7.4.0) (2026-11-23)

### Features

* **ui:** virtualize the diff viewers

### Bug Fixes

* **ui:** keep the review diff in place when its range changes

## [7.3.0](https://github.com/christophehurpeau/reviewflow/compare/v7.2.0...v7.3.0) (2026-11-23)

### Features

* **sdk:** raise the diff file budget to 1000 files

## [7.2.0](https://github.com/christophehurpeau/reviewflow/compare/v7.1.0...v7.2.0) (2026-11-23)

### Features

* **sdk:** move DiffFileOrder from the ui to the sdk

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
* **sdk:** read the pull request title in the branch query
* **ui:** mark passages and act on the selection in rendered content
* **ui:** mark passages and act on the selection in the editors

### Bug Fixes

* **deps:** update dependency tailwindcss to v4.3.5 ([#1276](https://github.com/christophehurpeau/reviewflow/issues/1276))
* **deps:** update glob to 13.0.7 ([#1277](https://github.com/christophehurpeau/reviewflow/issues/1277))
* **ui:** give the editor's bold its weight
* **ui:** set the editor's passages over the text they come with

## [6.34.1](https://github.com/christophehurpeau/reviewflow/compare/v6.34.0...v6.34.1) (2026-11-15)

### Bug Fixes

* **sdk:** do not list a nested worktree as a checkout file

## [6.34.0](https://github.com/christophehurpeau/reviewflow/compare/v6.33.0...v6.34.0) (2026-11-15)

### Features

* **app:** clone a repository without checkout into a repositories folder
* **app:** repository workspace with live updates and a files editor
* **deps:** update dependency @pierre/diffs to v1.6.4 ([#1268](https://github.com/christophehurpeau/reviewflow/issues/1268))
* **deps:** update dependency emoji-regex to v11 ([#1274](https://github.com/christophehurpeau/reviewflow/issues/1274))
* **deps:** update dependency oxc-parser to v0.158.0 ([#1272](https://github.com/christophehurpeau/reviewflow/issues/1272))
* **deps:** update liwi to v15.2.0 ([#1269](https://github.com/christophehurpeau/reviewflow/issues/1269))

### Bug Fixes

* **app-expo:** pre-bundle the diff worker so storybook tests do not reload mid-run

### Performance Improvements

* **sdk:** skip the pull request head check merge-base already makes

## [6.33.0](https://github.com/christophehurpeau/reviewflow/compare/v6.32.0...v6.33.0) (2026-11-15)

### Features

* **deps:** update dependency express to v5.3.0 ([#1271](https://github.com/christophehurpeau/reviewflow/issues/1271))
* read every pull request of a head branch

### Bug Fixes

* **deps:** update dependency @pierre/trees to v1.0.0 ([#1267](https://github.com/christophehurpeau/reviewflow/issues/1267))

## [6.32.0](https://github.com/christophehurpeau/reviewflow/compare/v6.31.0...v6.32.0) (2026-11-12)

### Features

* **sdk:** count the passed, failed and pending checks of a pull request
* **sdk:** report each file's status and line counts in a checkout diff
* split the closed pull requests by day
* **ui:** add a pull request card for a side column
* **ui:** export a changed files tree and render one file of a diff

### Bug Fixes

* exclude draft pull requests from changes requested
* exclude draft pull requests from ready to merge

## [6.31.0](https://github.com/christophehurpeau/reviewflow/compare/v6.30.1...v6.31.0) (2026-11-12)

### Features

* **ui:** let a host offer to close the processes inside a worktree before removing it
* **ui:** show who resolved a review thread

### Bug Fixes

* **reviewflow:** propagate team renames and deletions to their embeds

## [6.30.1](https://github.com/christophehurpeau/reviewflow/compare/v6.30.0...v6.30.1) (2026-11-09)

### Bug Fixes

* **ui:** lay out the commit message fields full width in the merge and suggestion dialogs ([#1263](https://github.com/christophehurpeau/reviewflow/issues/1263))

## [6.30.0](https://github.com/christophehurpeau/reviewflow/compare/v6.29.0...v6.30.0) (2026-11-09)

### Features

* **app:** run on linux ([#1256](https://github.com/christophehurpeau/reviewflow/issues/1256))
* filter pull request views and add a closed view ([#1262](https://github.com/christophehurpeau/reviewflow/issues/1262))

## [6.29.0](https://github.com/christophehurpeau/reviewflow/compare/v6.28.0...v6.29.0) (2026-11-09)

### Features

* **app:** show a branch's pull requests, merged ones included, on the branch and checkout screens
* **app:** show a local branch's merged or closed pull request in the repository list, from reviewflow
* **sdk:** a branch's pull requests in every state, a reused name's older ones left out
* **ui:** branch pull request buttons, merged and closed ones included
* **ui:** say when commit by commit is turned on by default

### Bug Fixes

* **deps:** update dependency @lezer/highlight to v1.2.5 ([#1254](https://github.com/christophehurpeau/reviewflow/issues/1254))
* read open pull requests' fullDatabaseId and never return a partial list
* **reviewflow:** log a pull request lock with the event that takes it
* **reviewflow:** run a reschedule with the event that scheduled it
* **reviewflow:** store closed the pull requests github sent no closed webhook for
* **reviewflow:** update excluded repository names in PR title parsing
* **sdk:** name an ignored directory once before a worktree removal, regenerable ones unread
* **sdk:** read a pending review request as review required in the gh pr query
* **ui:** never render another range's diff under the commit stepped to

## [6.28.0](https://github.com/christophehurpeau/reviewflow/compare/v6.27.0...v6.28.0) (2026-11-08)

### Features

* **ui:** wording props on the worktree removal button, export formatDataAge

## [6.27.0](https://github.com/christophehurpeau/reviewflow/compare/v6.26.0...v6.27.0) (2026-11-08)

### Features

* **app:** branch parameter on the repository diff and commits routes
* **app:** branch screen, and pressable branch rows opening it or their checkout
* **app:** branches and open pull requests routes, checkout reads on a worktree
* **app:** edit the repositories folder (defaultRepoPath) in settings
* **app:** list the configured repositories and diff their checked-out branch
* **app:** open a checkout on its uncommitted changes, branch or history
* **app:** open the repository screen from a pull request's repository name
* **app:** pull a checked-out branch from the repository screen, board-style pull request rows
* **app:** recent commits, pull and push, and checkouts found under the repositories folder
* **app:** remove a worktree from the repository screen
* **app:** repository screen with worktrees, branches and their pull requests
* **app:** several repositories folders, autodiscover, cached scan
* **app:** worktree status and removal routes, pull request heads kept as pushed
* **sdk:** read a checkout's branch diff against its default branch
* **sdk:** read the commits and the diff of a local branch that is not checked out
* **sdk:** read worktrees, local branches and open pull requests of a repository
* **sdk:** recent commits, a commit's diff, and pull or push of a checkout
* **sdk:** uncommitted diff scope, pushed commits and branch commit count
* **sdk:** uninterruptible git option for commands that delete files
* **sdk:** worktree removal status, shared refusals and a removal that never forces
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

* **sdk:** never mark the base branch merged
* **ui:** review status from reviewflow, repo name in header, centered badges
* **ui:** title the branches section as local branches

## [6.26.0](https://github.com/christophehurpeau/reviewflow/compare/v6.25.0...v6.26.0) (2026-11-08)

### Features

* **ui:** status accents slot, violet merged in the app

## [6.25.0](https://github.com/christophehurpeau/reviewflow/compare/v6.24.0...v6.25.0) (2026-11-08)

### Features

* **app:** find checkouts under defaultRepoPath, ~/dev/ by default
* **app:** settings in cards, two columns on a large screen
* **sdk:** put the root group last in the diff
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

## [6.24.0](https://github.com/christophehurpeau/reviewflow/compare/v6.23.0...v6.24.0) (2026-11-08)

### Features

* **deps:** update codemirror ([#1251](https://github.com/christophehurpeau/reviewflow/issues/1251))
* **ui:** fold files changed into the review tab

### Bug Fixes

* **ui:** size the split diff to the screen, not the window

## [6.23.0](https://github.com/christophehurpeau/reviewflow/compare/v6.22.2...v6.23.0) (2026-11-08)

### Features

* **app:** expand ~ in checkout paths of config.json
* **sdk:** share pr status, board facts and relative date

### Bug Fixes

* **ui:** dark editor tokens under the system color mode

## [6.22.2](https://github.com/christophehurpeau/reviewflow/compare/v6.22.1...v6.22.2) (2026-11-08)

### Bug Fixes

* add mongodbBinaryCacheKeyFile to configuration
* **app:** log through nightingale-app-console instead of raw json lines
* build with the wasm rollup on cpus without avx2
* **deps:** update dependency @lezer/common to v1.5.5 ([#1252](https://github.com/christophehurpeau/reviewflow/issues/1252))

## [6.22.1](https://github.com/christophehurpeau/reviewflow/compare/v6.22.0...v6.22.1) (2026-11-08)

Note: no notable changes


## [6.22.0](https://github.com/christophehurpeau/reviewflow/compare/v6.21.0...v6.22.0) (2026-11-08)

### Features

* add the local review app
* **webapp:** add a compact density option
* **webapp:** explain why creating a personal token is disabled
* **webapp:** resolve the system color mode in css

### Bug Fixes

* **deps:** refresh @expo/config-plugins to drop uuid 7.0.3 [security] ([#1245](https://github.com/christophehurpeau/reviewflow/issues/1245))
* **deps:** update dependency mingo to v7.2.7 ([#1246](https://github.com/christophehurpeau/reviewflow/issues/1246))
* **deps:** update follow-redirects to 1.16.2 [security] ([#1244](https://github.com/christophehurpeau/reviewflow/issues/1244))
* **deps:** update joi to 17.13.9 [security] ([#1242](https://github.com/christophehurpeau/reviewflow/issues/1242))
* **deps:** update node-forge to 1.4.2 [security] ([#1241](https://github.com/christophehurpeau/reviewflow/issues/1241))
* **deps:** update octokit monorepo ([#1210](https://github.com/christophehurpeau/reviewflow/issues/1210))
* **deps:** update storybook and @storybook/addon-vitest to v10.6.2 [security] ([#1232](https://github.com/christophehurpeau/reviewflow/issues/1232))
* **deps:** update vitest to v4.1.12 [security] ([#1240](https://github.com/christophehurpeau/reviewflow/issues/1240))

## [6.21.0](https://github.com/christophehurpeau/reviewflow/compare/v6.20.0...v6.21.0) (2026-10-18)

### Features

* date reviewflow's own comment and description edits
* store check run and status details and expose them in the read api

### Bug Fixes

* coalesce stream events per pull request
* cut an api response that fails after it started
* harden the pull request stream against vanished, slow and failing readers

### Performance Improvements

* wake gated subscriptions only when a relayed write changes the paid flag

## [6.20.0](https://github.com/christophehurpeau/reviewflow/compare/v6.19.0...v6.20.0) (2026-10-18)

### Features

* expose labels, review comment and body edit dates in the read api

## [6.19.0](https://github.com/christophehurpeau/reviewflow/compare/v6.18.0...v6.19.0) (2026-10-18)

### Features

* store baseSha and expose it in the read api

### Bug Fixes

* **webapp:** align contact link with the not-enabled message text

## [6.18.0](https://github.com/christophehurpeau/reviewflow/compare/v6.17.0...v6.18.0) (2026-10-18)

### Features

* gate live updates and the read API behind per-account paid features
* report errors to Sentry and log with nightingale in both servers
* show the token controls disabled with a message when the API is not enabled
* switch the store relay off with STORE_RELAY_DISABLED

### Bug Fixes

* refuse the admin to sessions of the editor extension

## [6.17.0](https://github.com/christophehurpeau/reviewflow/compare/v6.16.1...v6.17.0) (2026-10-18)

### Features

* cap live subscriptions, degrade to fetch only past the limit
* follow org membership changes in live subscriptions
* lower the per user live subscription limit to 45, reword the paused notice
* record the last conversation comment activity on pull requests
* relay bot writes to the webapp server subscriptions
* report the store relay state in GET /api/health/v1
* stream pull request changes as server-sent events on GET /api/stream/v1
* tell the user when live updates are paused
* tell the user which live subscription limit paused their updates

## [6.16.1](https://github.com/christophehurpeau/reviewflow/compare/v6.16.0...v6.16.1) (2026-10-17)

### Bug Fixes

* check the slack sign-in token with users.identity

## [6.16.0](https://github.com/christophehurpeau/reviewflow/compare/v6.15.1...v6.16.0) (2026-10-17)

### Features

* add GET /api/health on the bot and webapp servers

## [6.15.1](https://github.com/christophehurpeau/reviewflow/compare/v6.15.0...v6.15.1) (2026-10-16)

Note: no notable changes


## [6.15.0](https://github.com/christophehurpeau/reviewflow/compare/v6.14.0...v6.15.0) (2026-10-16)

### Features

* ask to sign in to slack again when the user token was revoked
* **core:** add PrDetail, the read api pull request shape
* **modules:** show unresolved review threads on pull request rows
* record mergeable on prs, reset it when the base branch moves
* **reviewflow:** strike the slack review message once its threads are resolved
* send a slack dm on merge conflict, struck through once resolved
* show unresolved conversations in the status and retry automerge when resolved
* strike resolved review comments in slack
* track unresolved review threads on prs
* **webapp-server:** add GET /api/board/v1 and /api/board-bucket/v1
* **webapp-server:** add GET /api/health/v1
* **webapp-server:** add GET /api/pr/v1/:owner/:repo/:number
* **webapp-server:** add POST /api/prs-lookup/v1
* **webapp-server:** add the read api with personal token auth and GET /api/me/v1
* **webapp-server:** conditional requests on the read api GETs
* **webapp-server:** rate limit the read api per token and failed auth per ip

### Bug Fixes

* **reviewflow:** strike the blocks of slack messages marked as done
* **reviewflow:** strike the comment body of slack messages marked as done

## [6.14.0](https://github.com/christophehurpeau/reviewflow/compare/v6.13.0...v6.14.0) (2026-10-12)

### Features

* add personal api tokens
* let org owners allow personal api tokens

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

* **codeReview:** correct logic for missing review condition
* **core:** expose init ready promise and tolerate a missing collection
* **core:** include authored prs in owner buckets
* **deps:** update fast-copy to 4.1.2 ([#1223](https://github.com/christophehurpeau/reviewflow/issues/1223))
* **reviewflow:** notify pr author on review, comment, draft and dismiss when not assigned

## [6.12.0](https://github.com/christophehurpeau/reviewflow/compare/v6.11.0...v6.12.0) (2026-10-03)

### Features

* **webapp:** add favicon and regenerate logos with the palette on build:theme
* **webapp:** migrate to alouette 24 and the sidebar app layout
* **webapp:** redesign landing page
* **webapp:** tint list section titles with the accent, not only the icon
* **webapp:** update alouette to 23.0.0
* **webapp:** use the checks mark as header brand logo

### Bug Fixes

* **deps:** refresh webapp expo toolchain for xmldom, js-yaml and image-size alerts ([#1214](https://github.com/christophehurpeau/reviewflow/issues/1214))
* **deps:** update brace-expansion to 1.1.21 and 5.0.12 ([#1216](https://github.com/christophehurpeau/reviewflow/issues/1216))
* **deps:** update qs to 6.16.0 ([#1215](https://github.com/christophehurpeau/reviewflow/issues/1215))
* **deps:** update storybook react-native to 10.6.0 for valibot alert ([#1217](https://github.com/christophehurpeau/reviewflow/issues/1217))
* **webapp:** give pr rows with actions a listitem role
* **webapp:** show connection banner only on signed in connection drops

## [6.11.0](https://github.com/christophehurpeau/reviewflow/compare/v6.10.0...v6.11.0) (2026-09-24)

### Features

* update icons

### Bug Fixes

* add criteria to exclude PR author from review buckets
* sync org throwed error because of unsupported case in liwi dependency

## [6.10.0](https://github.com/christophehurpeau/reviewflow/compare/v6.9.0...v6.10.0) (2026-09-14)

### Features

* minor cosmetic changes in webapp
* prepare for vscode extension
* update alouette

## [6.9.0](https://github.com/christophehurpeau/reviewflow/compare/v6.8.4...v6.9.0) (2026-09-11)

### Features

* **slack:** add the start review link in the review requested messages

## [6.8.4](https://github.com/christophehurpeau/reviewflow/compare/v6.8.3...v6.8.4) (2026-09-11)

### Bug Fixes

* do not start a review twice from one click
* missing creator and add tests
* tracked prs in re-requested section should not appear as untracked in requested section

## [6.8.3](https://github.com/christophehurpeau/reviewflow/compare/v6.8.2...v6.8.3) (2026-09-11)

### Bug Fixes

* ensure probot logger is initialized before use

## [6.8.2](https://github.com/christophehurpeau/reviewflow/compare/v6.8.1...v6.8.2) (2026-09-11)

### Bug Fixes

* add small delay before re-requesting self
* **slack:** pass the rest client to the slack home worker

## [6.8.1](https://github.com/christophehurpeau/reviewflow/compare/v6.8.0...v6.8.1) (2026-09-11)

### Bug Fixes

* move storybook generation inside production check to prevent loading in production builds

## [6.8.0](https://github.com/christophehurpeau/reviewflow/compare/v6.7.0...v6.8.0) (2026-09-11)

### Features

* add comment when automerge not enabled
* add module start task and update dev script to include modules
* add script for redelivering failed GitHub App webhook deliveries
* align and improve dashboard slack and webapp
* enhance PR bucket functionality with new sorting, indexing, and UI improvements
* implement ColorModeProvider and integrate into layout and header components
* improve slack blocks by reverting some changes and improving others
* start review button to avoid multiple review starting on the same team
* update alouette
* visual improvements

### Bug Fixes

* enhance error handling for already merged pull requests in auto merge logic
* fixes on urls and missing dates and missing authors/assignees with better harmonized format
* replace deleteByKey with deleteMany for repository operations
* title missing when no drafts
* update regex to handle missing closing quote in revert titles
* **webapp:** ignore pending checks excluded by configuration

## [6.7.0](https://github.com/christophehurpeau/reviewflow/compare/v6.6.0...v6.7.0) (2026-08-16)

### Features

* add webapp URL configuration and legacy redirects
* custom palette
* **deps:** update dependency @sentry/node to v10.70.0 ([#1189](https://github.com/christophehurpeau/reviewflow/issues/1189))

### Bug Fixes

* update icon type to SVGIconElement in LandingScreen

## [6.6.0](https://github.com/christophehurpeau/reviewflow/compare/v6.5.0...v6.6.0) (2026-08-15)

### Features

* **deps:** update dependency alouette to v22.6.0 ([#1200](https://github.com/christophehurpeau/reviewflow/issues/1200))
* implement repository deletion and archiving handling

### Bug Fixes

* **deps:** update dependency react-native-reanimated to v4.5.3 ([#1195](https://github.com/christophehurpeau/reviewflow/issues/1195))
* **deps:** update octokit monorepo ([#1193](https://github.com/christophehurpeau/reviewflow/issues/1193))
* **deps:** update react monorepo to v19.2.8 ([#1198](https://github.com/christophehurpeau/reviewflow/issues/1198))

## [6.5.0](https://github.com/christophehurpeau/reviewflow/compare/v6.4.0...v6.5.0) (2026-08-15)

### Features

* adjust spacing and font size in PR row component for improved layout
* support accounts instead of organizations in PR queries and filters

### Bug Fixes

* **deps:** update dependency react-native-svg to v15.15.5 ([#1196](https://github.com/christophehurpeau/reviewflow/issues/1196))

## [6.4.0](https://github.com/christophehurpeau/reviewflow/compare/v6.3.2...v6.4.0) (2026-08-15)

### Features

* better webapp and split servers

## [6.3.2](https://github.com/christophehurpeau/reviewflow/compare/v6.3.1...v6.3.2) (2026-08-13)

### Features

* sync labels

### Bug Fixes

* implement failed checks and statuses handling for auto merge

