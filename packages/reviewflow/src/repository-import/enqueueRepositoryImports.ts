import type { MongoStores, RepositoryImport } from "@reviewflow/core";

export interface RepositoryToImport {
  id: number;
  full_name: string;
}

export interface RepositoryImportRequest {
  installationId: number;
  account: RepositoryImport["account"];
  sender: RepositoryImport["sender"];
  repositories: RepositoryToImport[];
}

/**
 * A repository given again before its import ended starts over: the open pull
 * requests listed then may have changed.
 */
export const enqueueRepositoryImports = async (
  mongoStores: MongoStores,
  { installationId, account, sender, repositories }: RepositoryImportRequest,
): Promise<void> => {
  const nextAttemptAt = new Date();
  await Promise.all(
    repositories.map((repository) =>
      mongoStores.repositoryImports.upsertOne({
        _id: repository.id,
        installationId,
        account,
        fullName: repository.full_name,
        sender,
        pendingPrNumbers: null,
        attempts: 0,
        nextAttemptAt,
      }),
    ),
  );
};
