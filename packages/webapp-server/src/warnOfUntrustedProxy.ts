import type { RequestHandler } from "express";

/**
 * Behind a proxy that is not declared, every caller has the proxy's ip and
 * shares the limits counted per ip.
 */
export const warnOfUntrustedProxy = (logger: {
  warn: (message: string) => void;
}): RequestHandler => {
  let isWarned = false;
  return (req, res, next) => {
    if (!isWarned && req.headers["x-forwarded-for"] !== undefined) {
      isWarned = true;
      logger.warn(
        "Requests come through a proxy, but TRUST_PROXY is not set: all callers share the limits counted per ip",
      );
    }
    next();
  };
};
