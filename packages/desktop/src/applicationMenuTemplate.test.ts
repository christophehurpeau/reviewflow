import { describe, expect, test, vi } from "vitest";
import type { MenuItemConstructorOptions } from "electron";
import type { ApplicationMenuActions } from "./applicationMenuTemplate.ts";
import { applicationMenuTemplate } from "./applicationMenuTemplate.ts";

const createActions = (): ApplicationMenuActions => ({
  checkForUpdates: vi.fn(),
  openSettings: vi.fn(),
  openPullRequest: vi.fn(),
  openInBrowser: vi.fn(),
  openFindBar: vi.fn(),
  findStep: vi.fn(),
  reload: vi.fn(),
  goBack: vi.fn(),
  goForward: vi.fn(),
  zoom: vi.fn(),
  toggleDevTools: vi.fn(),
  showLogs: vi.fn(),
  showAbout: vi.fn(),
});

const flatten = (
  items: MenuItemConstructorOptions[],
): MenuItemConstructorOptions[] =>
  items.flatMap((item) => [
    item,
    ...(Array.isArray(item.submenu) ? flatten(item.submenu) : []),
  ]);

describe.each([
  ["macOS", true],
  ["Windows and Linux", false],
])("applicationMenuTemplate on %s", (_name, isMac) => {
  test("has each action once", () => {
    const actions = createActions();
    for (const item of flatten(applicationMenuTemplate(isMac, actions))) {
      // the hidden one repeats the item before it
      if (item.visible !== false) (item.click as (() => void) | undefined)?.();
    }
    for (const name of [
      "checkForUpdates",
      "openSettings",
      "openPullRequest",
      "openInBrowser",
      "openFindBar",
      "reload",
      "goBack",
      "goForward",
      "toggleDevTools",
      "showLogs",
      "showAbout",
    ] as const) {
      expect(actions[name], name).toHaveBeenCalledOnce();
    }
    expect(vi.mocked(actions.findStep).mock.calls).toEqual([[true], [false]]);
    expect(vi.mocked(actions.zoom).mock.calls).toEqual([[null], [1], [-1]]);
  });

  test("has no shortcut twice", () => {
    const accelerators = flatten(
      applicationMenuTemplate(isMac, createActions()),
    )
      .map(({ accelerator }) => accelerator)
      .filter((accelerator) => accelerator !== undefined);
    expect(new Set(accelerators).size).toBe(accelerators.length);
  });

  test("quits from the menu of the system", () => {
    const menus = applicationMenuTemplate(isMac, createActions());
    const withQuit = menus.find(
      ({ submenu }) =>
        Array.isArray(submenu) && submenu.some(({ role }) => role === "quit"),
    );
    expect(withQuit?.label).toBe(isMac ? "reviewflow" : "File");
  });
});
