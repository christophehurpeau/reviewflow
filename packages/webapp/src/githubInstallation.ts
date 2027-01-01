import { reviewflowName } from "./reviewflowName.ts";

/** GitHub asks which account to install on, and lists those already installed */
export const installUrl = `https://github.com/apps/${reviewflowName}/installations/new`;

interface InstalledAccount {
  login: string;
  isOrg: boolean;
  installationId: number | undefined;
}

/**
 * Where the repositories reviewflow can access are chosen on GitHub: the page
 * of the account's installation, or the install page without one.
 */
export const getRepositoryAccessUrl = ({
  login,
  isOrg,
  installationId,
}: InstalledAccount): string => {
  if (installationId === undefined) return installUrl;
  return isOrg
    ? `https://github.com/organizations/${login}/settings/installations/${installationId}`
    : `https://github.com/settings/installations/${installationId}`;
};
