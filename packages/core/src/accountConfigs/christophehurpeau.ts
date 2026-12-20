import defaultConfig from "./defaultConfig.ts";
import type { Config } from "./types.ts";

const config: Config<never> = {
  ...defaultConfig,
  autoReviewers: ["christophehurpeau"],
  experimentalFeatures: {
    conventionalCommitBangBreakingChange: true,
    autoCloseAbandonedPrs: true,
    betterSlackify: true,
  },
  restrictAutoMergeTo: ["christophehurpeau"],
  teams: {},
};

export default config;
