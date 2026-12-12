/**
 * Which requests a loopback server acting as the user answers (the app's
 * server, vigie's daemon), judged from the headers a browser sets and a page
 * cannot. No route of such a server authenticates, so a web page the user
 * visits must not be able to call it. Three attacks:
 *
 * - **A cross-origin request from a foreign page.** The `Origin` header names
 *   the page; anything that is neither the server's own origin nor one the
 *   host trusts (its dev server) is refused, and only an allowed origin is
 *   echoed back in `access-control-allow-origin`, so a browser never hands a
 *   foreign page the response either.
 * - **DNS rebinding.** A foreign domain re-resolved to 127.0.0.1 makes the
 *   server "same-origin" for the browser, so `Origin` proves nothing, but the
 *   `Host` header still carries the foreign name. It must be a loopback name.
 * - **A plain GET from a foreign page** (`<img src>`, `<script src>`), which
 *   browsers send without `Origin`. The response is unreadable, but the route
 *   still runs: a fetch, a GitHub call. `Sec-Fetch-Site` names it cross-site;
 *   an api request so marked is refused. A browser too old to send
 *   `Sec-Fetch-Site` names nothing, so an api request with neither header
 *   must come from the host's own client (`appClientHeader`, or a transport
 *   no page reaches, such as a unix socket). A page is still reachable from a
 *   link: only the api is guarded this way.
 *
 * The Host check accepts any port, so an SSH tunnel to another local port
 * keeps working.
 */

export type LocalRequestVerdict =
  | { allowed: false; reason: string }
  | { allowed: true; corsOrigin: string | null };

export interface LocalRequest {
  host?: string;
  origin?: string;
  secFetchSite?: string;
  /** sent by the host's own client: its client header, or over a transport no page reaches */
  fromAppClient: boolean;
  /** a route that acts as the user, as opposed to a page or an asset */
  api: boolean;
  /** origins answered besides the server's own, such as the host's dev server */
  trustedOrigins?: ReadonlySet<string>;
}

const loopbackHostnames = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

const hostnameOf = (host: string): string => {
  const lowered = host.toLowerCase();
  if (lowered.startsWith("[")) {
    const end = lowered.indexOf("]");
    return end === -1 ? lowered : lowered.slice(0, end + 1);
  }
  // more than one colon and no brackets: a bare IPv6 address, not host:port
  if (lowered.split(":").length > 2) return lowered;
  const colon = lowered.indexOf(":");
  return colon === -1 ? lowered : lowered.slice(0, colon);
};

const crossSiteFetches = new Set(["cross-site", "same-site"]);

/** a dev server on `port` of this machine, as a browser names it */
export const loopbackOriginsOf = (port: number): Set<string> =>
  new Set([
    `http://127.0.0.1:${String(port)}`,
    `http://localhost:${String(port)}`,
  ]);

export const judgeLocalRequest = ({
  host,
  origin,
  secFetchSite,
  fromAppClient,
  api,
  trustedOrigins,
}: LocalRequest): LocalRequestVerdict => {
  if (host !== undefined && !loopbackHostnames.has(hostnameOf(host))) {
    return { allowed: false, reason: `host ${host} is not loopback` };
  }

  if (origin === undefined) {
    if (!api) return { allowed: true, corsOrigin: null };
    if (secFetchSite === undefined) {
      return fromAppClient
        ? { allowed: true, corsOrigin: null }
        : {
            allowed: false,
            reason: "an api request naming neither its origin nor its site",
          };
    }
    if (crossSiteFetches.has(secFetchSite)) {
      return { allowed: false, reason: `a ${secFetchSite} request` };
    }
    return { allowed: true, corsOrigin: null };
  }

  if (
    (host !== undefined && origin === `http://${host}`) ||
    trustedOrigins?.has(origin) === true
  ) {
    return { allowed: true, corsOrigin: origin };
  }

  return { allowed: false, reason: `origin ${origin} is not allowed` };
};

/**
 * Set on every answer: a framed server makes its own same-origin calls, so a
 * foreign page overlaying it could lure the user's clicks into merging,
 * approving, pushing or removing a worktree (clickjacking).
 */
export const localServerSecurityHeaders: Readonly<Record<string, string>> = {
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'",
};
