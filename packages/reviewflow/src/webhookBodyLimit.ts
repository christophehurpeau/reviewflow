import { text } from "express";
import type { RequestHandler } from "express";

/** GitHub sends no webhook whose payload is larger */
const maxWebhookBodySize = "25mb";

/**
 * Reads the body before the webhooks middleware, which buffers a request of
 * any size before it checks its signature, and takes a body already read as
 * text. Kept as text: the signature is of the exact payload.
 */
export const createWebhookBodyLimit = (
  limit: string = maxWebhookBodySize,
): RequestHandler => text({ type: () => true, limit, inflate: false });
