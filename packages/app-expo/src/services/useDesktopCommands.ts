import { useEffect, useEffectEvent } from "react";
import type { DesktopCommand } from "./desktopBridge.ts";
import { desktopBridge } from "./desktopBridge.ts";

/** What the application menu of the desktop app asks. Nothing elsewhere. */
export const useDesktopCommands = (
  onCommand: (command: DesktopCommand) => void,
): void => {
  const run = useEffectEvent(onCommand);
  useEffect(
    () =>
      desktopBridge()?.onCommand?.((command) => {
        run(command);
      }),
    [],
  );
};
