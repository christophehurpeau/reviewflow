/** The Intel version is the one a Mac with Apple silicon runs under Rosetta. */
export interface RunningApp {
  platform: NodeJS.Platform;
  arch: NodeJS.Architecture;
  /** also true on Windows, for an x64 app on arm */
  isTranslated: boolean;
}

/** The version this Mac is to be updated with. */
export const macArchOf = ({
  arch,
  isTranslated,
}: Omit<RunningApp, "platform">): "arm64" | "x64" =>
  arch === "arm64" || isTranslated ? "arm64" : "x64";

/** Whether to say that there is a version made for this computer. */
export const offersNativeApp = (
  { platform, arch, isTranslated }: RunningApp,
  isDeclined: boolean,
): boolean =>
  platform === "darwin" && arch === "x64" && isTranslated && !isDeclined;
