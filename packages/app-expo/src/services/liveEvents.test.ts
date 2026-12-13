import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { startLiveEvents } from "./liveEvents.tsx";
import { boardQueryKey } from "./reviewflowApi.ts";

vi.mock("./serverBaseUrl.ts", () => ({
  serverBaseUrl: () => "http://127.0.0.1:7450",
}));

class FakeEventSource {
  static readonly CLOSED = 2;
  static last: FakeEventSource | null = null;
  readyState = 0;
  readonly url: string;
  private readonly listeners = new Map<
    string,
    ((event: { data?: string }) => void)[]
  >();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.last = this;
  }

  addEventListener(
    type: string,
    listener: (event: { data?: string }) => void,
  ): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  emit(type: string, data?: unknown): void {
    const event = data === undefined ? {} : { data: JSON.stringify(data) };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }
}

const partKey = ["pullRequest", "christophehurpeau/web", 12, "part", "checks"];
const reviewflowKey = [
  "pullRequest",
  "christophehurpeau/web",
  12,
  "reviewflow",
];
const diffKey = [
  "pullRequest",
  "christophehurpeau/web",
  12,
  "diff",
  "a",
  "b",
  "show",
];

const seeded = (): QueryClient => {
  const client = new QueryClient();
  for (const queryKey of [boardQueryKey, partKey, reviewflowKey, diffKey]) {
    client.setQueryData(queryKey, { seeded: true });
  }
  return client;
};

const invalidated = (client: QueryClient, queryKey: readonly unknown[]) =>
  client.getQueryState(queryKey)?.isInvalidated;

describe("startLiveEvents", () => {
  beforeEach(() => {
    vi.stubGlobal("EventSource", FakeEventSource);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads nothing again on the first connection", () => {
    const client = seeded();
    const stop = startLiveEvents(client);
    FakeEventSource.last!.emit("open");

    expect(invalidated(client, boardQueryKey)).toBe(false);
    expect(invalidated(client, partKey)).toBe(false);
    stop();
  });

  it("reads the board and the parts again after a reconnection, never a diff", () => {
    const client = seeded();
    const stop = startLiveEvents(client);
    const source = FakeEventSource.last!;
    source.emit("open");
    source.emit("error");
    source.emit("open");

    expect(invalidated(client, boardQueryKey)).toBe(true);
    expect(invalidated(client, partKey)).toBe(true);
    expect(invalidated(client, diffKey)).toBe(false);
    stop();
  });

  it("reads reviewflow's copy again when the detail changed, for the status it heads the screen with", () => {
    const client = seeded();
    const stop = startLiveEvents(client);
    const source = FakeEventSource.last!;
    source.emit("open");
    source.emit("pullRequestChanged", {
      ownerRepo: "christophehurpeau/web",
      number: 12,
      parts: ["detail"],
    });

    expect(invalidated(client, reviewflowKey)).toBe(true);
    stop();
  });

  it("keeps reviewflow's copy when only the timeline changed", () => {
    const client = seeded();
    const stop = startLiveEvents(client);
    const source = FakeEventSource.last!;
    source.emit("open");
    source.emit("pullRequestChanged", {
      ownerRepo: "christophehurpeau/web",
      number: 12,
      parts: ["timeline"],
    });

    expect(invalidated(client, reviewflowKey)).toBe(false);
    stop();
  });
  describe("a merge reviewflow reports after the screen read it", () => {
    const ref = ["pullRequest", "christophehurpeau/web", 12, "part"];
    const detailKey = [...ref, "detail"];
    const timelineKey = [...ref, "timeline"];
    const mergedAt = "2026-10-18T09:10:00Z";
    const streamed = {
      state: "merged",
      closedAt: mergedAt,
      mergeable: "unknown",
      automergeLabel: null,
    };
    const change = {
      ownerRepo: "christophehurpeau/web",
      number: 12,
      parts: ["detail", "timeline"],
      reviewflow: {
        pr: streamed,
        fields: ["state", "mergeable", "closedAt"],
      },
    };

    const withReads = (state: "merged" | "open"): QueryClient => {
      const client = seeded();
      client.setQueryData(detailKey, {
        pullRequest: { state, mergeable: "unknown", updatedAt: mergedAt },
      });
      client.setQueryData(timelineKey, {
        timeline:
          state === "merged"
            ? [
                {
                  kind: "event",
                  action: "merged",
                  createdAt: mergedAt,
                },
              ]
            : [],
      });
      client.setQueryData(reviewflowKey, {
        pr: {
          state: "open",
          closedAt: null,
          mergeable: "mergeable",
          automergeLabel: "automerge",
        },
      });
      return client;
    };

    it("keeps the reads that already show it, and gives reviewflow's copy the streamed one", () => {
      const client = withReads("merged");
      const stop = startLiveEvents(client);
      const source = FakeEventSource.last!;
      source.emit("open");
      source.emit("pullRequestChanged", change);

      expect(invalidated(client, detailKey)).toBe(false);
      expect(invalidated(client, timelineKey)).toBe(false);
      expect(invalidated(client, reviewflowKey)).toBe(false);
      expect(client.getQueryData(reviewflowKey)).toMatchObject({
        pr: { ...streamed, automergeLabel: "automerge" },
      });
      stop();
    });

    it("reads again the parts read before it", () => {
      const client = withReads("open");
      const stop = startLiveEvents(client);
      const source = FakeEventSource.last!;
      source.emit("open");
      source.emit("pullRequestChanged", change);

      expect(invalidated(client, detailKey)).toBe(true);
      expect(invalidated(client, timelineKey)).toBe(true);
      expect(invalidated(client, reviewflowKey)).toBe(true);
      stop();
    });
  });
});
