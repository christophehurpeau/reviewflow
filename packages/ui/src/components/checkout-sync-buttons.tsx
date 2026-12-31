import type { CheckoutStatus } from "@reviewflow/sdk";
import { pullRefusal, pushRefusal } from "@reviewflow/sdk";
import { ActionButton } from "alouette";
import { CloudArrowDownRegularIcon } from "alouette-icons/phosphor-icons/CloudArrowDown";
import { CloudArrowUpRegularIcon } from "alouette-icons/phosphor-icons/CloudArrowUp";
import type { ReactNode } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";

const runThen = async (
  action: () => Promise<void>,
  onDone: () => void,
): Promise<void> => {
  try {
    await action();
  } finally {
    onDone();
  }
};

export interface CheckoutPullButtonProps {
  status: CheckoutStatus;
  /** what the user calls this checkout, so each label names one of several */
  name: string;
  onPull: () => Promise<void>;
  /** after every press, succeeded or not: git state moved either way, or may have */
  onDone: () => void;
}

/** Shown only when `pullRefusal` would not refuse it; see `CheckoutSyncButtons`. */
export function CheckoutPullButton({
  status,
  name,
  onPull,
  onDone,
}: CheckoutPullButtonProps): ReactNode {
  if (pullRefusal(status) !== null) return null;
  return (
    <ActionButton
      expectedDurationMs={1000}
      text={`Pull ${String(status.behind)}`}
      icon={<CloudArrowDownRegularIcon />}
      accent="brand"
      variant="tonal"
      size="sm"
      aria-label={`Pull ${name}`}
      errorMessageVariant="flat"
      errorToMessage={errorToMessage}
      onPress={() => runThen(onPull, onDone)}
    />
  );
}

export interface CheckoutSyncButtonsProps extends CheckoutPullButtonProps {
  hasOrigin: boolean;
  onPush: () => Promise<void>;
}

/**
 * Pull and Push appear only when `pullRefusal` / `pushRefusal` would not refuse
 * them — the server asks the same question before running git, so a button is
 * never offered for a press the server turns down on its own terms. A failure
 * is git's reason, shown under the button.
 */
export function CheckoutSyncButtons({
  status,
  hasOrigin,
  name,
  onPull,
  onPush,
  onDone,
}: CheckoutSyncButtonsProps): ReactNode {
  return (
    <>
      <CheckoutPullButton
        status={status}
        name={name}
        onPull={onPull}
        onDone={onDone}
      />
      {pushRefusal(status, hasOrigin) === null ? (
        <ActionButton
          expectedDurationMs={1000}
          text={
            status.upstream === null
              ? "Publish"
              : `Push ${String(status.ahead)}`
          }
          icon={<CloudArrowUpRegularIcon />}
          accent="brand"
          variant="tonal"
          size="sm"
          aria-label={`Push ${name}`}
          errorMessageVariant="flat"
          errorToMessage={errorToMessage}
          onPress={() => runThen(onPush, onDone)}
        />
      ) : null}
    </>
  );
}
