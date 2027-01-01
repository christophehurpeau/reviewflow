import type { MenuItemConstructorOptions } from "electron";

export interface ApplicationMenuActions {
  checkForUpdates: () => void;
  openSettings: () => void;
  openPullRequest: () => void;
  openInBrowser: () => void;
  openFindBar: () => void;
  findStep: (forward: boolean) => void;
  reload: () => void;
  goBack: () => void;
  goForward: () => void;
  /** null for the actual size */
  zoom: (change: -1 | 1 | null) => void;
  toggleDevTools: () => void;
  showLogs: () => void;
  showAbout: () => void;
}

type Items = MenuItemConstructorOptions[];

const separator: MenuItemConstructorOptions = { type: "separator" };

/**
 * The actions of the view are not the roles of Electron, which apply to what
 * has the focus: it may be the find bar.
 */
export const applicationMenuTemplate = (
  isMac: boolean,
  actions: ApplicationMenuActions,
): Items => {
  const about: MenuItemConstructorOptions = {
    label: "About reviewflow",
    click: actions.showAbout,
  };
  const checkForUpdates: MenuItemConstructorOptions = {
    label: "Check for Updates…",
    click: actions.checkForUpdates,
  };
  const settings: MenuItemConstructorOptions = {
    label: "Settings…",
    accelerator: "CmdOrCtrl+,",
    click: actions.openSettings,
  };
  const appMenu: Items = [
    about,
    checkForUpdates,
    separator,
    settings,
    separator,
    { role: "services" },
    separator,
    { role: "hide" },
    { role: "hideOthers" },
    { role: "unhide" },
    separator,
    { role: "quit" },
  ];

  return [
    ...(isMac ? [{ label: "reviewflow", submenu: appMenu }] : []),
    {
      label: "File",
      submenu: [
        {
          label: "Open Pull Request…",
          accelerator: "CmdOrCtrl+O",
          click: actions.openPullRequest,
        },
        { label: "Open in Browser", click: actions.openInBrowser },
        separator,
        ...(isMac
          ? [{ role: "close" } as const]
          : [settings, separator, { role: "quit" } as const]),
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        separator,
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "selectAll" },
        separator,
        {
          label: "Find…",
          accelerator: "CmdOrCtrl+F",
          click: actions.openFindBar,
        },
        {
          label: "Find Next",
          accelerator: "CmdOrCtrl+G",
          click: () => {
            actions.findStep(true);
          },
        },
        {
          label: "Find Previous",
          accelerator: "CmdOrCtrl+Shift+G",
          click: () => {
            actions.findStep(false);
          },
        },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Reload",
          accelerator: "CmdOrCtrl+R",
          click: actions.reload,
        },
        {
          label: "Back",
          accelerator: isMac ? "Cmd+[" : "Alt+Left",
          click: actions.goBack,
        },
        {
          label: "Forward",
          accelerator: isMac ? "Cmd+]" : "Alt+Right",
          click: actions.goForward,
        },
        separator,
        {
          label: "Actual Size",
          accelerator: "CmdOrCtrl+0",
          click: () => {
            actions.zoom(null);
          },
        },
        {
          label: "Zoom In",
          accelerator: "CmdOrCtrl+Plus",
          click: () => {
            actions.zoom(1);
          },
        },
        // the same key without shift
        {
          label: "Zoom In",
          accelerator: "CmdOrCtrl+=",
          visible: false,
          click: () => {
            actions.zoom(1);
          },
        },
        {
          label: "Zoom Out",
          accelerator: "CmdOrCtrl+-",
          click: () => {
            actions.zoom(-1);
          },
        },
        separator,
        { role: "togglefullscreen" },
        {
          label: "Developer Tools",
          accelerator: isMac ? "Alt+Cmd+I" : "Ctrl+Shift+I",
          click: actions.toggleDevTools,
        },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Show Logs", click: actions.showLogs },
        ...(isMac ? [] : [checkForUpdates, separator, about]),
      ],
    },
  ];
};
