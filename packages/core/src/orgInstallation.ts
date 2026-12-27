import type { InstallationStatus, Org } from "./mongo.ts";

export const isInstallationActive = (account: {
  status?: InstallationStatus;
}): boolean => account.status !== "suspended" && account.status !== "deleted";

/**
 * Suspended or uninstalled, the app receives no membership event for the org:
 * its stored members may include people removed meanwhile, so they authorize
 * nothing until the installation is back and has resynced them. `status` is
 * absent on an org that was never suspended nor uninstalled.
 */
export const isOrgInstallationActive = (org: Pick<Org, "status">): boolean =>
  isInstallationActive(org);
