import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { app, shell } from "electron";
import electronUpdater from "electron-updater";
import { isInAppImage } from "./environment.ts";
import { log } from "./log.ts";
import type { MainWindow } from "./mainWindow.ts";
import { macArchOf } from "./nativeApp.ts";
import type {
  DesktopUpdate,
  UpdateEvent,
  UpdateNotice,
  UpdatePolicy,
} from "./updateState.ts";
import {
  initialUpdateState,
  macDownloadUrl,
  offeredUpdate,
  updatePolicyOf,
  updateTransition,
} from "./updateState.ts";

const firstCheckMs = 30_000;
const checkEveryMs = 12 * 3600 * 1000;
const noUpdate = "There is no update to install";

export interface Updates {
  get: () => DesktopUpdate | null;
  /** rejects with a message to show; does not resolve when the app restarts */
  apply: () => Promise<void>;
  /** from the menu: always answers */
  check: () => void;
}

export interface UpdatesOptions {
  ask: MainWindow["ask"];
  onChange: () => void;
  /** leaves nothing running that the installer would meet */
  prepareRestart: () => Promise<void>;
  /** the installation failed: the app goes on */
  cancelRestart: () => Promise<void>;
}

const readPolicy = (): UpdatePolicy | null => {
  const { macSigned } = JSON.parse(
    readFileSync(join(app.getAppPath(), "package.json"), "utf8"),
  ) as { macSigned?: boolean };
  const packageType = join(process.resourcesPath, "package-type");
  return updatePolicyOf({
    isPackaged: app.isPackaged,
    platform: process.platform,
    isMacSigned: macSigned === true,
    isAppImage: isInAppImage(process.env, process.execPath),
    packageType: existsSync(packageType)
      ? readFileSync(packageType, "utf8").trim()
      : null,
  });
};

const firstLine = (message: string): string =>
  (message.split("\n", 1)[0] ?? "").slice(0, 300);

const openDownload = async (version: string): Promise<void> => {
  const arch = macArchOf({
    arch: process.arch,
    isTranslated: app.runningUnderARM64Translation,
  });
  await shell.openExternal(macDownloadUrl(version, arch));
};

/** An app which is not updated only says so when asked. */
const withoutUpdates = (ask: MainWindow["ask"]): Updates => ({
  get: () => null,
  apply: () => Promise.reject(new Error(noUpdate)),
  check: () => {
    ask({
      type: "info",
      message: "Updates are not available",
      detail: app.isPackaged
        ? "This package of reviewflow is not updated by the app."
        : "The app runs from its sources.",
    }).catch(log.error);
  },
});

export const setUpUpdates = ({
  ask,
  onChange,
  prepareRestart,
  cancelRestart,
}: UpdatesOptions): Updates => {
  const policy = readPolicy();
  if (policy === null) return withoutUpdates(ask);

  const { autoUpdater } = electronUpdater;
  autoUpdater.logger = log;
  autoUpdater.autoDownload = policy.downloads;
  autoUpdater.autoInstallOnAppQuit = policy.installsOnQuit;
  autoUpdater.disableWebInstaller = true;

  let state = initialUpdateState;
  let applying: Promise<void> | null = null;

  const restart = async (): Promise<void> => {
    await prepareRestart();
    const failed = new Promise<never>((_resolve, reject) => {
      autoUpdater.once("error", reject);
    });
    try {
      autoUpdater.quitAndInstall(false, true);
      // the app quits, unless it fails
      await failed;
    } catch (error) {
      log.error("The update could not be installed", error);
      await cancelRestart();
      throw new Error(
        `The update could not be installed: ${firstLine(error instanceof Error ? error.message : String(error))}`,
        { cause: error },
      );
    }
  };
  const apply = (): Promise<void> => {
    const update = offeredUpdate(state);
    if (update === null) return Promise.reject(new Error(noUpdate));
    if (update.kind === "download") return openDownload(update.version);
    applying ??= restart().finally(() => {
      applying = null;
    });
    return applying;
  };

  const propose = async (
    message: string,
    detail: string,
    button: string,
  ): Promise<void> => {
    const response = await ask({
      type: "info",
      message,
      detail,
      buttons: [button, "Later"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) await apply();
  };
  const show = async (notice: UpdateNotice): Promise<void> => {
    switch (notice.type) {
      case "ready":
        await propose(
          `reviewflow ${notice.version} is ready`,
          "reviewflow restarts to install it. File edits you have not saved are lost. Comments and reviews being written are kept.",
          "Restart to Update",
        );
        break;
      case "available":
        await propose(
          `reviewflow ${notice.version} is available`,
          `You have ${app.getVersion()}. Download it, then replace the app in your Applications folder.`,
          "Download",
        );
        break;
      case "downloading":
        await ask({
          type: "info",
          message: `Downloading reviewflow ${notice.version}`,
          detail: "You can go on working: the app tells when it is ready.",
        });
        break;
      case "upToDate":
        await ask({
          type: "info",
          message: "reviewflow is up to date",
          detail: `Version ${app.getVersion()}`,
        });
        break;
      case "failed":
        await ask({
          type: "warning",
          message: "Could not check for updates",
          detail: firstLine(notice.message),
        });
        break;
      // no default
    }
  };

  const handle = (event: UpdateEvent): void => {
    const before = offeredUpdate(state);
    const {
      state: next,
      notice,
      startsCheck,
    } = updateTransition(policy, state, event);
    state = next;
    const after = offeredUpdate(state);
    if (before?.version !== after?.version || before?.kind !== after?.kind) {
      onChange();
    }
    if (notice) {
      show(notice).catch((error: unknown) => {
        log.error(error);
        ask({
          type: "error",
          message: "The update failed",
          detail: error instanceof Error ? error.message : String(error),
        }).catch(log.error);
      });
    }
    if (startsCheck) {
      autoUpdater
        .checkForUpdates()
        .then((result) => result?.downloadPromise)
        // told by the `error` event too
        .catch(() => {});
    }
  };

  autoUpdater.on("update-available", ({ version }) => {
    handle({ type: "found", version });
  });
  autoUpdater.on("update-not-available", () => {
    handle({ type: "notFound" });
  });
  autoUpdater.on("update-downloaded", ({ version }) => {
    handle({ type: "downloaded", version });
  });
  autoUpdater.on("error", ({ message }) => {
    handle({ type: "failed", message });
  });

  const checkInBackground = (): void => {
    handle({ type: "check", isAsked: false });
  };
  setTimeout(checkInBackground, firstCheckMs);
  setInterval(checkInBackground, checkEveryMs);

  return {
    get: () => offeredUpdate(state),
    apply,
    check: () => {
      handle({ type: "check", isAsked: true });
    },
  };
};
