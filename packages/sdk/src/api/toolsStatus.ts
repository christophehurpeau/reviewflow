/** `GET /api/tools/status`: the command line tools the app's server runs. */
export interface ToolsStatusResponse {
  gh: "ready" | "missing" | "loggedOut";
  git: "ready" | "missing";
  /** why one of them is not ready, or why a `ready` `gh` did not answer */
  detail: string | null;
}
