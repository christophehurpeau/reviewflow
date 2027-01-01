import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "node:process";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { ServeAppOptions } from "./server.ts";
import { serveApp } from "./server.ts";
import { startAppServer } from "./startAppServer.ts";

let home: string;
let distDirectory: string;

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "reviewflow-app-start-"));
  distDirectory = join(home, "dist");
  env.REVIEWFLOW_APP_HOME = home;
});

afterAll(() => {
  delete env.REVIEWFLOW_APP_HOME;
  rmSync(home, { recursive: true, force: true });
});

const headers = { "x-reviewflow-app": "1" };

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

const deferred = (): Deferred => {
  let resolve = (): void => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

interface FakeServer {
  options: ServeAppOptions;
  unsubscribe: () => void;
  closeReviewflow: () => void;
}

/** storing a token stands for a write: `storing` holds it until resolved */
const fakeServer = (storing: () => Promise<void>): FakeServer => {
  const unsubscribe = vi.fn();
  const closeReviewflow = vi.fn();
  const options = {
    port: 0,
    distDirectory,
    configPath: join(home, "config.json"),
    transport: {},
    operations: {},
    reviewflow: {
      setToken: async () => {
        await storing();
        return { stored: true };
      },
      subscribe: () => unsubscribe,
      close: closeReviewflow,
    },
  } as unknown as ServeAppOptions;
  return { options, unsubscribe, closeReviewflow };
};

const storeToken = (url: string): Promise<Response> =>
  fetch(`${url}/api/reviewflow/token`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ url: "https://reviewflow.example", token: "t" }),
  });

describe("startAppServer", () => {
  test("serves the directory it is given, until closed", async () => {
    const { url, close } = await startAppServer({
      port: 0,
      distDirectory: home,
    });
    writeFileSync(join(home, "index.html"), "<p>app</p>");

    const response = await fetch(url);
    expect(await response.text()).toBe("<p>app</p>");

    await close();
    await close();
    await expect(fetch(url)).rejects.toThrow("fetch failed");
  });

  test("rejects with the listen error's code", async () => {
    const first = await startAppServer({ port: 0 });
    const port = Number(new URL(first.url).port);

    await expect(startAppServer({ port })).rejects.toMatchObject({
      code: "EADDRINUSE",
    });
    await first.close();
  });
});

describe("serveApp close", () => {
  test("ends the event streams and frees the port while a write finishes", async () => {
    const write = deferred();
    const started = deferred();
    const { options, unsubscribe, closeReviewflow } = fakeServer(() => {
      started.resolve();
      return write.promise;
    });
    const server = await serveApp(options);
    const events = await fetch(`${server.url}/api/events`, { headers });
    const written = storeToken(server.url);
    await started.promise;

    let closed = false;
    const closing = server.close().then(() => {
      closed = true;
    });

    expect(await events.text()).toBe(": open\n\n");
    expect(unsubscribe).toHaveBeenCalled();
    const next = await serveApp({
      ...options,
      port: Number(new URL(server.url).port),
    });
    await next.close();
    expect(closed).toBe(false);

    write.resolve();
    const answer = await written;
    expect(await answer.json()).toEqual({ stored: true });
    await closing;
    expect(closeReviewflow).toHaveBeenCalled();
  });

  test("gives up on a write past the timeout", async () => {
    const started = deferred();
    const { options } = fakeServer(() => {
      started.resolve();
      return new Promise(() => {});
    });
    const stopWrites = vi.fn(async () => {});
    const server = await serveApp({
      ...options,
      writeTimeoutMs: 10,
      stopWrites,
    });
    const written = storeToken(server.url);
    const refused = expect(written).rejects.toThrow("fetch failed");
    await started.promise;

    await server.close();
    await refused;
    expect(stopWrites).toHaveBeenCalled();
  });
});
