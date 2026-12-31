import type { CheckoutWorktree } from "@reviewflow/sdk";
import { formatRelativeDate } from "@reviewflow/sdk";

/** Who keeps the worktree from being removed; null when nothing does. */
export const worktreeLockLabel = ({
  lock,
  lockSession,
}: Pick<CheckoutWorktree, "lock" | "lockSession">): string | null => {
  if (lock === null) return null;
  if (lockSession === undefined) {
    return lock === ""
      ? "protected from removal"
      : `protected from removal: ${lock}`;
  }
  if (lockSession.running === false) {
    return "locked by a Claude session that ended";
  }
  const session = `Claude session ${lockSession.name}`;
  return lockSession.lockedAt === null
    ? session
    : `${session}, since ${formatRelativeDate(lockSession.lockedAt)}`;
};
