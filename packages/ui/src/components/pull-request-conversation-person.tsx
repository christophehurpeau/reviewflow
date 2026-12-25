import type { PullRequestPerson, PullRequestTeam } from "@reviewflow/sdk";
import { Avatar, AvatarImage } from "alouette";
import type { ReactNode } from "react";

/** GitHub's picture, or initials when it gave none. */
export function PersonAvatar({
  person,
}: {
  person: PullRequestPerson | null;
}): ReactNode {
  return (
    <Avatar
      size="sm"
      name={person?.login ?? "ghost"}
      image={
        person?.avatarUrl ? <AvatarImage src={person.avatarUrl} /> : undefined
      }
    />
  );
}

/** Square, as GitHub tells a team from a person. */
export function TeamAvatar({
  team,
}: {
  team: Pick<PullRequestTeam, "avatarUrl" | "name">;
}): ReactNode {
  return (
    <Avatar
      size="sm"
      shape="square"
      name={team.name}
      image={team.avatarUrl ? <AvatarImage src={team.avatarUrl} /> : undefined}
    />
  );
}
