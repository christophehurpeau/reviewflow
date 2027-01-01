export interface QuitHost {
  /** the page holds edits which quitting loses */
  hasUnsavedEdits: () => Promise<boolean>;
  /** false to stay */
  askToLeave: () => Promise<boolean>;
  flushStorage: () => void;
  /** once the writes in flight are done, or given up by the user */
  stopServer: () => Promise<void>;
  /** whether the window closes, without a question of the page */
  letClose: (mayClose: boolean) => void;
  quit: () => void;
}

export interface QuitSequence {
  /** nothing is left to wait for: the app may end */
  canQuit: () => boolean;
  /** of the user, asked once however many times it is called. False to stay */
  request: () => Promise<boolean>;
  /** of a signal: nobody is there to answer */
  requestWithoutQuestion: () => void;
  /** of an update, already confirmed: all is stopped, the installer quits */
  prepare: () => Promise<void>;
  /** the installer failed: the app goes on */
  cancel: () => void;
  /** the computer stops: the app ends at once, unless the user cancels that */
  endSession: () => void;
}

/** a session which did not end by then goes on */
export const sessionEndMs = 30_000;

/**
 * What quitting waits for. Nothing is stopped before the user agreed to leave,
 * so that staying leaves an app which works.
 */
export const createQuitSequence = (
  host: QuitHost,
  onError: (error: unknown) => void,
): QuitSequence => {
  let canQuit = false;
  let isPreparing = false;
  let asking: Promise<boolean> | null = null;
  let stopping: Promise<void> | null = null;

  const allow = (isAllowed: boolean): void => {
    canQuit = isAllowed;
    host.letClose(isAllowed);
  };
  const stop = (): Promise<void> => {
    host.flushStorage();
    stopping ??= host.stopServer();
    return stopping;
  };
  const quit = async (): Promise<void> => {
    try {
      await stop();
    } catch (error) {
      onError(error);
    }
    allow(true);
    host.quit();
  };
  const mayLeave = async (): Promise<boolean> =>
    !(await host.hasUnsavedEdits()) || host.askToLeave();

  const requestWithoutQuestion = (): void => {
    // the installer quits by itself
    if (isPreparing || stopping) return;
    quit().catch(onError);
  };

  return {
    canQuit: () => canQuit,
    request: () => {
      if (isPreparing || stopping) return Promise.resolve(true);
      asking ??= mayLeave()
        .then((leaves) => {
          if (leaves) requestWithoutQuestion();
          return leaves;
        })
        .finally(() => {
          asking = null;
        });
      return asking;
    },
    requestWithoutQuestion,
    prepare: async () => {
      isPreparing = true;
      await stop();
      allow(true);
    },
    cancel: () => {
      isPreparing = false;
      stopping = null;
      allow(false);
    },
    endSession: () => {
      if (isPreparing || stopping) return;
      host.flushStorage();
      allow(true);
      setTimeout(() => {
        if (!isPreparing && !stopping) allow(false);
      }, sessionEndMs).unref();
    },
  };
};
