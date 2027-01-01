import type { DoneActionsList, PullRequestDoneAction } from "@reviewflow/sdk";
import {
  applyDoneActions,
  createDoneActionsStore,
  followDoneActions,
} from "@reviewflow/sdk";
import { useReportGesture } from "alouette";
import { createContext, use, useEffect, useSyncExternalStore } from "react";

/** Outlives the screens: one left and opened again still shows what was done. */
export const DoneActionsContext = createContext(createDoneActionsStore());

/**
 * To call once GitHub or the server answered, from the list of this scope. The
 * viewer's own gesture: the lists apply it at once, even held under the
 * pointer, with what they held back.
 */
export const useRecordDoneAction = (
  scope: string,
): ((prId: string, action: PullRequestDoneAction) => void) => {
  const store = use(DoneActionsContext);
  const reportGesture = useReportGesture();
  return (prId, action) => {
    store.record(prId, action, scope);
    reportGesture();
  };
};

/**
 * What the lists show of what was just done. `scope` names what the server was
 * asked for: a row missing from another scope tells nothing.
 */
export const useApplyDoneActions = <Row extends object>(
  lists: readonly DoneActionsList<Row>[],
  scope: string,
): ((list: DoneActionsList<Row>) => Row[]) => {
  const store = use(DoneActionsContext);
  const stored = useSyncExternalStore(store.subscribe, store.get, store.get);
  // followed during render, so that no frame hides a row the server just changed
  const done = followDoneActions({ lists, scope, done: stored });
  useEffect(() => {
    store.follow(done);
  }, [store, done]);
  return (list) => applyDoneActions(list, done);
};
