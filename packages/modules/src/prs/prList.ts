import type { MyPrsList } from "./Pr.ts";
import { prBucketsInOrder } from "./prBucketDisplay.ts";
import type { PrFilters } from "./prFilters.ts";
import { parsePrFilters, toPrFilterParams } from "./prFilters.ts";

/** The list a pull request was opened from: one bucket, or the closed ones, under the filters then applied. */
export interface PrList {
  bucket: MyPrsList;
  accountLogin?: string;
  filters: PrFilters;
}

/**
 * The list's filters in the pull request's url are prefixed, its own `repo`
 * would collide with the pull request's. One parameter each rather than one
 * query string: expo-router decodes a parameter twice, which would split it on
 * a `&` of a search.
 */
const filterParamPrefix = "list-";

const isMyPrsList = (value: string): value is MyPrsList =>
  value === "closed" || (prBucketsInOrder as readonly string[]).includes(value);

/** The url parameters of the screen showing the list. */
export const toPrsScreenParams = ({
  bucket,
  accountLogin,
  filters,
}: PrList): Record<string, string> => ({
  ...(accountLogin ? { account: accountLogin } : {}),
  ...toPrFilterParams(bucket === "closed" ? "closed" : "open", filters),
});

export const toPrListParams = (list: PrList): Record<string, string> => {
  const { state, ...filterParams } = toPrsScreenParams(list);
  return {
    list: list.bucket,
    ...Object.fromEntries(
      Object.entries(filterParams).map(([name, value]) => [
        `${filterParamPrefix}${name}`,
        value,
      ]),
    ),
  };
};

/** null without a list, or with one no longer understood */
export const parsePrListParams = (
  params: Record<string, string | undefined>,
): PrList | null => {
  const { list } = params;
  if (list === undefined || !isMyPrsList(list)) return null;
  const filterParams: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(params)
      .filter(([name]) => name.startsWith(filterParamPrefix))
      .map(([name, value]) => [name.slice(filterParamPrefix.length), value]),
  );
  return {
    bucket: list,
    accountLogin: filterParams.account || undefined,
    filters: parsePrFilters(filterParams),
  };
};
