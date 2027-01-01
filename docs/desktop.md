# Desktop app

[packages/desktop](../packages/desktop) packages the app (`@reviewflow/app` and
the page of `app-expo`) for macOS (arm64 and x64), Windows (x64) and Linux (x64,
AppImage and deb). Users get it from
<https://reviewflow.chapplications.com/desktop>.

Never run so far: a signed build, and the installation of a real update.

## How a release reaches users

[desktop-release.yml](../.github/workflows/desktop-release.yml) runs:

- when the `Release` workflow, dispatched on `main`, succeeds;
- when a `v*` release is published by other means;
- by hand.

It builds and smoke tests the three systems, then publishes. The build of the
`vX.Y.Z` tag is skipped, and the summary of the run says why, when:

- that version is already published;
- no commit since the published version touches `packages/desktop`, `app`,
  `app-expo`, `sdk` or `ui` (release commits aside).

A change elsewhere needs a forced run (`force`): the workflows, the release
scripts, and a bump of a dependency which touches only the lockfile, a security
fix included. A version older than the published one is refused.

| Release                  | Files                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `vX.Y.Z`                 | `reviewflow-X.Y.Z-<system>-<arch>` installers, mac zips, blockmaps, with their provenance attestations  |
| `desktop` (a prerelease) | the latest installers without a version in their name, `SHA256SUMS`, and the update feeds `latest*.yml` |

The download page links to the `desktop` release. Installed apps read their feed
there, which names the files of `vX.Y.Z`. The title of that release,
`Desktop X.Y.Z`, says which version is published. Never delete the release or its
`desktop` tag: installed apps look nowhere else. It is separate from
`releases/latest` because the newest release often has no desktop files.

The download page must be deployed after the first publication, or its links
answer 404.

An installed app checks 30 s after it starts, every 12 hours, and from the menu:

| Installed app     | Update                                           |
| ----------------- | ------------------------------------------------ |
| Windows, AppImage | downloaded, installed by a restart or on quit    |
| deb               | downloaded, installed on click (asks a password) |
| macOS, unsigned   | offers the download of the dmg, replaced by hand |
| macOS, signed     | as Windows                                       |

Nothing ships without a release, security fixes of Electron included.

## Releasing by hand

Run the `Desktop release` workflow from `main`:

```sh
gh workflow run desktop-release.yml                  # the latest release
gh workflow run desktop-release.yml -f tag=v1.2.3    # another one
gh workflow run desktop-release.yml -f force=true    # built even if skipped above
```

Forcing a published version replaces its files while apps may be downloading
them: prefer a new version.

## Turning on signing

Without secrets, the apps are built unsigned (ad hoc signed on macOS). Add them
as secrets of the repository:

| Secret                 | Value                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `MAC_CSC_LINK`         | base64 of a `.p12` export of a "Developer ID Application" certificate (Apple Developer Program) |
| `MAC_CSC_KEY_PASSWORD` | the password of that export                                                                     |
| `APPLE_API_KEY_P8`     | content of the `AuthKey_*.p8` of a team key: App Store Connect, Users and Access, Integrations  |
| `APPLE_API_KEY_ID`     | the key ID of that key                                                                          |
| `APPLE_API_ISSUER`     | the issuer ID, on the same page                                                                 |
| `WIN_CSC_LINK`         | base64 of a `.pfx` code signing certificate                                                     |
| `WIN_CSC_KEY_PASSWORD` | its password                                                                                    |

A signed Mac app is also notarized: with `MAC_CSC_LINK`, the three `APPLE_API_*`
secrets are required and the build fails without them. Certificate authorities
now usually keep Windows keys on a token or in a cloud service, which this
workflow does not handle.

As secrets of the repository, any workflow of any branch can read them. To keep
them to the releases, put them in a GitHub environment instead, when turning
signing on (not tried yet):

1. In the settings of the repository, create the environment `desktop-signing`,
   limit its deployments to the branch `main` and the tags `v*`, and add the
   secrets there only. Create it first: a workflow naming an environment which
   does not exist creates it, without any protection.
2. In [desktop-build.yml](../.github/workflows/desktop-build.yml), add a string
   input `environment`, empty by default, and `environment: ${{ inputs.environment }}`
   to the job `build`.
3. In [desktop-release.yml](../.github/workflows/desktop-release.yml), pass
   `environment: desktop-signing` with the `ref`. Not in `desktop-check.yml`:
   what a pull request builds is never signed. Check that it still builds with
   the empty input.

