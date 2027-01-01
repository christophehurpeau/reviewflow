const systems = {
  darwin: { flag: "--mac", archs: ["arm64", "x64"] },
  win32: { flag: "--win", archs: ["x64"] },
  linux: { flag: "--linux", archs: ["x64"] },
} as const;

const secretPattern = /^(?:WIN_)?CSC_|^APPLE_/;

/** For a command which has no use of them. */
export const withoutSecrets = (
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(environment).filter(([name]) => !secretPattern.test(name)),
  );

/** electron-builder takes an empty variable for a broken certificate. */
export const withoutEmptySecrets = (
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(environment).filter(
      ([name, value]) => value !== "" || !secretPattern.test(name),
    ),
  );

export interface BuilderArguments {
  args: string[];
  archs: readonly string[];
}

export const builderArguments = (
  system: string,
  environment: NodeJS.ProcessEnv,
  arch?: string,
): BuilderArguments => {
  if (!Object.hasOwn(systems, system)) {
    throw new Error(`The app is not made for ${system}`);
  }
  const { flag, archs } = systems[system as keyof typeof systems];
  const built = archs.filter((name) => arch === undefined || name === arch);
  if (built.length === 0) {
    throw new Error(`The app is not made for ${system} on ${String(arch)}`);
  }
  const args = [
    flag,
    ...built.map((name) => `--${name}`),
    "--publish",
    "never",
  ];
  if (system === "darwin") {
    if (environment.CSC_LINK) {
      // without it, what was downloaded would not open
      if (!environment.APPLE_API_KEY) {
        throw new Error("A signed app is notarized: APPLE_API_KEY is missing");
      }
      // an identity of this name is what an app updates itself with
      args.push(
        "-c.forceCodeSigning=true",
        "-c.mac.notarize=true",
        "-c.extraMetadata.macSigned=true",
      );
    } else {
      // "-" is an ad hoc signature: macOS calls an app without any damaged
      args.push(
        "-c.mac.identity=-",
        "-c.mac.hardenedRuntime=false",
        "-c.mac.notarize=false",
      );
    }
  }
  if (system === "win32" && environment.WIN_CSC_LINK) {
    args.push("-c.forceCodeSigning=true");
  }
  return { args, archs: built };
};
