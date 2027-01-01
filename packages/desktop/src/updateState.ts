/** As the page reads it, see `packages/app-expo/src/services/desktopBridge.ts`. */
export interface DesktopUpdate {
  /** `ready`: downloaded, installed by a restart. `download`: a file to get. */
  kind: "download" | "ready";
  version: string;
}

export interface UpdatePolicy {
  /** or only tells that there is one, for the user to download */
  downloads: boolean;
  installsOnQuit: boolean;
}

export interface InstalledApp {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  /** macOS only replaces an app signed by the same developer */
  isMacSigned: boolean;
  /** runs from an AppImage */
  isAppImage: boolean;
  /** the one electron-builder writes in the resources: `deb` */
  packageType: string | null;
}

/** null: this app is not updated. */
export const updatePolicyOf = ({
  isPackaged,
  platform,
  isMacSigned,
  isAppImage,
  packageType,
}: InstalledApp): UpdatePolicy | null => {
  if (!isPackaged) return null;
  const automatic: UpdatePolicy = { downloads: true, installsOnQuit: true };
  if (platform === "win32") return automatic;
  if (platform === "darwin") {
    return isMacSigned
      ? automatic
      : { downloads: false, installsOnQuit: false };
  }
  if (platform !== "linux") return null;
  // the system asks for a password: only when the user wants it
  if (packageType === "deb") return { downloads: true, installsOnQuit: false };
  return packageType === null && isAppImage ? automatic : null;
};

export type UpdateStatus =
  | "available"
  | "checking"
  | "downloading"
  | "idle"
  | "ready";

export interface UpdateState {
  status: UpdateStatus;
  /** the one available, being downloaded or ready */
  version: string | null;
  /** asked from the menu: the answer is shown, whatever it is */
  isAsked: boolean;
}

export type UpdateEvent =
  | { type: "check"; isAsked: boolean }
  | { type: "downloaded"; version: string }
  | { type: "failed"; message: string }
  | { type: "found"; version: string }
  | { type: "notFound" };

/** What a check asked from the menu answers. */
export type UpdateNotice =
  | { type: "available"; version: string }
  | { type: "downloading"; version: string }
  | { type: "failed"; message: string }
  | { type: "ready"; version: string }
  | { type: "upToDate" };

export interface UpdateTransition {
  state: UpdateState;
  notice: UpdateNotice | null;
  /** electron-updater is to look at the feed */
  startsCheck: boolean;
}

export const initialUpdateState: UpdateState = {
  status: "idle",
  version: null,
  isAsked: false,
};

const found = (status: UpdateStatus, version: string): UpdateState => ({
  status,
  version,
  isAsked: false,
});

const onCheck = (state: UpdateState, isAsked: boolean): UpdateTransition => {
  const { status, version } = state;
  // Looked for again, a newer one would take the place of the file which the
  // app is about to install.
  if (status === "ready" && version !== null) {
    return {
      state,
      notice: isAsked ? { type: "ready", version } : null,
      startsCheck: false,
    };
  }
  if (status === "downloading" && version !== null) {
    return {
      state,
      notice: isAsked ? { type: "downloading", version } : null,
      startsCheck: false,
    };
  }
  if (status === "checking") {
    return {
      state: { ...state, isAsked: state.isAsked || isAsked },
      notice: null,
      startsCheck: false,
    };
  }
  // the version already found stays offered during the check
  return {
    state: { status: "checking", version, isAsked },
    notice: null,
    startsCheck: true,
  };
};

export const updateTransition = (
  policy: UpdatePolicy,
  state: UpdateState,
  event: UpdateEvent,
): UpdateTransition => {
  const { isAsked } = state;
  switch (event.type) {
    case "check":
      return onCheck(state, event.isAsked);
    case "found": {
      const { version } = event;
      const status = policy.downloads ? "downloading" : "available";
      return {
        state: found(status, version),
        notice: isAsked ? { type: status, version } : null,
        startsCheck: false,
      };
    }
    case "notFound":
      return {
        state: initialUpdateState,
        notice: isAsked ? { type: "upToDate" } : null,
        startsCheck: false,
      };
    case "downloaded":
      return {
        state: found("ready", event.version),
        notice: null,
        startsCheck: false,
      };
    case "failed": {
      const { version } = state;
      const notice: UpdateNotice | null = isAsked
        ? { type: "failed", message: event.message }
        : null;
      // the check failed, not the version found before it
      if (state.status === "checking" && version !== null) {
        return {
          state: found("available", version),
          notice,
          startsCheck: false,
        };
      }
      return {
        state:
          state.status === "ready" || state.status === "available"
            ? { ...state, isAsked: false }
            : initialUpdateState,
        notice,
        startsCheck: false,
      };
    }
    // no default
  }
};

/** What the page offers, null for nothing. */
export const offeredUpdate = ({
  status,
  version,
}: UpdateState): DesktopUpdate | null => {
  if (version === null || status === "downloading") return null;
  return { kind: status === "ready" ? "ready" : "download", version };
};

const releases =
  "https://github.com/christophehurpeau/reviewflow/releases/download";

/** The dmg of the last version, under the name the download page links to. */
export const latestMacDownloadUrl = (arch: "arm64" | "x64"): string =>
  `${releases}/desktop/reviewflow-mac-${arch}.dmg`;

/**
 * The dmg of a version. Built here and never read from the feed: the browser
 * opens nothing else than a file of the releases of this repository.
 */
export const macDownloadUrl = (
  version: string,
  arch: "arm64" | "x64",
): string => {
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Not a version: ${version}`);
  }
  return `${releases}/v${version}/reviewflow-${version}-mac-${arch}.dmg`;
};