What changes on macOS:

- a downloaded app opens without going through Privacy & Security;
- an unsigned installed app still only offers the download: its user replaces it
  once by hand, and the signed one then updates itself.

Once a signed version is published, on macOS and Windows alike, sign every later
one with the same identity: installed apps refuse the others.

With it, update what the download page says of unsigned builds, in
[downloads.ts](../packages/webapp/src/sections/desktop/downloads.ts).

## A publication that stopped halfway

Publishing goes in this order: the versioned files, the installers of `desktop`,
the feeds, then the title. Until the title is written, the version counts as not
published, and running the publication again completes it.

- Use "Re-run failed jobs" on the run, not a new one: it publishes the same
  builds, kept 7 days, and skips what is already uploaded. A new build has other
  checksums than the files already there.
- Only once the builds are gone, dispatch the workflow with the same tag.

A file of `desktop` can be missing if the run stopped between the removal of the
old one and the renaming of the new one, uploaded as `next-<name>`. Running it
again fixes it, without a manual cleanup.

## Smoke test and local try

Both start the packaged app without a window, with a profile, a home and a port
of their own, so that they take neither the focus nor the place of the app in
use. `gh` is reported missing to them: no request is made to GitHub.

```sh
pnpm -r --filter "@reviewflow/app..." --filter "@reviewflow/app-expo..." run build
pnpm --filter @reviewflow/desktop run build:mac     # or build:linux, build:windows
pnpm --filter @reviewflow/desktop run smoke
```

To look at it:

```sh
node packages/desktop/scripts/try.ts start
node packages/desktop/scripts/try.ts eval 'document.title'
node packages/desktop/scripts/try.ts screenshot page.png
node packages/desktop/scripts/try.ts quit
```

On an Apple silicon Mac, never run the Intel app (`dist/mac`): it goes through
Rosetta, and the scripts refuse it. CI checks it on an Intel runner.

Pull requests touching the app are built and smoke tested on the three systems,
unsigned, by [desktop-check.yml](../.github/workflows/desktop-check.yml), which
also runs the tests of `sdk`, `app` and `desktop` on Windows.

## Trying an update by hand

No test installs an update. Do it on Windows and with an AppImage for the first
version which follows a published one, and again when `electron-updater`,
`electron-builder` or [updates.ts](../packages/desktop/src/updates.ts) changes:

1. Install the version before the last one, from the files of its `vX.Y.Z`
   release. Windows: `reviewflow-X.Y.Z-windows-x64-setup.exe`. Linux: make
   `reviewflow-X.Y.Z-linux-x64.AppImage` executable, in a folder you can write
   to.
2. Start it, write a comment without sending it, and choose Help > Check for
   Updates…. "Restart to update" comes in the header once it is downloaded.
3. Press it. The app must come back by itself, on the new version (Help > About
   reviewflow), with the comment, and on port 7450.
4. Install the former version again, wait for the button, and quit instead:
   the next start must be the new version.

An AppImage is replaced where it is, under the name of the new version when its
own had one: a launcher pointing at the former name no longer finds it. For the
deb, step 3 asks for a password, cancelling it must leave the app working, and
step 4 changes nothing.

When it fails, `reviewflow.log` tells what the updater did. The user gets out of
it by installing the last version over the other.

## Development

```sh
pnpm dev:desktop
```

It starts the dev server of the page, which reloads it on change, and Electron,
whose window takes the focus. Restart it to see a change of the server or of the
main process. It runs on port 7460 with its own Electron profile
(`reviewflow dev`), beside an installed app, and shares `~/.reviewflow-app`
with it.

## What does not change

- **Port 7450**, the one of `npx @reviewflow/app`: the webapp's links to the
  local app keep working, and the page's drafts and settings, which belong to
  its origin, are the same from one start to the next. When the port is taken,
  the app asks the user: retry, use 7451 (without the drafts of 7450), or quit.
  It never picks a random one nor attaches to the other server.
- **`appId`, `productName` and the packaged name**, in
  [electron-builder.yml](../packages/desktop/electron-builder.yml): the systems
  and the updater know an installed app by them.
- **The feed address** (the `desktop` release): it is written in every installed
  app.

The log of an installed app, `reviewflow.log`, is opened from its menu (Show
Logs). It goes on in another file past 5 MB, the one before is kept as
`reviewflow.log.old`.
