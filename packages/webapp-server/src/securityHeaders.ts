import type { RequestHandler } from "express";

/**
 * The webapp renders what strangers write in a pull request, and its server
 * reads, merges and commits with the user's GitHub token: a script injected in
 * a page could ask it to. Only the webapp's own files run.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  // shiki, which highlights the diffs, is compiled to wasm
  "script-src 'self' 'wasm-unsafe-eval'",
  // react-native-web and the editor write their rules in <style> elements
  "style-src 'self' 'unsafe-inline'",
  // GitHub serves the images of a comment itself (camo, for the others' hosts);
  // an attachment redirects to its bucket
  "img-src 'self' data: blob: https://github.com https://*.githubusercontent.com https://github-production-user-asset-6210df.s3.amazonaws.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * For the webapp's page and its files, the diff's web worker among them: a
 * worker follows the policy of its own response. The oauth routes are left out,
 * one of their pages runs an inline script.
 */
export const webappSecurityHeaders: RequestHandler = (_req, res, next) => {
  res.set("Content-Security-Policy", contentSecurityPolicy);
  next();
};
