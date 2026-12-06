import path from "node:path";
import type { StorybookConfig } from "@storybook/react-native-web-vite";
import { type Plugin, mergeConfig } from "vite";

const reactNativeCssShim = path.join(
  import.meta.dirname,
  "react-native-css.ts",
);
const reactNativeCssDir = `${path.sep}node_modules${path.sep}react-native-css${path.sep}`;

/**
 * Metro gets `className` support from `withAlouetteConfig` (nativewind, then
 * react-native-css), which vite has no equivalent of: react-native-web drops
 * an unknown `className` prop. This points every `react-native` import at the
 * react-native-css wrapped primitives, except from the wrappers themselves.
 * It runs in the dep optimizer too, where alouette is pre-bundled.
 */
const reactNativeCssPlugin: Plugin = {
  name: "reviewflow:react-native-css",
  enforce: "pre",
  resolveId(id, importer) {
    if (id !== "react-native" && id !== "react-native-web") return null;
    if (
      !importer ||
      importer === reactNativeCssShim ||
      importer.includes(reactNativeCssDir)
    ) {
      return null;
    }
    return reactNativeCssShim;
  },
};

/**
 * Web mirror of the on-device config in `.storybook`: what vitest renders the
 * stories with (react-native-web + vite). Keep `stories` in sync with it.
 *
 * `@storybook/react-native` deprecates `addons` in an on-device main file, so
 * the vitest addon lives here rather than in a single shared config.
 */
const main: StorybookConfig = {
  framework: "@storybook/react-native-web-vite",
  stories: [
    "../src/**/*.stories.?(ts|tsx)",
    "../../ui/src/**/*.stories.?(ts|tsx)",
  ],
  addons: ["@storybook/addon-vitest"],
  core: { disableTelemetry: true },
  viteFinal: (config) =>
    mergeConfig(config, {
      plugins: [reactNativeCssPlugin],
      optimizeDeps: { rolldownOptions: { plugins: [reactNativeCssPlugin] } },
    }),
};

export default main;
