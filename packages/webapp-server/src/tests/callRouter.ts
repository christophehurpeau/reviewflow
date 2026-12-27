import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import type { Express } from "express";

interface CallOptions {
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  /** raw request body, sent as is */
  body?: string;
}

interface CallResult {
  status: number;
  location: string | undefined;
  headers: Record<string, unknown>;
  /** raw response body, empty when the route sent none */
  body: string;
}

/**
 * Drives an express app without opening a socket: the sandbox tests run in
 * cannot listen, and the oauth routes are worth testing through the real
 * middleware chain rather than by calling their handler directly.
 */
export const callApp = async (
  app: Express,
  { method, url, headers = {}, body }: CallOptions,
): Promise<CallResult> => {
  const request = new IncomingMessage(new Socket());
  request.method = method;
  request.url = url;
  request.headers = headers;
  if (body !== undefined) request.push(body);
  request.push(null);

  const response = new ServerResponse(request);

  const chunks: string[] = [];
  const collect = (chunk: unknown): void => {
    if (typeof chunk === "string") chunks.push(chunk);
    else if (Buffer.isBuffer(chunk)) chunks.push(chunk.toString("utf8"));
  };

  response.write = ((chunk: unknown): boolean => {
    collect(chunk);
    return true;
  }) as ServerResponse["write"];

  const finished = new Promise<void>((resolve) => {
    response.end = ((chunk?: unknown): ServerResponse => {
      collect(chunk);
      resolve();
      return response;
    }) as ServerResponse["end"];
  });

  app(request, response);
  await finished;
  // as node does once a response is ended and flushed
  response.emit("close");

  const location = response.getHeader("location");

  return {
    status: response.statusCode,
    location: typeof location === "string" ? location : undefined,
    headers: response.getHeaders(),
    body: chunks.join(""),
  };
};
