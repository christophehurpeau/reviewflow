import type { MongoStores, Repository } from "@reviewflow/core";

export const escapeRegExp = (value: string): string =>
  value.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

/**
 * A repository by name, in an account the caller proved the reader may read.
 * GitHub names are case-insensitive.
 */
export const findAccountRepository = (
  mongoStores: Pick<MongoStores, "repositories">,
  account: { id: number; login: string },
  repoName: string,
): Promise<Repository | undefined> =>
  mongoStores.repositories.findOne({
    "account.id": account.id,
    fullName: {
      $regex: `^${escapeRegExp(`${account.login}/${repoName}`)}$`,
      $options: "i",
    },
  });
