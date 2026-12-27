import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import Express from "express";
import type { ServiceResource } from "liwi-resources-server";
import { ResourcesServerService } from "liwi-resources-server";
import type { ResourcesWebsocketServer } from "liwi-resources-websocket-server";
import { createWsServer } from "liwi-resources-websocket-server";
import { createComputedQuery } from "./computedQuery.ts";
import type { ConnectionLimits } from "./connectionLimits.ts";
import {
  getConnectionLimits,
  getUpgradeIp,
  limitConnections,
  messageLimits,
} from "./connectionLimits.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

const userWith = (id: number): AuthenticatedWsUser => ({
  id,
  login: `user-${id}`,
  accessToken: "gh-token",
  sessionId: `session-${id}`,
  signedInAt: 0,
});

/** the path cannot carry them: liwi matches the whole url */
const authenticateFromProtocol = (
  request: IncomingMessage,
): Promise<AuthenticatedWsUser | null> => {
  const protocol = request.headers["sec-websocket-protocol"];
  if (protocol === "failing") return Promise.reject(new Error("mongo is down"));
  return Promise.resolve(
    protocol?.startsWith("user-") ? userWith(Number(protocol.slice(5))) : null,
  );
};

/** as many as the pull requests board opens */
const boardSubscriptions = 9;

const things: ServiceResource<any> = {
  queries: {
    queryThings: () =>
      createComputedQuery<{ _id: string }>({
        keyPath: "_id",
        read: () => Promise.resolve([]),
      }),
  },
  operations: { doThing: () => Promise.resolve("done") },
};

type Ack = [type: string, id: number, error: { code: string } | null];

/** the error code of each answer, by message id; `null` is an accepted one */
const sendAll = async (
  socket: WebSocket,
  messages: [type: string, id: number, payload: unknown][],
): Promise<Map<number, string | null>> => {
  const codes = new Map<number, string | null>();
  const answered = new Promise<void>((resolve) => {
    socket.addEventListener("message", (event) => {
      const data = event.data as string;
      if (!data.startsWith("[")) return;
      const [type, id, error] = JSON.parse(data) as Ack;
      if (type !== "ack") return;
      codes.set(id, error?.code ?? null);
      if (codes.size === messages.length) resolve();
    });
  });
  messages.forEach((message) => {
    socket.send(JSON.stringify(message));
  });
  await answered;
  return codes;
};

const subscribeMessages = (
  count: number,
): [type: string, id: number, payload: unknown][] =>
  Array.from({ length: count }, (_, index) => [
    "fetchAndSubscribe",
    index + 1,
    {
      resourceName: "things",
      key: "queryThings",
      params: {},
      subscriptionId: index + 1,
    },
  ]);

const countRefused = (codes: Map<number, string | null>): number =>
  [...codes.values()].filter((code) => code !== null).length;

