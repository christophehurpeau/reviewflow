import { ACCOUNT_OPTIONS_FILE_PATH } from "./accountOptionsFile.ts";
import { ACCOUNT_OPTIONS_DOCS_URL } from "./accountOptionsSchema.ts";

export interface SyncRepositoryReadmeParams {
  accountLogin: string;
  /** the webapp's page of the account's options */
  optionsUrl: string;
}

/**
 * What the bot commits as `README.md` when the sync repository has none, or
 * as `reviewflow.md` beside it.
 */
export const renderSyncRepositoryReadme = ({
  accountLogin,
  optionsUrl,
}: SyncRepositoryReadmeParams): string =>
  [
    `# reviewflow options of ${accountLogin}`,
    "",
    `[\`${ACCOUNT_OPTIONS_FILE_PATH}\`](${ACCOUNT_OPTIONS_FILE_PATH}) holds the options of ${accountLogin} in reviewflow, the GitHub App that drives pull requests from opening to merging.`,
    "",
    `- Saving the options in the [webapp](${optionsUrl}) commits the file; a push of an owner of ${accountLogin} to the default branch applies it.`,
    `- Each option is documented in [account-options.md](${ACCOUNT_OPTIONS_DOCS_URL}), and in the JSON Schema the file names in \`"$schema"\`.`,
    "",
  ].join("\n");
