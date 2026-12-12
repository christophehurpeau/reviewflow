import ElaxEnergie from "./Elax-Energie.ts";
import christophehurpeau from "./christophehurpeau.ts";
import liwijs from "./liwijs.ts";
import ornikar from "./ornikar.ts";
import reviewflow from "./reviewflow.ts";
import type { Config } from "./types.ts";

const githubAccountIds = {
  liwijs: 15_292_532,
  ornikar: 14_105_587,
  christophehurpeau: 302_891,
  reviewflow: 64_312_233,
  "Elax-Energie": 82_395_650,
} as const;

/**
 * Keyed by GitHub account id, never by login: a renamed account's login can be
 * registered by another account.
 */
export const accountConfigs: Record<number, Config> = {
  [githubAccountIds.liwijs]: liwijs,
  [githubAccountIds.ornikar]: ornikar,
  [githubAccountIds.christophehurpeau]: christophehurpeau,
  [githubAccountIds.reviewflow]: reviewflow,
  [githubAccountIds["Elax-Energie"]]: ElaxEnergie,
};

export { default as defaultConfig } from "./defaultConfig.ts";
