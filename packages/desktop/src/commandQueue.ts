/** What the menu asks of the page, as `desktopBridge.ts` of app-expo has it. */
export type Command = "openPullRequest" | "settings";

export interface CommandQueue {
  /** now, or once the page listens */
  send: (command: Command) => void;
  /** the page listens, or no longer does */
  setListening: (isListening: boolean) => void;
}

/** Keeps the last command chosen while the page is not there to hear it. */
export const createCommandQueue = (
  deliver: (command: Command) => void,
): CommandQueue => {
  let isListening = false;
  let waiting: Command | null = null;
  return {
    send: (command) => {
      if (isListening) deliver(command);
      else waiting = command;
    },
    setListening: (listens) => {
      isListening = listens;
      if (!listens || waiting === null) return;
      const command = waiting;
      waiting = null;
      deliver(command);
    },
  };
};
