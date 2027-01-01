/* eslint-disable import-x/no-relative-packages -- the app exports nothing, its storybook is read */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { moduleWorkersPlugin } from "@reviewflow/ui/vite-module-workers";
import type { StorybookConfig } from "@storybook/react-native-web-vite";
import type { Plugin } from "vite";
import { mergeConfig } from "vite";
import appConfig from "../../../../app-expo/.storybook-web/main.ts";

const uiSources = fileURLToPath(new URL("../../../../ui/src", import.meta.url));
const storyFixtures = path.join(uiSources, "stories/fixtures.ts");
const exampleFixtures = fileURLToPath(
  new URL("../exampleFixtures.ts", import.meta.url),
);

/** Renders the stories on the page's example pull request instead of their own. */
const exampleFixturesPlugin: Plugin = {
  name: "reviewflow:example-fixtures",
  enforce: "pre",
  async resolveId(id, importer) {
    if (!id.endsWith("/fixtures.ts") || importer === exampleFixtures) {
      return null;
    }
    const resolved = await this.resolve(id, importer, { skipSelf: true });
    return resolved?.id === storyFixtures ? exampleFixtures : resolved;
  },
};

/** The stories' repositories, under the project's name rather than an account's. */
const exampleOwnerPlugin: Plugin = {
  name: "reviewflow:example-owner",
  enforce: "pre",
  transform(code, id) {
    return id.startsWith(uiSources)
      ? {
          code: code.replaceAll("christophehurpeau/", "reviewflow/"),
          map: null,
        }
      : null;
  },
};

/** The stories of the app's screens, rendered as the app does, to be captured. */
const main: StorybookConfig = {
  ...appConfig,
  stories: ["../../../../ui/src/**/*.stories.?(ts|tsx)"],
  addons: [],
  viteFinal: async (config, options) =>
    mergeConfig((await appConfig.viteFinal?.(config, options)) ?? config, {
      plugins: [
        exampleFixturesPlugin,
        exampleOwnerPlugin,
        moduleWorkersPlugin(),
      ],
    }),
};

export default main;
