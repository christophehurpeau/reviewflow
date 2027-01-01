import { pathToFileURL } from "node:url";
import type { Session } from "electron";
import { net, protocol } from "electron";
import { getAppFileCandidates } from "./appFiles.ts";
import { isSameOrigin } from "./origin.ts";

const scheme = "app";

/** What the page stores belongs to this address: changing it loses it. */
export const appUrl = `${scheme}://bundle/`;

/** A page of the app is then like one of an https site. Before it is ready. */
export const registerAppScheme = (): void => {
  protocol.registerSchemesAsPrivileged([
    {
      scheme,
      privileges: { standard: true, secure: true, supportFetchAPI: true },
    },
  ]);
};

const fetchAppFile = async (
  directory: string,
  url: string,
): Promise<Response> => {
  if (isSameOrigin(url, appUrl)) {
    for (const file of getAppFileCandidates(directory, url)) {
      try {
        return await net.fetch(pathToFileURL(file).href);
      } catch {
        // Not there: the next one may be.
      }
    }
  }
  return new Response(undefined, { status: 404 });
};

export const serveAppFiles = (session: Session, directory: string): void => {
  session.protocol.handle(scheme, ({ url }) => fetchAppFile(directory, url));
};
