import type {
  AccountOptionsSummary,
  OrgTeamOption,
  PublicHolidaysCountry,
  QueryAccountOptionsParams,
  QueryAccountRepositoriesParams,
  QueryOrgTeamsParams,
  RepositorySummary,
  TeamRef,
} from "@reviewflow/modules";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ResourceView } from "#/components/resource-view.tsx";
import { SkeletonSections } from "#/components/skeleton.tsx";
import { AccountOptionsSection } from "./AccountOptionsSection.tsx";
import { RepositorySyncSection } from "./RepositorySyncSection.tsx";
import type { SaveAccountOptions } from "./accountOptionsForm.ts";
import type { AccountRepository } from "./accountRepository.ts";
import { toAccountRepositories } from "./accountRepository.ts";

type TeamsResource = ResourceResult<OrgTeamOption[], QueryOrgTeamsParams>;

const loading = <SkeletonSections sections={1} />;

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
  publicHolidaysCountries: ResourceResult<
    PublicHolidaysCountry[],
    Record<string, never>
  >;
  onSaveOptions: SaveAccountOptions;
  onSetRepositorySync: (repositoryId: number | null) => Promise<void>;
  onOverwriteRepository: () => Promise<void>;
}

interface LoadedAccountOptions {
  summary: AccountOptionsSummary;
  repositories: AccountRepository[];
  teams: TeamRef[];
}

interface WithAccountOptionsProps extends Pick<
  AccountOptionsSectionsProps,
  "options" | "repositories" | "teams"
> {
  children: (loaded: LoadedAccountOptions) => ReactNode;
}

function WithAccountOptions({
  options,
  repositories,
  teams,
  children,
}: WithAccountOptionsProps): ReactNode {
  return (
    <ResourceView resource={options} loading={loading}>
      {(summary) =>
        summary ? (
          <ResourceView resource={repositories} loading={loading}>
            {(repositorySummaries) => (
              <WithTeams teams={teams}>
                {(teamRefs) =>
                  children({
                    summary,
                    repositories: toAccountRepositories(repositorySummaries),
                    teams: teamRefs,
                  })
                }
              </WithTeams>
            )}
          </ResourceView>
        ) : null
      }
    </ResourceView>
  );
}

/**
 * The two sections take the same props and load on their own, so that a
 * screen places each one in the column it wants.
 */
export function LoadedAccountOptionsSection({
  accountLogin,
  options,
  repositories,
  teams,
  publicHolidaysCountries,
  onSaveOptions,
}: AccountOptionsSectionsProps): ReactNode {
  return (
    <WithAccountOptions
      options={options}
      repositories={repositories}
      teams={teams}
    >
      {(loaded) => (
        <AccountOptionsSection
          accountLogin={accountLogin}
          summary={loaded.summary}
          repositories={loaded.repositories}
          teams={loaded.teams}
          publicHolidaysCountries={
            publicHolidaysCountries.fetched ? publicHolidaysCountries.data : []
          }
          onSave={onSaveOptions}
        />
      )}
    </WithAccountOptions>
  );
}

export function LoadedRepositorySyncSection({
  accountLogin,
  options,
  repositories,
  teams,
  onSetRepositorySync,
  onOverwriteRepository,
}: AccountOptionsSectionsProps): ReactNode {
  return (
    <WithAccountOptions
      options={options}
      repositories={repositories}
      teams={teams}
    >
      {(loaded) => (
        <RepositorySyncSection
          accountLogin={accountLogin}
          repositorySync={loaded.summary.repositorySync}
          viewerCanEdit={loaded.summary.viewerCanEdit}
          repositories={loaded.repositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      )}
    </WithAccountOptions>
  );
}
