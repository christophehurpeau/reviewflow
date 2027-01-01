<h1 align="center">
  @reviewflow/desktop
</h1>

<p align="center">
  The reviewflow app and its server as a desktop app for macOS, Windows and Linux
</p>

## About

An Electron shell around [@reviewflow/app](../app): the server runs in a process
of its own and the window loads it on `http://127.0.0.1:7450`. It needs git and
the [GitHub CLI](https://cli.github.com) logged in (`gh auth login`).

[Download it](https://reviewflow.chapplications.com/desktop). Releases, signing,
local checks and development: [docs/desktop.md](../../docs/desktop.md).
