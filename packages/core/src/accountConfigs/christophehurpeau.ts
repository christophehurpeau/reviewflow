import defaultConfig from "./defaultConfig.ts";
import type { Config } from "./types.ts";

const config: Config<never> = {
  ...defaultConfig,
  teams: {},
};

export default config;
