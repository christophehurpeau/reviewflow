import { describe, expect, it, vi } from "vitest";
import { Webhooks, createNodeMiddleware } from "@octokit/webhooks";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { callApp } from "./tests/callRouter.ts";
import { createWebhookBodyLimit } from "./webhookBodyLimit.ts";

const path = "/api/github/webhooks";
const payload = { zen: "Déjà vu, 日本 ✨", hook_id: 1 };

const createApp = (limit?: string) => {
  const webhooks = new Webhooks({ secret: "secret" });
  const onPing = vi.fn();
  webhooks.on("ping", (event) => {
    onPing(event.payload);
  });
  const app = express();
  app.use(path, createWebhookBodyLimit(limit));
  app.use(createNodeMiddleware(webhooks, { path }));
  app.use(
    (
      error: { status: number },
      req: Request,
      res: Response,
      // express tells an error handler by its four parameters
      next: NextFunction,
    ) => {
      res.status(error.status).json({});
    },
  );
  const send = async (signature?: string) =>
    callApp(app, {
      method: "POST",
      url: path,
      headers: {
        "x-github-event": "ping",
        "x-github-delivery": "1",
        "x-hub-signature-256":
          signature ?? (await webhooks.sign(JSON.stringify(payload))),
      },
      body: payload,
    }).catch((error: unknown) => error);
  return { onPing, send };
};

describe("createWebhookBodyLimit", () => {
  it("hands the signed payload over as it was sent", async () => {
    const { onPing, send } = createApp();

    await send();

    expect(onPing).toHaveBeenCalledWith(payload);
  });

  it("leaves the signature checked", async () => {
    const { onPing, send } = createApp();

    await send(`sha256=${"0".repeat(64)}`);

    expect(onPing).not.toHaveBeenCalled();
  });

  it("refuses a larger body", async () => {
    const { onPing, send } = createApp("10b");

    expect(await send()).toEqual({ status: 413, body: {} });
    expect(onPing).not.toHaveBeenCalled();
  });
});
