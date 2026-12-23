import type { ButtonState } from "alouette";
import { useState } from "react";

const settledDisplayDurationMs = 4000;

export interface MenuSplitActionStatus {
  state: ButtonState | undefined;
  /** null: nothing failed, or it was dismissed */
  error: unknown;
  onDismissError: () => void;
}

export interface MenuSplitAction {
  /** spread on the `MenuSplitButton` */
  status: MenuSplitActionStatus;
  run: (action: () => Promise<void>) => void;
}

/**
 * The pending, success and failure states of what a `MenuSplitButton` runs,
 * shown on its main button even when picked in the menu, which closes on the
 * press.
 */
export const useMenuSplitAction = (): MenuSplitAction => {
  const [state, setState] = useState<ButtonState | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);

  const settle = (settled: ButtonState): void => {
    setState(settled);
    setTimeout(() => {
      setState(undefined);
    }, settledDisplayDurationMs);
  };

  return {
    status: {
      state,
      error,
      onDismissError: () => {
        setError(null);
      },
    },
    run: (action) => {
      setError(null);
      setState("loading");
      action().then(
        () => {
          settle("success");
        },
        (caughtError: unknown) => {
          setError(caughtError);
          settle("failed");
        },
      );
    },
  };
};
