/** What the desktop app (`packages/desktop`) exposes to the page it loads. */
export interface DesktopUpdate {
  /** `ready`: downloaded, installed by a restart. `download`: a file to get. */
  kind: "download" | "ready";
  version: string;
}

export interface DesktopBridge {
  /** as node's `process.platform` */
  platform: string;
  getUpdate: () => Promise<DesktopUpdate | null>;
  onUpdate: (listener: () => void) => () => void;
  applyUpdate: () => Promise<void>;
}

/** null in a browser and on native */
export const desktopBridge = (): DesktopBridge | null =>
  (globalThis as { reviewflowDesktop?: DesktopBridge }).reviewflowDesktop ??
  null;
