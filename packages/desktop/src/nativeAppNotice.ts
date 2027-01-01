import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { app, dialog, shell } from "electron";
import { offersNativeApp } from "./nativeApp.ts";
import { latestMacDownloadUrl } from "./updateState.ts";

/** Says it once: the browser cannot tell the chip on the download page. */
export const offerNativeApp = async (window: BrowserWindow): Promise<void> => {
  const declined = join(app.getPath("userData"), "native-app-declined");
  const running = {
    platform: process.platform,
    arch: process.arch,
    isTranslated: app.runningUnderARM64Translation,
  };
  if (!offersNativeApp(running, existsSync(declined))) return;
  const { response } = await dialog.showMessageBox(window, {
    type: "info",
    message: "This is the Intel version of reviewflow",
    detail:
      "Your Mac has Apple silicon. The version made for it is faster, and does not need Rosetta.",
    buttons: ["Download", "Not Now"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) await shell.openExternal(latestMacDownloadUrl("arm64"));
  else writeFileSync(declined, "");
};
