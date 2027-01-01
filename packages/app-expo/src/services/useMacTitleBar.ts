import { useEffect, useState } from "react";
import { desktopBridge } from "./desktopBridge.ts";

/**
 * Whether the window buttons are over the page: the desktop app on macOS has no
 * title bar, and in full screen no buttons either.
 */
export const useMacTitleBar = (): boolean => {
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => desktopBridge()?.onFullScreen?.(setFullScreen), []);

  return desktopBridge()?.platform === "darwin" && !fullScreen;
};
