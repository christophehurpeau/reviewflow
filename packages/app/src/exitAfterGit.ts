/** Ctrl+C, Ctrl+Break and the console window closing */
const consoleSignals = ["SIGINT", "SIGBREAK", "SIGHUP"] as const;

interface ExitAfterGitParams {
  system: NodeJS.Platform;
  target: {
    once: (signal: NodeJS.Signals, listener: () => void) => unknown;
    exit: () => void;
  };
  gitSettled: () => Promise<void>;
}

/**
 * On Windows an uninterruptible git dies with this process, so a console signal
 * waits for it before exiting. The same signal sent again exits at once.
 */
export const exitAfterGit = ({
  system,
  target,
  gitSettled,
}: ExitAfterGitParams): void => {
  if (system !== "win32") return;
  const exitOnceSettled = async (): Promise<void> => {
    await gitSettled();
    target.exit();
  };
  for (const signal of consoleSignals) {
    target.once(signal, () => {
      exitOnceSettled().catch(() => {
        target.exit();
      });
    });
  }
};
