import type { PullRequestEdit } from "@reviewflow/sdk";
import { useAction } from "alouette";
import type { ActionHandle } from "alouette";

/** The pull request an action is confirmed on, as it is read. */
export type PullRequestTarget<PullRequest> =
  | { status: "loading" }
  | { status: "failed"; error: unknown }
  | { status: "loaded"; pr: PullRequest };

interface PullRequestToConfirm {
  /** what can be done, or why nothing can */
  step: { edit: PullRequestEdit } | { reason: string };
}

/**
 * The press confirming the edit the target offers. Its rejection is for an
 * `ActionErrorMessage` under the button's whole row, where it has the room.
 */
export const useConfirmEdit = (
  target: PullRequestTarget<PullRequestToConfirm>,
  onConfirm: (edit: PullRequestEdit) => Promise<void>,
): ActionHandle =>
  useAction(
    async () => {
      if (target.status !== "loaded" || !("edit" in target.pr.step)) return;
      await onConfirm(target.pr.step.edit);
    },
    { expectedDurationMs: 1000 },
  );
