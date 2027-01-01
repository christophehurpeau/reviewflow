/** The page itself, to open it on a computer. */
export const desktopPageUrl = "https://reviewflow.chapplications.com/desktop";

/** A permanent release: its files keep their names, whatever the version. */
const downloadsUrl =
  "https://github.com/christophehurpeau/reviewflow/releases/download/desktop/";

export const checksumsUrl = `${downloadsUrl}SHA256SUMS`;

export const npxCommand = "npx @reviewflow/app";

export type DesktopSystemId = "linux" | "mac" | "windows";

export interface DesktopDownload {
  /** of its button */
  text: string;
  fileName: string;
  url: string;
}

export interface DesktopSystem {
  id: DesktopSystemId;
  name: string;
  /** the one to recommend first */
  downloads: DesktopDownload[];
  /** what it runs on, and which file to take */
  requirement: string;
  /** what opening it the first time takes */
  firstOpening: string;
  updates: string;
}

const download = (text: string, fileName: string): DesktopDownload => ({
  text,
  fileName,
  url: `${downloadsUrl}${fileName}`,
});

export const desktopSystems: Record<DesktopSystemId, DesktopSystem> = {
  mac: {
    id: "mac",
    name: "macOS",
    downloads: [
      download("Download for Apple silicon", "reviewflow-mac-arm64.dmg"),
      download("Download for Intel", "reviewflow-mac-x64.dmg"),
    ],
    requirement:
      "macOS 13 or later. About This Mac, in the Apple menu, names your chip.",
    firstOpening:
      "The app is not signed yet, so macOS blocks it the first time. Try to open it, then choose Open Anyway in System Settings > Privacy & Security.",
    updates:
      "The app tells you when a new version is out and opens its download.",
  },
  windows: {
    id: "windows",
    name: "Windows",
    downloads: [
      download("Download for Windows", "reviewflow-windows-x64-setup.exe"),
    ],
    requirement: "64-bit Windows 10 or later.",
    firstOpening:
      "The app is not signed yet, so SmartScreen stops it the first time. Choose More info, then Run anyway.",
    updates:
      "The app downloads new versions and installs them when it restarts.",
  },
  linux: {
    id: "linux",
    name: "Linux",
    downloads: [
      download("Download the .deb", "reviewflow-linux-x64.deb"),
      download("Download the AppImage", "reviewflow-linux-x64.AppImage"),
    ],
    requirement: "x64 only. Take the .deb on Ubuntu and Debian.",
    firstOpening: "The AppImage has to be made executable before it opens.",
    updates:
      "The AppImage downloads new versions and installs them when it restarts. The .deb installs them when you accept, with your password.",
  },
};

/** `mobile`: no app for it, the page is to be opened on a computer. */
export type VisitorSystem = DesktopSystemId | "mobile" | "unknown";

export interface VisitorNavigator {
  userAgent: string;
  maxTouchPoints: number;
}

/**
 * The system a browser says it runs on. Nothing is said of a Mac's chip, which
 * browsers hide: both files are always offered.
 */
export const visitorSystemOf = ({
  userAgent,
  maxTouchPoints,
}: VisitorNavigator): VisitorSystem => {
  // Android says Linux too
  if (/Android|iPhone|iPad|iPod|Mobile/.test(userAgent)) return "mobile";
  if (userAgent.includes("Macintosh")) {
    // an iPad asks for desktop sites as a Mac; no Mac has a touch screen
    return maxTouchPoints > 1 ? "mobile" : "mac";
  }
  if (userAgent.includes("Windows")) return "windows";
  // only x64 files, and ChromeOS installs neither
  if (/Linux (?:x86_64|i686)/.test(userAgent)) return "linux";
  return "unknown";
};
