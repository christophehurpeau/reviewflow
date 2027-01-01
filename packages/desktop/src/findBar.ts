import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { WebContentsView } from "electron";
import { log } from "./log.ts";

const width = 340;
const height = 40;
const margin = 12;
/** A click on a region which drags the window never reaches the view above it. */
const withoutDragging = "* { app-region: no-drag !important; }";

export interface FindBar {
  open: () => void;
  /** to the next match, or the previous one. Opens the bar if needed */
  step: (forward: boolean) => void;
  close: () => void;
}

/**
 * Electron has none. In a view of its own, above the page: in the page, the bar
 * would find its own text.
 */
export const createFindBar = (window: BrowserWindow): FindBar => {
  const { webContents: page } = window;
  const pages = join(import.meta.dirname, "pages");
  let text = "";
  let isOpen = false;
  let opening: Promise<WebContentsView> | null = null;
  let draggingStopped: Promise<string> | null = null;

  const place = (view: WebContentsView): void => {
    const { width: windowWidth } = window.getContentBounds();
    view.setBounds({
      x: Math.max(0, windowWidth - width - margin),
      y: margin,
      width: Math.min(width, windowWidth),
      height,
    });
  };
  const findAgain = (forward: boolean): void => {
    if (text !== "") page.findInPage(text, { forward, findNext: false });
  };
  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    page.stopFindInPage("keepSelection");
    draggingStopped
      ?.then((key) => page.removeInsertedCSS(key))
      // gone with the page it was in
      .catch(() => {});
    draggingStopped = null;
    opening
      ?.then((view) => {
        window.contentView.removeChildView(view);
      })
      .catch(log.error);
    page.focus();
  };

  const load = async (): Promise<WebContentsView> => {
    const view = new WebContentsView({
      webPreferences: {
        preload: join(pages, "findBarPreload.cjs"),
        sandbox: true,
        contextIsolation: true,
      },
    });
    const { webContents } = view;
    view.setBackgroundColor("#00000000");
    view.setBorderRadius(8);
    webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    webContents.on("will-navigate", (event) => {
      event.preventDefault();
    });
    // of this page only, unlike with `ipcMain`
    webContents.ipc.on("find", (_event, value: unknown) => {
      text = typeof value === "string" ? value : "";
      if (text === "") page.stopFindInPage("clearSelection");
      else page.findInPage(text, { findNext: true });
    });
    webContents.ipc.on("find-step", (_event, forward: unknown) => {
      findAgain(forward !== false);
    });
    webContents.ipc.on("find-close", close);
    page.on("found-in-page", (_event, { activeMatchOrdinal, matches }) => {
      webContents.send("find-result", {
        active: activeMatchOrdinal,
        count: matches,
      });
    });
    window.on("resize", () => {
      if (isOpen) place(view);
    });
    window.once("closed", () => {
      webContents.close();
    });
    await webContents.loadFile(join(pages, "findBar.html"));
    return view;
  };
  const open = (): void => {
    const wasOpen = isOpen;
    isOpen = true;
    draggingStopped ??= page.insertCSS(withoutDragging);
    opening ??= load();
    opening
      .then((view) => {
        if (!isOpen || window.isDestroyed()) return;
        if (!wasOpen) {
          place(view);
          window.contentView.addChildView(view);
          // what was found before it was closed
          if (text !== "") page.findInPage(text, { findNext: true });
        }
        view.webContents.focus();
        view.webContents.send("find-open");
      })
      .catch(log.error);
  };
  // another page has other matches
  page.on("did-navigate", close);

  return {
    open,
    step: (forward) => {
      if (isOpen) findAgain(forward);
      else open();
    },
    close,
  };
};
