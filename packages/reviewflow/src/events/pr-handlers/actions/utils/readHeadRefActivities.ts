import type { EventsWithRepository } from "../../../../context/repoContext";
import type { ProbotEvent } from "../../../probot-types";
import type { HeadRefActivity } from "./autoApproveLabelChanges.ts";

/** renovate resets its branch on every update, which ends the pushes to read */
const HEAD_REF_MAX_ACTIVITIES = 100;

/** the pushes to the branch, newest first */
export const readHeadRefActivities = async <Name extends EventsWithRepository>(
  context: ProbotEvent<Name>,
  headRef: string,
): Promise<HeadRefActivity[]> => {
  const { data: activities } = await context.octokit.rest.repos.listActivities(
    context.repo({
      ref: `refs/heads/${headRef}`,
      per_page: HEAD_REF_MAX_ACTIVITIES,
    }),
  );
  return activities.map((activity) => ({
    activityType: activity.activity_type,
    actor: activity.actor
      ? {
          id: Number(activity.actor.id),
          login: activity.actor.login,
          type: activity.actor.type,
        }
      : null,
    after: activity.after,
  }));
};
