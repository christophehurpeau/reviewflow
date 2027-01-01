import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { ipcMain } from "electron";
import type { CommandQueue } from "./commandQueue.ts";
import { isSameOrigin } from "./origin.ts";
import type { Updates } from "./updates.ts";

export interface BridgeOptions {
  window: BrowserWindow;
  commands: CommandQueue;
  /** of the server, the only page which is answered */
  pageUrl: () => string | null;
  updates: Updates;
}

/** The other side of `preload.cjs`. */
export const setUpBridge = ({
  window,
  commands,
  pageUrl,
  updates,
}: BridgeOptions): void => {
  const { webContents } = window;
  const isOurs = ({
    senderFrame,
  }: IpcMainEvent | IpcMainInvokeEvent): boolean => {
    const url = pageUrl();
    return (
      senderFrame !== null &&
      senderFrame === webContents.mainFrame &&
      url !== null &&
      isSameOrigin(senderFrame.url, url)
    );
  };
  const checkSender = (event: IpcMainInvokeEvent): void => {
    if (!isOurs(event)) throw new Error("Refused");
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
  ipcMain.on("listen-to-commands", (event, isListening: unknown) => {
    if (isOurs(event)) commands.setListening(isListening === true);
  });
  // the page which listened is gone
  webContents.on("did-start-navigation", ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) commands.setListening(false);
  });
  webContents.on("render-process-gone", () => {
    commands.setListening(false);
  });

  ipcMain.on("is-full-screen", (event) => {
    // the page waits for it, whoever it is
    event.returnValue = isOurs(event) && window.isFullScreen();
  });
  const tellFullScreen = (): void => {
    webContents.send("full-screen", window.isFullScreen());
  };
  window.on("enter-full-screen", tellFullScreen);
  window.on("leave-full-screen", tellFullScreen);
};
