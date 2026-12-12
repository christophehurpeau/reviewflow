import { mkdtempSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { AppServerOptions } from "./server.ts";
import { handleRequest } from "./server.ts";

interface Recorded {
  status?: number;
  headers: Record<string, string>;
}

const fakeResponse = (): { response: ServerResponse; recorded: Recorded } => {
  const recorded: Recorded = { headers: {} };
  const response = {
    headersSent: false,
    writableFinished: false,
    setHeader(name: string, value: string) {
      recorded.headers[name.toLowerCase()] = value;
    },
    writeHead(status: number, headers: Record<string, string> = {}) {
      recorded.status = status;
      for (const [name, value] of Object.entries(headers)) {
        recorded.headers[name.toLowerCase()] = value;
      }
      this.headersSent = true;
    },
    end() {
      this.writableFinished = true;
    },
    on() {},
  };
  return { response: response as unknown as ServerResponse, recorded };
};

const options = {
  distDirectory: mkdtempSync(join(tmpdir(), "reviewflow-app-dist-")),
} as unknown as AppServerOptions;

const send = async (
  url: string,
  headers: Record<string, string> = {},
): Promise<Recorded> => {
  const { response, recorded } = fakeResponse();
  await handleRequest(
    options,
    {
      method: "GET",
      url,
      headers: { host: "127.0.0.1:7450", ...headers },
    } as unknown as IncomingMessage,
    response,
  );
  return recorded;
};

describe("handleRequest", () => {
  test("forbids framing of a page", async () => {
    const recorded = await send("/pull-request?repo=a/b&number=1", {
      "sec-fetch-site": "cross-site",
      "sec-fetch-dest": "iframe",
    });
    expect(recorded.status).toBe(200);
    expect(recorded.headers["x-frame-options"]).toBe("DENY");
    expect(recorded.headers["content-security-policy"]).toBe(
      "frame-ancestors 'none'",
    );
  });

  test("forbids framing of a refused request", async () => {
    const recorded = await send("/", { host: "evil.example:7450" });
    expect(recorded.status).toBe(403);
    expect(recorded.headers["x-frame-options"]).toBe("DENY");
  });
});
