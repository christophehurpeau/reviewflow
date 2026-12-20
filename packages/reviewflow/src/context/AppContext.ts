import type { MongoStores } from "@reviewflow/core";
import type { RepositoryImports } from "../repository-import/createRepositoryImportWorker.ts";
import type { createSlackHomeWorker } from "../slack/home";

export interface AppContext {
  mongoStores: MongoStores;
  slackHome: ReturnType<typeof createSlackHomeWorker>;
  repositoryImports: RepositoryImports;
}
