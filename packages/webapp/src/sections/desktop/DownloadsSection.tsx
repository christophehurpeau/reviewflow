import { CopyableCodeBlock } from "@reviewflow/ui";
import {
  Code,
  ExternalLinkText,
  Paragraph,
  Separator,
  Text,
  View,
} from "alouette";
import type { ReactNode } from "react";
import { Fragment } from "react";
import { SystemDownloadButtons, downloadsId } from "./DownloadButtons.tsx";
import { checksumsUrl, desktopSystems, npxCommand } from "./downloads.ts";

interface DownloadRowProps {
  title: string;
  /** the files, or the command */
  download: ReactNode;
  children: ReactNode;
}

function DownloadRow({
  title,
  download,
  children,
}: DownloadRowProps): ReactNode {
  return (
    <View className="gap-m py-l lg:flex-row lg:gap-xl">
      <Text
        role="heading"
        aria-level={3}
        className="font-heading-bold text-xl lg:w-[180px]"
      >
        {title}
      </Text>
      <View className="gap-sm lg:w-[440px]">{download}</View>
      <View className="min-w-0 gap-xs lg:flex-1">{children}</View>
    </View>
  );
}

const sourceUrl = "https://github.com/christophehurpeau/reviewflow";

/** Every file, and the way without one. */
export function DownloadsSection(): ReactNode {
  return (
    <View id={downloadsId} className="gap-m">
      <Text
        role="heading"
        aria-level={2}
        className="font-heading-extrabold text-2xl leading-tight md:text-3xl"
      >
        Download
      </Text>
      <Paragraph className="max-w-[640px]">
        {"The app needs git and the "}
        <ExternalLinkText
          size="sm"
          href="https://cli.github.com"
          text="GitHub CLI"
        />
        {", logged in with "}
        <Code>gh auth login</Code>.
      </Paragraph>
      <View>
        {[desktopSystems.mac, desktopSystems.windows, desktopSystems.linux].map(
          (system) => (
            <Fragment key={system.id}>
              <DownloadRow
                title={system.name}
                download={
                  <>
                    <SystemDownloadButtons system={system} />
                    <Paragraph className="text-sm text-muted">
                      {system.requirement}
                    </Paragraph>
                  </>
                }
              >
                <Paragraph className="text-sm">{system.firstOpening}</Paragraph>
                <Paragraph className="text-sm">{system.updates}</Paragraph>
              </DownloadRow>
              <Separator />
            </Fragment>
          ),
        )}
        <DownloadRow
          title="Without installing"
          download={<CopyableCodeBlock text={npxCommand} />}
        >
          <Paragraph className="text-sm">
            On macOS and Linux, with the latest node 24 or 26. The same app, in
            your browser.
          </Paragraph>
        </DownloadRow>
      </View>
      <View className="flex-row flex-wrap gap-m">
        <ExternalLinkText size="sm" href={checksumsUrl} text="Checksums" />
        <ExternalLinkText size="sm" href={sourceUrl} text="Source on GitHub" />
      </View>
    </View>
  );
}
