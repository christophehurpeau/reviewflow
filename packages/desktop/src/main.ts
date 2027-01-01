import { join } from "node:path";
import { Menu, app, dialog, session } from "electron";
import { appUrl, registerAppScheme, serveAppFiles } from "./appProtocol.ts";
import { createMainWindow } from "./mainWindow.ts";
import { restrictPermissions } from "./permissions.ts";

/** Development only: a dev server to open instead of web/. */
const { DESKTOP_DEV_URL } = process.env;

const start = (): void => {
  // In development, the default menu has the reload and the devtools.
  if (app.isPackaged) {
    // macOS takes Cmd+Q and Cmd+C from the menus; elsewhere they need none.
    Menu.setApplicationMenu(
      process.platform === "darwin"
        ? Menu.buildFromTemplate([
            { role: "appMenu" },
            { role: "editMenu" },
            { role: "windowMenu" },
          ])
        : null,
    );
  }

  const url = app.isPackaged ? appUrl : (DESKTOP_DEV_URL ?? appUrl);
  serveAppFiles(session.defaultSession, join(import.meta.dirname, "../web"));
  restrictPermissions(session.defaultSession, url);
  const window = createMainWindow(url);
  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });
};

if (!app.isPackaged) {
  // Apart from the installed app, which can then run at the same time.
  app.setPath("userData", join(app.getPath("appData"), `${app.getName()} dev`));
}
registerAppScheme();
app.on("window-all-closed", () => {
  app.quit();
});

if (app.requestSingleInstanceLock()) {
  // Electron is only ready once this module has run: an `await` never ends.
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- see above
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      dialog.showErrorBox(
        `${app.getName()} could not start`,
        error instanceof Error ? error.message : String(error),
      );
      app.exit(1);
    });
} else {
  app.quit();
}
