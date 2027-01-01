import type { IpcMainInvokeEvent, WebContents } from "electron";
import { ipcMain } from "electron";
import { isSameOrigin } from "./origin.ts";
import type { Updates } from "./updates.ts";

export interface BridgeOptions {
  webContents: WebContents;
  /** of the server, the only page which is answered */
  pageUrl: () => string | null;
  updates: Updates;
}

/** The other side of `preload.cjs`. */
export const setUpBridge = ({
  webContents,
  pageUrl,
  updates,
}: BridgeOptions): void => {
  const checkSender = ({ senderFrame }: IpcMainInvokeEvent): void => {
    const url = pageUrl();
    if (
      senderFrame === null ||
      senderFrame !== webContents.mainFrame ||
      url === null ||
      !isSameOrigin(senderFrame.url, url)
    ) {
      throw new Error("Refused");
    }
  };

  ipcMain.handle("get-update", (event) => {
    checkSender(event);
    return updates.get();
  });
  // the message, or null: Electron adds its own text to the errors it passes on
  ipcMain.handle("apply-update", async (event) => {
    checkSender(event);
    try {
      await updates.apply();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
};
