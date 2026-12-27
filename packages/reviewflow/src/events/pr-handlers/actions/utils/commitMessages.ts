import commitlintConventionalConfig from "@commitlint/config-conventional";
import * as commitlintLintModule from "@commitlint/lint";
import * as commitlintParseModule from "@commitlint/parse";
import untypedCreateConventionalCommitsConfig from "conventional-changelog-conventionalcommits";
import type { AsyncReturnType } from "type-fest";

// the typings resolved are those of v10, hoisted by @pob/root, while this
// package runs the untyped v9, which is async and returns the parser options
const createConventionalCommitsConfig =
  untypedCreateConventionalCommitsConfig as unknown as (
    config: object,
  ) => Promise<{ parser: Parameters<typeof commitlintParse>[2] }>;

const conventionalCommitsConfig = await createConventionalCommitsConfig({});

const commitlintConventionalConfigTweakedRules: Parameters<
  typeof commitlintLint
>[1] = {
  ...commitlintConventionalConfig.rules,
  "header-max-length": [0],
};

export type ParsedCommit = AsyncReturnType<typeof commitlintParse>;

export const commitlintParse = ((commitlintParseModule.default as any)
  .default ||
  commitlintParseModule.default) as typeof commitlintParseModule.default;

export const commitlintLint = ((commitlintLintModule.default as any).default ||
  commitlintLintModule.default) as typeof commitlintLintModule.default;

const COMMIT_MESSAGE_MAX_LENGTH = 10_000;

/** its pattern backtracks on a long run of spaces, and nothing reads it */
const parserWithoutRevert = {
  ...conventionalCommitsConfig.parser,
  revertPattern: null,
} as unknown as typeof conventionalCommitsConfig.parser;

/** GitHub does not limit the length of a message: what exceeds is not read */
export const parseCommitMessage = (
  message: string,
): ReturnType<typeof commitlintParse> => {
  return commitlintParse(
    message.slice(0, COMMIT_MESSAGE_MAX_LENGTH),
    undefined,
    parserWithoutRevert,
  );
};

export const lintCommitMessage = (
  message: string,
): ReturnType<typeof commitlintLint> => {
  return commitlintLint(message, commitlintConventionalConfigTweakedRules, {
    parserOpts: conventionalCommitsConfig.parser,
  });
};
