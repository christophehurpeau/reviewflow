import "../global.css";
import { AlouetteProvider } from "alouette";
import { Slot } from "expo-router";
import Head from "expo-router/head";
import type { ReactNode } from "react";
import { ColorModeProvider } from "#/services/ColorModeProvider.tsx";
import { DensityProvider } from "#/services/DensityProvider.tsx";
import { themeVariables } from "#/themeVariables.ts";

export default function RootLayout(): ReactNode {
  return (
    <AlouetteProvider themeVariables={themeVariables}>
      {/* of every page without its own, which would keep the last one shown */}
      <Head>
        <title>reviewflow</title>
      </Head>
      <ColorModeProvider>
        <DensityProvider>
          <Slot />
        </DensityProvider>
      </ColorModeProvider>
    </AlouetteProvider>
  );
}
