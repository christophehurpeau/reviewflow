import { useEffect, useEffectEvent } from "react";

/**
 * Has the browser, or the desktop app, ask before the page is closed or
 * reloaded while `isUnsaved` answers true, for a text kept nowhere else
 * (unlike a draft, see `useDraftText`). Read when the page is about to go.
 * Nothing on native, nor when leaving a screen inside the app.
 */
export const useUnsavedEdit = (isUnsaved: () => boolean): void => {
  const read = useEffectEvent(isUnsaved);
  useEffect(() => {
    if (typeof globalThis.addEventListener !== "function") return undefined;
    const ask = (event: Event): void => {
      if (read()) event.preventDefault();
    };
    globalThis.addEventListener("beforeunload", ask);
    return () => {
      globalThis.removeEventListener("beforeunload", ask);
    };
  }, []);
};
