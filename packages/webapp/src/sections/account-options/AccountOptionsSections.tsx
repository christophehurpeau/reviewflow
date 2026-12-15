import type {
  AccountOptionsInput,
  AccountOptionsSummary,
  OrgTeamOption,
  QueryAccountOptionsParams,
  QueryAccountRepositoriesParams,
  QueryOrgTeamsParams,
  RepositorySummary,
  TeamRef,
} from "@reviewflow/modules";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { Columns } from "#/components/columns.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { SkeletonSections } from "#/components/skeleton.tsx";
import { AccountOptionsSection } from "./AccountOptionsSection.tsx";
import { RepositorySyncSection } from "./RepositorySyncSection.tsx";
import { toAccountRepositories } from "./accountRepository.ts";

type TeamsResource = ResourceResult<OrgTeamOption[], QueryOrgTeamsParams>;

const loading = <SkeletonSections sections={2} />;

const toTeamRefs = (teams: OrgTeamOption[]): TeamRef[] =>
  teams.map(({ _id, name }) => ({ id: _id, name }));

interface WithTeamsProps {
  teams: TeamsResource | undefined;
  children: (teams: TeamRef[]) => ReactNode;
}

function WithTeams({ teams, children }: WithTeamsProps): ReactNode {
  if (!teams) return children([]);
  return (
    <ResourceView resource={teams} loading={loading}>
      {(orgTeams) => children(toTeamRefs(orgTeams))}
    </ResourceView>
  );
}

export interface AccountOptionsSectionsProps {
  accountLogin: string;
  options: ResourceResult<
    AccountOptionsSummary | undefined,
    QueryAccountOptionsParams
  >;
  repositories: ResourceResult<
    RepositorySummary[],
    QueryAccountRepositoriesParams
  >;
  /** an org's teams; absent on a personal account */
  teams?: TeamsResource;
  onSaveOptions: (options: AccountOptionsInput) => Promise<void>;
  onSetRepositorySync: (repositoryId: number | null) => Promise<void>;
  onOverwriteRepository: () => Promise<void>;
}

export function AccountOptionsSections({
  accountLogin,
  options,
  repositories,
  teams,
  onSaveOptions,
  onSetRepositorySync,
  onOverwriteRepository,
}: AccountOptionsSectionsProps): ReactNode {
  return (
    <ResourceView resource={options} loading={loading}>
      {(summary) =>
        summary ? (
          <ResourceView resource={repositories} loading={loading}>
            {(repositorySummaries) => (
              <WithTeams teams={teams}>
                {(teamRefs) => {
                  const accountRepositories =
                    toAccountRepositories(repositorySummaries);
                  return (
                    <Columns>
                      <AccountOptionsSection
                        accountLogin={accountLogin}
                        summary={summary}
                        repositories={accountRepositories}
                        teams={teamRefs}
                        onSave={onSaveOptions}
                      />
                      <RepositorySyncSection
                        accountLogin={accountLogin}
                        repositorySync={summary.repositorySync}
                        viewerCanEdit={summary.viewerCanEdit}
                        repositories={accountRepositories}
                        onSetRepositorySync={onSetRepositorySync}
                        onOverwriteRepository={onOverwriteRepository}
                      />
                    </Columns>
                  );
                }}
              </WithTeams>
            )}
          </ResourceView>
        ) : null
      }
    </ResourceView>
  );
}
