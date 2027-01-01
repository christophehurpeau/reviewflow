import type { ToolsStatusResponse } from "@reviewflow/sdk";

export type System = "linux" | "mac" | "windows";

export const areToolsReady = ({ gh, git }: ToolsStatusResponse): boolean =>
  gh === "ready" && git === "ready";

/**
 * The system to install on: the desktop app's platform when it gives one,
 * otherwise what the user agent names. The server is on this machine.
 */
export const systemOf = (
  platform: string | undefined,
  userAgent: string,
): System => {
  if (platform === "darwin") return "mac";
  if (platform === "win32") return "windows";
  if (platform === "linux") return "linux";
  if (/windows/i.test(userAgent)) return "windows";
  return /mac os|macintosh/i.test(userAgent) ? "mac" : "linux";
};

const ghDocs = "https://github.com/cli/cli/blob/trunk/docs/install_";

export const installUrls: Record<System, { gh: string; git: string }> = {
  mac: { gh: `${ghDocs}macos.md`, git: "https://git-scm.com/install/mac" },
  windows: {
    gh: `${ghDocs}windows.md`,
    git: "https://git-scm.com/install/windows",
  },
  linux: { gh: `${ghDocs}linux.md`, git: "https://git-scm.com/install/linux" },
};

/**
 * GitHub answering 401 to a read: the token `gh` holds is revoked or expired,
 * which the server's probe cannot tell, as `gh` still prints it. Read from the
 * message, the only thing the server passes on (`@reviewflow/sdk`'s transport).
 */
export const isGitHubLoginRefused = (error: unknown): boolean =>
  error instanceof Error &&
  /^GitHub graphql failed \(HTTP 401\)|^GitHub refused GET .*: Bad credentials$/.test(
    error.message,
  );
