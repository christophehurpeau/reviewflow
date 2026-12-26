import type { PrStatsPipeline } from "../prs/prStatsPipeline.ts";
import type { TestMongoStores } from "./testMongoStores.ts";

export interface PlanSummary {
  stages: string[];
  docsExamined: number;
}

/** the winning plan only: mongo also reports the plans it rejected */
const collectStages = (value: unknown, stages: string[] = []): string[] => {
  if (Array.isArray(value)) {
    value.forEach((item) => collectStages(item, stages));
  } else if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      if (key === "rejectedPlans") continue;
      if (key === "stage" && typeof child === "string") stages.push(child);
      else collectStages(child, stages);
    }
  }
  return stages;
};

/** at the root, or under `$cursor` when the `$group` is not pushed down */
const findDocsExamined = (explained: any): number =>
  explained.executionStats?.totalDocsExamined ??
  explained.stages?.[0]?.$cursor?.executionStats?.totalDocsExamined;

/** how mongo answers a stats pipeline */
export const explainPrStatsPipeline = async (
  stores: TestMongoStores,
  { stages, hint }: PrStatsPipeline,
): Promise<PlanSummary> => {
  const explained = await stores.db
    .collection("prs")
    .aggregate(stages, hint ? { hint } : {})
    .explain("executionStats");
  return {
    stages: collectStages(explained),
    docsExamined: findDocsExamined(explained),
  };
};
