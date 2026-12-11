import defaultConfig from "./defaultConfig.ts";
import { accountConfigs } from "./index.ts";

/**
 * The label that asks the bot to merge a pull request of `accountLogin`: added,
 * the bot merges it or sets GitHub's auto-merge with the commit message it
 * writes. Null when the account's config turns automerge off or has no such
 * label. The bot renames the repository's label to the config's name.
 */
export const automergeLabel = (accountLogin: string): string | null => {
  const config = accountConfigs[accountLogin] ?? defaultConfig;
  if (config.disableAutoMerge === true) return null;
  return config.labels.list["merge/automerge"]?.name ?? null;
};
