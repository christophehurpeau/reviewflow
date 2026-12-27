import { describe, expect, it } from "vitest";
import type { PrList } from "./prList.ts";
import {
  parsePrListParams,
  toPrListParams,
  toPrsScreenParams,
} from "./prList.ts";

const filteredList: PrList = {
  bucket: "requested-reviews",
  accountLogin: "reviewflow",
  filters: { repo: "reviewflow/api", search: "retry & backoff" },
};

describe("toPrListParams", () => {
  it("names the bucket alone without filters", () => {
    expect(toPrListParams({ bucket: "closed", filters: {} })).toEqual({
      list: "closed",
    });
  });

  it("keeps the list's repository apart from the pull request's", () => {
    expect(toPrListParams(filteredList)).toEqual({
      list: "requested-reviews",
      "list-account": "reviewflow",
      "list-repo": "reviewflow/api",
      "list-search": "retry & backoff",
    });
  });

  it("is read back by parsePrListParams", () => {
    expect(parsePrListParams(toPrListParams(filteredList))).toEqual(
      filteredList,
    );
  });
});

describe("parsePrListParams", () => {
  it("is null without a known list", () => {
    expect(parsePrListParams({})).toBeNull();
    expect(parsePrListParams({ list: "unknown" })).toBeNull();
  });
});

describe("toPrsScreenParams", () => {
  it("carries the account, the state and the filters", () => {
    expect(toPrsScreenParams(filteredList)).toEqual({
      account: "reviewflow",
      repo: "reviewflow/api",
      search: "retry & backoff",
    });
    expect(toPrsScreenParams({ bucket: "closed", filters: {} })).toEqual({
      state: "closed",
    });
  });
});
