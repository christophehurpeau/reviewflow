import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { syncTeams, syncTeamsAndTeamMembers } from "./actions/syncTeams.ts";
import { createHandlerOrgChange } from "./utils/createHandlerOrgChange.ts";

export default function teamChanged(app: Probot, appContext: AppContext): void {
  /* https://developer.github.com/webhooks/event-payloads/#team */
  createHandlerOrgChange(
    app,
    appContext,
    ["team.created", "team.deleted", "team.edited"],
    async (context, accountContext) => {
      // the members of a parent team include those of its child teams
      const sync =
        context.payload.action === "created"
          ? syncTeams
          : syncTeamsAndTeamMembers;
      await sync(
        appContext.mongoStores,
        context.octokit.rest,
        context.octokit.paginate,
        context.payload.organization,
      );
      // the config's teams are matched on the GitHub team name
      await accountContext.updateGithubTeamMembers();
    },
  );
}
