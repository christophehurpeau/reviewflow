import {
  AppHeader,
  AppHeaderActions,
  AppLayout,
  ColorModePicker,
} from "alouette";
import Head from "expo-router/head";
import type { ReactNode } from "react";
import { useState } from "react";
import { Platform } from "react-native";
// oxlint-disable-next-line import/extensions -- resolves clipboard.web.ts on web
import { copyToClipboard } from "#/clipboard";
import { ReviewflowBrand } from "#/components/app-chrome.tsx";
import { DesktopScreen } from "#/sections/desktop/DesktopScreen.tsx";
import {
  desktopPageUrl,
  visitorSystemOf,
} from "#/sections/desktop/downloads.ts";
import { useColorModePreference } from "#/services/ColorModeProvider.tsx";

/**
 * Public, and out of `(app)`: that group shows nothing before its websocket has
 * said who is signed in.
 */
export default function DesktopPage(): ReactNode {
  const { preference, setPreference } = useColorModePreference();
  // oxlint-disable-next-line react/hook-use-state -- read once, never updated
  const [system] = useState(() =>
    Platform.OS === "web"
      ? // oxlint-disable-next-line node-js/no-unsupported-features/node-builtins -- the browser navigator
        visitorSystemOf(globalThis.navigator)
      : "mobile",
  );

  return (
    <>
      <Head>
        <title>reviewflow for macOS, Windows and Linux</title>
        <meta
          name="description"
          content="Desktop app to review a whole GitHub pull request: diff, conversation, commits, checks and merge."
        />
      </Head>
      <AppLayout
        header={
          <AppHeader
            brand={<ReviewflowBrand />}
            actions={
              <AppHeaderActions>
                <ColorModePicker
                  value={preference}
                  onValueChange={setPreference}
                />
              </AppHeaderActions>
            }
          />
        }
      >
        <DesktopScreen
          system={system}
          onCopyLink={async () => {
            await copyToClipboard(desktopPageUrl);
          }}
        />
      </AppLayout>
    </>
  );
}
