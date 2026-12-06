import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { postJson } from "./api.ts";
import { createBoardDataSource } from "./boardDataSource.tsx";
import { startedReviewsQueryKey } from "./reviewflowApi.ts";

vi.mock("./api.ts", () => ({
  getJson: vi.fn(),
  postJson: vi.fn(),
  requestJson: vi.fn(),
}));

// its entry point reaches react-native, which node cannot parse
vi.mock("@reviewflow/ui", () => ({ errorToMessage: String }));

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
