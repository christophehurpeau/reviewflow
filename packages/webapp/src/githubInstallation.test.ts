import { describe, expect, it } from "vitest";
import { getRepositoryAccessUrl, installUrl } from "./githubInstallation.ts";

describe("getRepositoryAccessUrl", () => {
  it("opens the installation of an organization in its settings", () => {
    expect(
      getRepositoryAccessUrl({
        login: "octo-org",
        isOrg: true,
        installationId: 12,
      }),
    ).toBe(
      "https://github.com/organizations/octo-org/settings/installations/12",
    );
  });

  it("opens the installation of a personal account in the user's settings", () => {
    expect(
      getRepositoryAccessUrl({
        login: "ada",
        isOrg: false,
        installationId: 12,
      }),
    ).toBe("https://github.com/settings/installations/12");
  });

  it("falls back to the install page without an installation", () => {
    expect(
      getRepositoryAccessUrl({
        login: "ada",
        isOrg: false,
        installationId: undefined,
      }),
    ).toBe(installUrl);
  });
});
