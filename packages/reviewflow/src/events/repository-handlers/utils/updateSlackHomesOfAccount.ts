import type { AccountEmbed } from "@reviewflow/core";
import { isOrgInstallationActive } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { OctokitRestCompat } from "../../../octokit.ts";

/**
 * Every member's home is rebuilt, deduplicated by the home worker: the homes
 * showing a pull request deleted from mongo cannot be found from it any more.
 * Only organizations have slack homes.
 */
export const updateSlackHomesOfAccount = async (
  appContext: AppContext,
  octokitRest: OctokitRestCompat,
  account: Pick<AccountEmbed, "id" | "type">,
): Promise<void> => {
  if (account.type !== "Organization") return;
  const org = await appContext.mongoStores.orgs.findByKey(account.id);
  if (!org || !isOrgInstallationActive(org)) return;
  await appContext.slackHome.scheduleUpdateOrg(octokitRest, org);
};
