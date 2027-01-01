import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { postJson } from "./api.ts";
import { createBoardDataSource } from "./boardDataSource.tsx";
import { partsKey, reviewflowPrKey } from "./pullRequestKeys.ts";
import { startedReviewsQueryKey } from "./reviewflowApi.ts";

vi.mock("./api.ts", () => ({
  getJson: vi.fn(),
  postJson: vi.fn(),
  requestJson: vi.fn(),
}));

// these reach react-native, which node cannot parse
vi.mock("@reviewflow/ui", () => ({ errorToMessage: String }));

vi.mock("./liveEvents.tsx", () => ({
  readLiveState: () => "off",
  useLiveState: () => "off",
}));

const ref = { ownerRepo: "christophehurpeau/api", number: 12 };

describe("startReview", () => {
  beforeEach(() => {
    vi.mocked(postJson).mockReset();
  });

  it("remembers the review once GitHub took it", async () => {
    vi.mocked(postJson).mockResolvedValue({
      edited: "startReview",
      followUpError: null,
    });
    const client = new QueryClient();

    await createBoardDataSource(client).startReview(ref);

    expect(postJson).toHaveBeenCalledWith("/api/prs/edit", {
      ...ref,
      edit: { kind: "startReview" },
    });
    expect(client.getQueryData(startedReviewsQueryKey)).toEqual([ref]);
  });

  it("leaves the button when GitHub refuses, for another try", async () => {
    vi.mocked(postJson).mockRejectedValue(new Error("refused"));
    const client = new QueryClient();

    await expect(
      createBoardDataSource(client).startReview(ref),
    ).rejects.toThrow("refused");

    expect(client.getQueryData(startedReviewsQueryKey)).toBeUndefined();
  });
});

describe("pullRequests", () => {
  const detailKey = [...partsKey(ref), "detail"];
  const detail = { pullRequest: { headSha: "abc" } };

  it("reads nothing once its dialog is closed, and keeps what was read", () => {
    const client = new QueryClient();
    const { useDataSource } = createBoardDataSource(client).pullRequests!;
    function Detail(): ReactNode {
      const source = useDataSource({ isReading: false });
      const { value, reading } = source.usePart(ref, "detail");
      const reviewflow = source.useReviewflowPr(ref);
      return [
        value?.pullRequest.headSha ?? "unread",
        reading || reviewflow.reading ? "reading" : "idle",
      ].join(" ");
    }
    const renderDetail = (): string =>
      renderToString(
        createElement(QueryClientProvider, { client }, createElement(Detail)),
      );

    expect(renderDetail()).toBe("unread idle");
    client.setQueryData(detailKey, detail);
    expect(renderDetail()).toBe("abc idle");
  });

  it("forgets what is held of a pull request", () => {
    const client = new QueryClient();
    client.setQueryData(detailKey, detail);
    client.setQueryData(reviewflowPrKey(ref), 2);
    client.setQueryData(partsKey({ ...ref, number: 13 }), 3);

    createBoardDataSource(client).pullRequests!.forget(ref);

    expect(client.getQueryData(detailKey)).toBeUndefined();
    expect(client.getQueryData(reviewflowPrKey(ref))).toBeUndefined();
    expect(client.getQueryData(partsKey({ ...ref, number: 13 }))).toBe(3);
  });
});

describe("useStartedReviews", () => {
  const renderStartedReviews = (client: QueryClient): string => {
    const { useStartedReviews } = createBoardDataSource(client);
    function StartedReviews(): ReactNode {
      return JSON.stringify(useStartedReviews());
    }
    return renderToString(
      createElement(
        QueryClientProvider,
        { client },
        createElement(StartedReviews),
      ),
    );
  };

  it("reads the started reviews without react-query reporting an error", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const client = new QueryClient();

    expect(renderStartedReviews(client)).toBe("[]");

    client.setQueryData(startedReviewsQueryKey, [ref]);

    expect(renderStartedReviews(client)).toContain("christophehurpeau/api");
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
