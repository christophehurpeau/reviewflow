export interface StopServerOptions {
  /** ends the writes in flight, in 30 s at most */
  close: () => Promise<void>;
  /** ends once the git commands which delete files have */
  gitSettled: () => Promise<void>;
  platform: NodeJS.Platform;
  /** only git is waited for from now on, as long as it takes */
  onClosed: () => void;
}

/**
 * What the process of the server waits for before it exits. On Windows, a
 * worktree being created or removed would stop halfway with it; elsewhere, git
 * goes on without it.
 */
export const stopServer = async ({
  close,
  gitSettled,
  platform,
  onClosed,
}: StopServerOptions): Promise<void> => {
  try {
    await close();
  } finally {
    onClosed();
    if (platform === "win32") await gitSettled();
  }
};
