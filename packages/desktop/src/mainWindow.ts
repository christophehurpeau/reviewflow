import { join } from "node:path";
import type { MessageBoxOptions } from "electron";
import { BrowserWindow, dialog, nativeTheme, shell } from "electron";
import { setUpContextMenu } from "./contextMenu.ts";
import { externalUrl } from "./externalUrl.ts";
import type { FindBar } from "./findBar.ts";
import { createFindBar } from "./findBar.ts";
import { log } from "./log.ts";
import { isSameOrigin } from "./origin.ts";

const retryMs = 1000;
const abortedCode = -3;
/** a page which stops again that soon would do it forever */
const pageCrashMs = 30_000;

export interface MainWindow {
  window: BrowserWindow;
  findBar: FindBar;
  /** the page of the server, left as it is when it is already there */
  open: (url: string) => void;
  reload: () => void;
  show: () => void;
  /** shows the window with a question, answered by its `cancelId` if it closes */
  ask: (options: MessageBoxOptions) => Promise<number>;
  /** closing it then closes it, where it is otherwise hidden */
  letClose: () => void;
}

export interface MainWindowOptions {
  /** until `show`: nothing comes in front of what is being done */
  startsHidden: boolean;
}

export const openOutside = (url: string): void => {
  const opened = externalUrl(url);
  if (opened !== null) shell.openExternal(opened).catch(log.error);
};

export const createMainWindow = ({
  startsHidden,
}: MainWindowOptions): MainWindow => {
  let url: string | null = null;
  let mayClose = false;
  let questions = new AbortController();
  let lastCrash = 0;
  const window = new BrowserWindow({
    name: "main",
    windowStatePersistence: true,
    width: 1280,
    height: 860,
    minWidth: 400,
    minHeight: 400,
    title: "reviewflow",
    show: !startsHidden,
    autoHideMenuBar: true,
    // No bar on macOS: the page draws under the buttons, and reads in the
    // `titlebar-area-*` of its CSS the room they take.
    ...(process.platform === "darwin" && {
      titleBarStyle: "hidden" as const,
      titleBarOverlay: true,
      // level with the first row of the page
      trafficLightPosition: { x: 16, y: 27 },
    }),
    // until the page draws its own: `--color-screen` of app-expo
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1c2023" : "#eceeef",
    webPreferences: {
      preload: join(import.meta.dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
    },
  });
  const { webContents } = window;

  webContents.setWindowOpenHandler(({ url: opened }) => {
    openOutside(opened);
    return { action: "deny" };
  });
  // the page has the bridge: nothing else may take its place
  const keepOnPage = (event: {
    url: string;
    preventDefault: () => void;
  }): void => {
    if (url !== null && isSameOrigin(event.url, url)) return;
    event.preventDefault();
    openOutside(event.url);
  };
  webContents.on("will-navigate", keepOnPage);
  webContents.on("will-redirect", keepOnPage);
  webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
  setUpContextMenu(webContents, openOutside);

  const show = (): void => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
  };
  const ask = async ({
    signal,
    ...options
  }: MessageBoxOptions): Promise<number> => {
    show();
    const question = {
      ...options,
      signal: AbortSignal.any([questions.signal, ...(signal ? [signal] : [])]),
    };
    // Without a window, macOS stops everything else until the answer.
    const { response } = await (window.isDestroyed()
      ? dialog.showMessageBox(question)
      : dialog.showMessageBox(window, question));
    return response;
  };

  const load = (): void => {
    if (window.isDestroyed() || url === null) return;
    // told by `did-fail-load` too
    window.loadURL(url).catch(() => {});
  };
  webContents.on("did-fail-load", (_event, code, text, _url, isMainFrame) => {
    if (!isMainFrame || code === abortedCode) return;
    log.warn(`The page did not load: ${text}`);
    setTimeout(load, retryMs);
  });
  webContents.on("did-navigate", (_event, opened) => {
    // going back would show the page seen while the server started
    if (url !== null && isSameOrigin(opened, url)) {
      const { navigationHistory } = webContents;
      if (navigationHistory.getEntryAtIndex(0)?.url.startsWith("file:")) {
        navigationHistory.removeEntryAtIndex(0);
      }
    }
  });
  webContents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit") return;
    log.error(`The page stopped: ${reason}`);
    const isAgain = Date.now() - lastCrash < pageCrashMs;
    lastCrash = Date.now();
    if (!isAgain) {
      load();
      return;
    }
    ask({
      type: "error",
      message: "The page stopped twice",
      detail: "Comments and reviews being written are kept.",
      buttons: ["Reload"],
    })
      .then(load)
      .catch(log.error);
  });
  // the buttons of a mouse, on Windows and Linux
  window.on("app-command", (_event, command) => {
    if (command === "browser-backward") webContents.navigationHistory.goBack();
    if (command === "browser-forward") {
      webContents.navigationHistory.goForward();
    }
  });

  if (process.platform === "darwin") {
    window.on("close", (event) => {
      if (mayClose) return;
      event.preventDefault();
      if (!window.isFullScreen()) {
        window.hide();
        return;
      }
      // hidden as it is, it would leave a black screen
      window.once("leave-full-screen", () => {
        window.hide();
      });
      window.setFullScreen(false);
    });
  }
  window
    .loadFile(join(import.meta.dirname, "pages/starting.html"))
    // the page of the server took its place
    .catch(() => {});

  return {
    window,
    findBar: createFindBar(window),
    open: (opened) => {
      if (opened === url) return;
      url = opened;
      load();
    },
    reload: () => {
      if (url !== null) webContents.reload();
    },
    show,
    ask,
    letClose: () => {
      mayClose = true;
      // on macOS, a window does not close under a question
      questions.abort();
      questions = new AbortController();
    },
  };
};
