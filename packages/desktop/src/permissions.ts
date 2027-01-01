import type { Session } from "electron";
import { isSameOrigin } from "./origin.ts";

/** What the app needs, and nothing else: "notifications", "media"... */
const allowed: ReadonlySet<string> = new Set(["clipboard-sanitized-write"]);

/** Without it, Electron grants everything to every page. */
export const restrictPermissions = (
  session: Session,
  pageUrl: () => string | null,
): void => {
  const isAllowed = (permission: string, requestingUrl: string): boolean => {
    const url = pageUrl();
    return (
      allowed.has(permission) &&
      url !== null &&
      isSameOrigin(requestingUrl, url)
    );
  };
  session.setPermissionRequestHandler(
    (_contents, permission, answer, { requestingUrl }) => {
      answer(isAllowed(permission, requestingUrl));
    },
  );
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    isAllowed(permission, requestingOrigin),
  );
};
