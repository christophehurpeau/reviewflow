# @reviewflow/app

Review any GitHub pull request locally: conversation, checks, commits and the
git diff, read and written with your own `gh` login.

```sh
npx @reviewflow/app
```

Then open http://127.0.0.1:7450. It is also an
[installable desktop app](https://reviewflow.chapplications.com/desktop).

Requires node 24.24 (24.x) or 26.15 or later, git and the [GitHub CLI](https://cli.github.com)
logged in (`gh auth login`). The key encrypting the stored credentials lives in
the login keychain on macOS; elsewhere, in a 0600 file under
`$XDG_DATA_HOME/reviewflow-app` (default `~/.local/share`), outside the app home.

| Variable                 | Default                       | Purpose                                         |
| ------------------------ | ----------------------------- | ----------------------------------------------- |
| `REVIEWFLOW_APP_PORT`    | `7450`                        | port of the loopback server                     |
| `REVIEWFLOW_APP_HOME`    | `~/.reviewflow-app`           | where `config.json` and `credentials.json` live |
| `REVIEWFLOW_APP_GH_PATH` | `gh` found in the usual paths | the GitHub CLI to use                           |

See the [expo app README](https://github.com/christophehurpeau/reviewflow/tree/main/packages/app-expo)
for local checkouts, connecting reviewflow and drafts.
