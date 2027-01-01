import {
  ActionButton,
  ExternalLinkButton,
  InternalLinkButton,
  LinkText,
  Paragraph,
  View,
} from "alouette";
import { CopyRegularIcon } from "alouette-icons/phosphor-icons/Copy";
import { DownloadSimpleRegularIcon } from "alouette-icons/phosphor-icons/DownloadSimple";
import type { ReactNode } from "react";
import { errorToMessage } from "#/errorToMessage.ts";
import type { DesktopSystem, VisitorSystem } from "./downloads.ts";
import { desktopSystems } from "./downloads.ts";

/** the section holding every file */
export const downloadsId = "downloads";

interface SystemDownloadButtonsProps {
  system: DesktopSystem;
  /** `hero`: what the page is there for */
  emphasis?: "hero" | "section";
}

export function SystemDownloadButtons({
  system,
  emphasis = "section",
}: SystemDownloadButtonsProps): ReactNode {
  return (
    <View className="flex-row flex-wrap gap-sm">
      {system.downloads.map(({ fileName, text, url }) => (
        <ExternalLinkButton
          key={fileName}
          href={url}
          // a file: the page stays where it is
          openLinkBehavior={{ native: "linking", web: "targetSelf" }}
          icon={<DownloadSimpleRegularIcon />}
          text={text}
          {...(emphasis === "hero" ? { size: "lg", variant: "filled" } : {})}
        />
      ))}
    </View>
  );
}

interface VisitorDownloadProps {
  system: VisitorSystem;
  /** copies the address of the page, to open it on a computer */
  onCopyLink: () => Promise<void>;
}

/** The files of the visitor's system, or the way to them. */
export function VisitorDownload({
  system,
  onCopyLink,
}: VisitorDownloadProps): ReactNode {
  if (system === "mobile") {
    return (
      <View className="items-start gap-sm">
        <Paragraph>
          The app is for macOS, Windows and Linux: open this page on your
          computer.
        </Paragraph>
        <ActionButton
          size="lg"
          variant="filled"
          expectedDurationMs={100}
          icon={<CopyRegularIcon />}
          text="Copy the link"
          errorToMessage={errorToMessage}
          onPress={onCopyLink}
        />
      </View>
    );
  }
  if (system === "unknown") {
    return (
      <View className="flex-row">
        <InternalLinkButton
          size="lg"
          variant="filled"
          href={`#${downloadsId}`}
          text="Choose your download"
        />
      </View>
    );
  }
  const { requirement, firstOpening } = desktopSystems[system];
  return (
    <View className="gap-sm">
      <SystemDownloadButtons system={desktopSystems[system]} emphasis="hero" />
      <Paragraph className="text-sm text-muted">
        {requirement} {firstOpening}
      </Paragraph>
      <View className="flex-row">
        <LinkText size="sm" href={`#${downloadsId}`} text="All downloads" />
      </View>
    </View>
  );
}
