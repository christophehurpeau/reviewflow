import "../global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AlouetteProvider, View } from "alouette";
import type { ErrorBoundaryProps } from "expo-router";
import { ErrorBoundary as RouterErrorBoundary, Slot } from "expo-router";
import type { ReactNode } from "react";
import { AppHeader } from "#/services/AppHeader.tsx";
import { ColorModeProvider } from "#/services/ColorModeProvider.tsx";
import { DensityProvider } from "#/services/DensityProvider.tsx";
import { DiffPreferencesProvider } from "#/services/DiffPreferencesProvider.tsx";
import { OpenPullRequestProvider } from "#/services/OpenPullRequestProvider.tsx";
import { WindowDragStrip } from "#/services/WindowHeader.tsx";
import { LiveEvents } from "#/services/liveEvents.tsx";
import { themeVariables } from "#/themeVariables.ts";
import { violetThemeVariables } from "#/violetThemeVariables.ts";

// the merged pull request's violet is not an alouette accent: its themes join the map
const appThemeVariables = { ...themeVariables, ...violetThemeVariables };

// a failure is shown by the screen as it happens, not retried behind its back
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

/** A screen which crashed replaces the layout, header included: the window still moves. */
export function ErrorBoundary(props: ErrorBoundaryProps): ReactNode {
  return (
    <>
      <RouterErrorBoundary {...props} />
      <WindowDragStrip />
    </>
  );
}

export default function RootLayout(): ReactNode {
  return (
    <AlouetteProvider themeVariables={appThemeVariables}>
      <ColorModeProvider>
        <DensityProvider>
          <DiffPreferencesProvider>
            <QueryClientProvider client={queryClient}>
              <LiveEvents />
              <OpenPullRequestProvider>
                <View className="min-h-0 flex-1 bg-screen">
                  <AppHeader />
                  <View className="min-h-0 flex-1">
                    <Slot />
                  </View>
                </View>
              </OpenPullRequestProvider>
            </QueryClientProvider>
          </DiffPreferencesProvider>
        </DensityProvider>
      </ColorModeProvider>
    </AlouetteProvider>
  );
}
