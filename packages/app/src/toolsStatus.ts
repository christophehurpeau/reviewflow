import { homedir } from "node:os";
import type { ToolsStatusResponse } from "@reviewflow/sdk";
import { git } from "@reviewflow/sdk/git";
import { errorMessage } from "./errorMessage.ts";
import {
  ghMissingCode,
  ghTimedOutCode,
  readGhToken,
} from "./githubTransport.ts";

interface ToolStatus<State> {
  state: State;
  detail: string | null;
}

export interface ToolsProbes {
  readGhToken: () => Promise<unknown>;
  readGitVersion: () => Promise<unknown>;
}

const ghStateOf = (error: unknown): ToolsStatusResponse["gh"] => {
  const code = (error as { code?: unknown } | null)?.code;
  // neither missing nor logged out: no state advises anything that would help
  if (code === ghTimedOutCode) return "ready";
  if (code === ghMissingCode || code === "ENOENT") return "missing";
  return "loggedOut";
};

const probeGh = async (
  readToken: ToolsProbes["readGhToken"],
): Promise<ToolStatus<ToolsStatusResponse["gh"]>> => {
  try {
    await readToken();
    return { state: "ready", detail: null };
  } catch (error) {
    return {
      state: ghStateOf(error),
      detail: errorMessage(error),
    };
  }
};

const probeGit = async (
  readVersion: ToolsProbes["readGitVersion"],
): Promise<ToolStatus<ToolsStatusResponse["git"]>> => {
  try {
    await readVersion();
    return { state: "ready", detail: null };
  } catch (error) {
    return { state: "missing", detail: errorMessage(error) };
  }
};

/**
 * Probed at each call, so that a tool installed or a login done while the
 * server runs is seen; calls made while one runs share its answer.
 */
export const createToolsStatusReader = (
  probes: ToolsProbes,
): (() => Promise<ToolsStatusResponse>) => {
  let reading: Promise<ToolsStatusResponse> | null = null;
  const read = async (): Promise<ToolsStatusResponse> => {
    const [gh, gitStatus] = await Promise.all([
      probeGh(probes.readGhToken),
      probeGit(probes.readGitVersion),
    ]);
    const details = [gh.detail, gitStatus.detail].filter(
      (detail) => detail !== null,
    );
    return {
      gh: gh.state,
      git: gitStatus.state,
      detail: details.length === 0 ? null : details.join("\n"),
    };
  };
  return () => {
    reading ??= read().finally(() => {
      reading = null;
    });
    return reading;
  };
};

/** The token `gh auth token` prints is read and dropped: no answer holds it. */
export const readToolsStatus = createToolsStatusReader({
  readGhToken,
  readGitVersion: () => git(homedir(), ["--version"]),
});
