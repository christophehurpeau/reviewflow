import type { Config } from "./types.ts";

const config: Config<never> = {
  prDefaultOptions: {
    autoMerge: false,
    autoMergeWithSkipCi: false,
    deleteAfterMerge: true,
  },
  parsePR: {
    title: [],
  },
  teams: {},
};

export default config;
