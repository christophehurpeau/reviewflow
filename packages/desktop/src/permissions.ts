import type { Session } from "electron";
import { isSameOrigin } from "./origin.ts";

/** What the app needs, and nothing else: "notifications", "media"... */
const allowed: ReadonlySet<string> = new Set(["clipboard-sanitized-write"]);

/** Without it, Electron grants everything to every page. */
export const restrictPermissions = (session: Session, url: string): void => {
  session.setPermissionRequestHandler(
    (_contents, permission, answer, { requestingUrl }) => {
      answer(allowed.has(permission) && isSameOrigin(requestingUrl, url));
    },
  );
  session.setPermissionCheckHandler(
    (_contents, permission, requestingOrigin) =>
      allowed.has(permission) && isSameOrigin(requestingOrigin, url),
  );
};
