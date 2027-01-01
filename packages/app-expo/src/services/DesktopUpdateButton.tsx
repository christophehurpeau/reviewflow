import { errorToMessage } from "@reviewflow/ui";
import {
  Button,
  QuestionAlertDialog,
  TooltipIconButton,
  View,
  WarningAlertDialog,
} from "alouette";
import { ArrowsClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowsClockwise";
import { DownloadSimpleRegularIcon } from "alouette-icons/phosphor-icons/DownloadSimple";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { DesktopUpdate } from "./desktopBridge.ts";
import { desktopBridge } from "./desktopBridge.ts";

interface DesktopUpdateActionProps {
  update: DesktopUpdate;
  /** restarts on `ready`, opens the download on `download` */
  onApply: () => Promise<void>;
}

/**
 * The header's button for an update of the desktop app: an icon on a phone
 * width, its label from `sm`. A restart is confirmed first.
 */
export function DesktopUpdateAction({
  update,
  onApply,
}: DesktopUpdateActionProps): ReactNode {
  const [confirming, setConfirming] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const ready = update.kind === "ready";
  const label = ready ? "Restart to update" : `Download ${update.version}`;
  const icon = ready ? (
    <ArrowsClockwiseRegularIcon />
  ) : (
    <DownloadSimpleRegularIcon />
  );

  const press = (): void => {
    if (ready) {
      setConfirming(true);
      return;
    }
    onApply().catch((error: unknown) => {
      setDownloadError(errorToMessage(error));
    });
  };

  return (
    <>
      <View className="sm:hidden">
        <TooltipIconButton
          size="sm"
          icon={icon}
          aria-label={label}
          onPress={press}
        />
      </View>
      <View className="hidden sm:flex">
        <Button size="sm" icon={icon} text={label} onPress={press} />
      </View>
      <QuestionAlertDialog
        expectedDurationMs={1000}
        accent="brand"
        visible={confirming}
        title="Restart to update?"
        confirmText="Restart"
        errorToMessage={errorToMessage}
        onCancel={() => {
          setConfirming(false);
        }}
        onConfirm={async () => {
          await onApply();
          setConfirming(false);
        }}
      >
        reviewflow restarts on version {update.version}. File edits you have not
        saved are lost. Comments and reviews being written are kept.
      </QuestionAlertDialog>
      <WarningAlertDialog
        variant="alert"
        visible={downloadError !== null}
        title="The download did not open"
        onClose={() => {
          setDownloadError(null);
        }}
      >
        {downloadError}
      </WarningAlertDialog>
    </>
  );
}

/** Nothing outside the desktop app, nor while it has no update. */
export function DesktopUpdateButton(): ReactNode {
  const [update, setUpdate] = useState<DesktopUpdate | null>(null);

  useEffect(() => {
    const bridge = desktopBridge();
    if (bridge === null) return undefined;
    let mounted = true;
    const read = (): void => {
      bridge.getUpdate().then(
        (next) => {
          if (mounted) setUpdate(next);
        },
        (error: unknown) => {
          console.error("reading the update failed", error);
        },
      );
    };
    const unsubscribe = bridge.onUpdate(read);
    read();
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  if (update === null) return null;
  return (
    <DesktopUpdateAction
      update={update}
      onApply={async () => desktopBridge()?.applyUpdate()}
    />
  );
}
