import { Menu, app, shell } from "electron";
import { applicationMenuTemplate } from "./applicationMenuTemplate.ts";
import { logPath } from "./log.ts";
import type { MainWindow } from "./mainWindow.ts";
import { openOutside } from "./mainWindow.ts";
import type { Updates } from "./updates.ts";

export const showLogs = (): void => {
  shell.showItemInFolder(logPath());
};

export interface ApplicationMenuOptions {
  mainWindow: MainWindow;
  updates: Updates;
  /** null while there is no server */
  pageUrl: () => string | null;
}

export const setUpApplicationMenu = ({
  mainWindow: { window, findBar, reload },
  updates,
  pageUrl,
}: ApplicationMenuOptions): void => {
  const { webContents } = window;
  app.setAboutPanelOptions({
    applicationName: "reviewflow",
    applicationVersion: app.getVersion(),
    copyright: "Christophe Hurpeau",
    website: "https://github.com/christophehurpeau/reviewflow",
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      applicationMenuTemplate(process.platform === "darwin", {
        checkForUpdates: updates.check,
        openInBrowser: () => {
          if (pageUrl() !== null) openOutside(webContents.getURL());
        },
        openFindBar: findBar.open,
        findStep: findBar.step,
        reload,
        goBack: () => {
          webContents.navigationHistory.goBack();
        },
        goForward: () => {
          webContents.navigationHistory.goForward();
        },
        zoom: (change) => {
          webContents.setZoomLevel(
            change === null ? 0 : webContents.getZoomLevel() + change / 2,
          );
        },
        toggleDevTools: () => {
          webContents.toggleDevTools();
        },
        showLogs,
        showAbout: () => {
          app.showAboutPanel();
        },
      }),
    ),
  );
};