describe("limitConnections", () => {
  let server: Server;
  let wsServer: ResourcesWebsocketServer;
  let url: string;

  const start = async (limits: ConnectionLimits): Promise<void> => {
    server = createServer();
    wsServer = createWsServer(
      server,
      "/ws",
      new ResourcesServerService({
        serviceResources: new Map([["things", things]]),
      }),
      limitConnections({
        authenticate: authenticateFromProtocol,
        getIp: () => "192.0.2.1",
        limits,
      }),
      messageLimits,
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
  };

  const connect = async (
    protocol = "anonymous",
  ): Promise<WebSocket | "refused"> => {
    const socket = new WebSocket(url, protocol);
    return new Promise((resolve) => {
      socket.addEventListener("open", () => {
        resolve(socket);
      });
      socket.addEventListener("error", () => {
        resolve("refused");
      });
    });
  };

  afterEach(async () => {
    wsServer.close();
    server.close();
    await once(server, "close");
  });

  it("limits the connections of a user, without counting the others'", async () => {
    await start({ maxPerUser: 2, maxAnonymous: 1, maxAnonymousPerIp: 1 });

    await expect(connect("user-1")).resolves.toBeInstanceOf(WebSocket);
    await expect(connect("user-1")).resolves.toBeInstanceOf(WebSocket);
    await expect(connect("user-1")).resolves.toBe("refused");
    await expect(connect("user-2")).resolves.toBeInstanceOf(WebSocket);
    await expect(connect()).resolves.toBeInstanceOf(WebSocket);
  });

  it.each([
    ["in total", { maxPerUser: 2, maxAnonymous: 1, maxAnonymousPerIp: 5 }],
    ["per ip", { maxPerUser: 2, maxAnonymous: 5, maxAnonymousPerIp: 1 }],
  ])(
    "limits the anonymous connections %s, and still accepts a user",
    async (_, limits) => {
      await start(limits);

      await expect(connect()).resolves.toBeInstanceOf(WebSocket);
      await expect(connect()).resolves.toBe("refused");
      await expect(connect("user-1")).resolves.toBeInstanceOf(WebSocket);
    },
  );

  it("counts a connection whose authentication failed as anonymous", async () => {
    await start({ maxPerUser: 2, maxAnonymous: 1, maxAnonymousPerIp: 1 });

    await expect(connect("failing")).resolves.toBeInstanceOf(WebSocket);
    await expect(connect("failing")).resolves.toBe("refused");
  });

  it("releases the slot of a closed connection", async () => {
    await start({ maxPerUser: 1, maxAnonymous: 1, maxAnonymousPerIp: 1 });
    const socket = await connect();
    if (socket === "refused") throw new Error("Unexpected refusal");

    socket.close();

    await expect.poll(() => connect()).toBeInstanceOf(WebSocket);
  });

  it("closes a connection sending a message over the limit", async () => {
    await start({ maxPerUser: 1, maxAnonymous: 1, maxAnonymousPerIp: 1 });
    const socket = await connect();
    if (socket === "refused") throw new Error("Unexpected refusal");
    const closed = new Promise<number>((resolve) => {
      socket.addEventListener("close", ({ code }) => {
        resolve(code);
      });
    });

    socket.send("x".repeat(messageLimits.maxPayload + 1));

    await expect(closed).resolves.toBe(1009);
  });

  const connectUser = async (): Promise<WebSocket> => {
    await start({ maxPerUser: 1, maxAnonymous: 1, maxAnonymousPerIp: 1 });
    const socket = await connect("user-1");
    if (socket === "refused") throw new Error("Unexpected refusal");
    return socket;
  };

  it("lets a client open the subscriptions of several boards at once", async () => {
    const socket = await connectUser();

    const codes = await sendAll(
      socket,
      subscribeMessages(5 * boardSubscriptions),
    );

    expect(countRefused(codes)).toBe(0);
  });

  it("refuses the subscriptions over the limit, and keeps the others", async () => {
    const socket = await connectUser();

    const codes = await sendAll(
      socket,
      subscribeMessages(messageLimits.maxSubscriptions + 1),
    );

    expect(countRefused(codes)).toBe(1);
    expect([...codes.values()]).toContain("TOO_MANY_SUBSCRIPTIONS");
  });

  it("refuses the requests of a client asking in a loop", async () => {
    const socket = await connectUser();
    const { maxMessages } = messageLimits.rateLimit;

    const codes = await sendAll(
      socket,
      Array.from({ length: maxMessages * 2 }, (_, index) => [
        "do",
        index + 1,
        { resourceName: "things", operationKey: "doThing", params: {} },
      ]),
    );

    expect(codes.get(maxMessages)).toBeNull();
    expect(codes.get(maxMessages * 2)).toBe("TOO_MANY_REQUESTS");
  });
});

describe("getConnectionLimits", () => {
  it("limits per ip only when the proxy is known", () => {
    const behindKnownProxy = getConnectionLimits({ TRUST_PROXY: "loopback" });
    expect(behindKnownProxy.maxAnonymousPerIp).toBeLessThan(
      behindKnownProxy.maxAnonymous,
    );

    const withoutProxy = getConnectionLimits({});
    expect(withoutProxy.maxAnonymousPerIp).toBe(withoutProxy.maxAnonymous);
  });
});

describe("getUpgradeIp", () => {
  const request = {
    headers: { "x-forwarded-for": "198.51.100.7, 203.0.113.9" },
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as IncomingMessage;

  it("reads the caller's ip behind the trusted proxy", () => {
    const app = Express();
    app.set("trust proxy", "loopback");

    expect(getUpgradeIp(app, request)).toBe("203.0.113.9");
  });

  it("ignores the header when no proxy is trusted", () => {
    expect(getUpgradeIp(Express(), request)).toBe("127.0.0.1");
  });
});
