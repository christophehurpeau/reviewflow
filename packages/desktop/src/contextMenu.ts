import type { WebContents } from "electron";
import { Menu, app, clipboard } from "electron";
import { contextMenuTemplate } from "./contextMenuTemplate.ts";

/** Electron has no menu of its own for a right click in a page. */
export const setUpContextMenu = (
  webContents: WebContents,
  openLink: (url: string) => void,
): void => {
  webContents.on("context-menu", (_event, params) => {
    const template = contextMenuTemplate(params, {
      replaceMisspelling: (word) => {
        webContents.replaceMisspelling(word);
      },
      learnSpelling: (word) => {
        webContents.session.addWordToSpellCheckerDictionary(word);
      },
      openLink,
      copyText: (text) => {
        clipboard.writeText(text);
      },
      copyImage: () => {
        webContents.copyImageAt(params.x, params.y);
      },
      inspect: app.isPackaged
        ? null
        : () => {
            webContents.inspectElement(params.x, params.y);
          },
    });
    if (template.length > 0) Menu.buildFromTemplate(template).popup();
  });
};
