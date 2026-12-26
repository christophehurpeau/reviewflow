import { describe, expect, it } from "vitest";
import Express from "express";
import { webappSecurityHeaders } from "./securityHeaders.ts";
import { callApp } from "./tests/callRouter.ts";

describe("webappSecurityHeaders", () => {
  it("lets no inline nor foreign script run, and no site frame the page", async () => {
    const app = Express();
    app.use(webappSecurityHeaders);
    app.get("/", (_req, res) => {
      res.send("page");
    });

    const { headers } = await callApp(app, { method: "GET", url: "/" });

    const directives = String(headers["content-security-policy"]).split("; ");
    expect(directives).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(directives).toContain("frame-ancestors 'none'");
  });
});
