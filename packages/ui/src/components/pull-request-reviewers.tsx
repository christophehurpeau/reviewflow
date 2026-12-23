import type {
  PullRequestCandidatesResponse,
  PullRequestDetail,
  PullRequestEdit,
  PullRequestRequestedReviewer,
  PullRequestReviewState,
} from "@reviewflow/sdk";
import type { Accent, SelectOption } from "alouette";
import { Badge, ErrorMessage, FilterableSelect, Text, View } from "alouette";
import { ArrowClockwiseRegularIcon } from "alouette-icons/phosphor-icons/ArrowClockwise";
import { PencilSimpleRegularIcon } from "alouette-icons/phosphor-icons/PencilSimple";
import type { ReactNode } from "react";
import { useState } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";
import { LoadingIconButton } from "./loading-icon-button.tsx";
import type { PullRequestActionProps } from "./pull-request-actions-review.tsx";
import {
  PersonAvatar,
  TeamAvatar,
} from "./pull-request-conversation-person.tsx";
import { CenteredBadge } from "./pull-request-status-line.tsx";
import { TitledSection } from "./pull-request-titled-section.tsx";

const reviewStateLabel = (state: PullRequestReviewState): string => {
  switch (state) {
    case "approved":
      return "approved";
    case "changesRequested":
      return "changes requested";
    case "commented":
      return "commented";
    case "dismissed":
      return "dismissed";
    case "pending":
      return "pending";
    default: {
      const unlabelled: never = state;
      return unlabelled;
    }
  }
};

const reviewStateAccent = (state: PullRequestReviewState): Accent => {
  if (state === "approved") return "success";
  if (state === "changesRequested") return "danger";
  return "info";
};

const userValue = (login: string): string => `user:${login}`;
const teamValue = (slug: string): string => `team:${slug}`;

const reviewerValue = (reviewer: PullRequestRequestedReviewer): string =>
  reviewer.kind === "user"
    ? userValue(reviewer.login)
    : teamValue(reviewer.slug);

const requestedValues = (pullRequest: PullRequestDetail): string[] =>
  pullRequest.requestedReviewers.map(reviewerValue);

/** What the selection changed, in the request's terms. */
const reviewersEdit = (
  pullRequest: PullRequestDetail,
  selected: string[],
): PullRequestEdit => {
  const before = new Set(requestedValues(pullRequest));
  const after = new Set(selected);
  const added = selected.filter((value) => !before.has(value));
  const removed = [...before].filter((value) => !after.has(value));
  const names = (values: string[], prefix: string): string[] =>
    values
      .filter((value) => value.startsWith(prefix))
      .map((value) => value.slice(prefix.length));

  return {
    kind: "reviewers",
    add: names(added, "user:"),
    remove: names(removed, "user:"),
    addTeams: names(added, "team:"),
    removeTeams: names(removed, "team:"),
  };
};

interface ReviewerLineProps {
  name: string;
  avatar: ReactNode;
  /** null: asked, not answered yet — or asked again since */
  state: PullRequestReviewState | null;
  /** asks the reviewer again; absent where the gesture is not offered */
  onRerequest?: () => Promise<void>;
}

function RerequestButton({
  name,
  onRerequest,
}: {
  name: string;
  onRerequest: () => Promise<void>;
}): ReactNode {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <>
      <LoadingIconButton
        icon={<ArrowClockwiseRegularIcon />}
        aria-label={`Re-request a review from ${name}`}
        variant="soft"
        size="sm"
        loading={pending}
        expectedDurationMs={1000}
        onPress={() => {
          setPending(true);
          setError(null);
          onRerequest()
            .catch((error_: unknown) => {
              setError(errorToMessage(error_));
            })
            .finally(() => {
              setPending(false);
            });
        }}
      />
      {error === null ? null : (
        <View className="basis-full">
          <ErrorMessage>{error}</ErrorMessage>
        </View>
      )}
    </>
  );
}

function ReviewerLine({
  name,
  avatar,
  state,
  onRerequest,
}: ReviewerLineProps): ReactNode {
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      {avatar}
      <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
        {name}
      </Text>
      <CenteredBadge>
        {state === null ? (
          <Badge accent="warning" size="sm">
            awaiting
          </Badge>
        ) : (
          <Badge accent={reviewStateAccent(state)} size="sm">
            {reviewStateLabel(state)}
          </Badge>
        )}
      </CenteredBadge>
      {onRerequest === undefined ? null : (
        <RerequestButton name={name} onRerequest={onRerequest} />
      )}
    </View>
  );
}

interface ReviewersProps extends PullRequestActionProps {
  /** what the editor offers; null until GitHub answered, the list read-only */
  candidates: PullRequestCandidatesResponse | null;
}

/**
 * GitHub's reviewers list: each person once — awaiting when asked (again),
 * else their latest review — teams as asked.
 */
function ReviewersSummary({
  detail,
  candidates,
  onEdit,
}: ReviewersProps): ReactNode {
  const { pullRequest, viewer } = detail;
  // a review carries only a login: its avatar is the candidate lists'
  const avatarOf = (login: string): string | null =>
    [
      ...(candidates?.suggestedReviewers ?? []),
      ...(candidates?.reviewerCandidates ?? []),
      ...(candidates?.assigneeCandidates ?? []),
    ].find((person) => person.login === login)?.avatarUrl ?? null;
  const requestedLogins = new Set(
    pullRequest.requestedReviewers.flatMap((reviewer) =>
      reviewer.kind === "user" ? [reviewer.login] : [],
    ),
  );
  const answered = pullRequest.reviews.filter(
    (review) => !requestedLogins.has(review.author),
  );
  if (pullRequest.requestedReviewers.length === 0 && answered.length === 0) {
    return <Text className="text-sm text-muted">No reviews</Text>;
  }

  return (
    <View className="gap-xxs">
      {answered.map((review) => (
        <ReviewerLine
          key={review.author}
          name={review.author}
          avatar={
            <PersonAvatar
              person={{
                login: review.author,
                avatarUrl: avatarOf(review.author),
              }}
            />
          }
          state={review.state}
          onRerequest={
            pullRequest.viewerCanUpdate &&
            review.author !== viewer &&
            pullRequest.state !== "merged"
              ? async () => {
                  await onEdit({
                    kind: "reviewers",
                    add: [review.author],
                    remove: [],
                    addTeams: [],
                    removeTeams: [],
                  });
                }
              : undefined
          }
        />
      ))}
      {pullRequest.requestedReviewers.map((reviewer) =>
        reviewer.kind === "user" ? (
          <ReviewerLine
            key={userValue(reviewer.login)}
            name={reviewer.login}
            avatar={<PersonAvatar person={reviewer} />}
            state={null}
          />
        ) : (
          <ReviewerLine
            key={teamValue(reviewer.slug)}
            name={reviewer.name}
            avatar={<TeamAvatar team={reviewer} />}
            state={null}
          />
        ),
      )}
    </View>
  );
}

interface ReviewerOption extends SelectOption {
  kind: "team" | "user";
  avatarUrl: string | null;
  /** a person's real name */
  name: string | null;
}

interface ReviewerOptionGroup {
  label: string;
  options: ReviewerOption[];
}

const matchesReviewer = (
  { label, name }: ReviewerOption,
  filter: string,
): boolean =>
  `${label} ${name ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase());

/**
 * GitHub's suggestions first, then anyone else, then the teams; in each group,
 * those already asked lead. Someone asked whom the candidates do not hold (a
 * bot, or past the first hundred) is offered too, to be unasked.
 */
const reviewerOptions = (
  pullRequest: PullRequestDetail,
  candidates: PullRequestCandidatesResponse,
): ReviewerOptionGroup[] => {
  const requested = new Set(requestedValues(pullRequest));
  const personOption = ({
    login,
    name,
    avatarUrl,
  }: PullRequestCandidatesResponse["reviewerCandidates"][number]): ReviewerOption => ({
    kind: "user",
    value: userValue(login),
    label: login,
    name,
    avatarUrl,
  });
  const suggested = candidates.suggestedReviewers.map(personOption);
  const others = candidates.reviewerCandidates.map(personOption);
  const teams = candidates.teamCandidates.map(
    ({ slug, name, avatarUrl }): ReviewerOption => ({
      kind: "team",
      value: teamValue(slug),
      label: name,
      name: null,
      avatarUrl,
    }),
  );
  const offered = new Set(
    [...suggested, ...others, ...teams].map(({ value }) => value),
  );
  for (const reviewer of pullRequest.requestedReviewers) {
    const value = reviewerValue(reviewer);
    if (offered.has(value)) continue;
    const { kind, avatarUrl } = reviewer;
    const label = kind === "user" ? reviewer.login : reviewer.name;
    (kind === "user" ? others : teams).push({
      kind,
      value,
      label,
      name: null,
      avatarUrl,
    });
  }

  return [
    { label: "Suggested", options: suggested },
    { label: suggested.length === 0 ? "People" : "Others", options: others },
    { label: "Teams", options: teams },
  ]
    .filter(({ options }) => options.length > 0)
    .map(({ label, options }) => ({
      label,
      options: [
        ...options.filter(({ value }) => requested.has(value)),
        ...options.filter(({ value }) => !requested.has(value)),
      ],
    }));
};

function ReviewerOptionRow({
  kind,
  label,
  name,
  avatarUrl,
}: ReviewerOption): ReactNode {
  return (
    <>
      {kind === "team" ? (
        <TeamAvatar team={{ name: label, avatarUrl }} />
      ) : (
        <PersonAvatar person={{ login: label, avatarUrl }} />
      )}
      <Text className="text-sm" numberOfLines={1}>
        {label}
      </Text>
      {name === null ? null : (
        <Text className="min-w-0 flex-1 text-sm text-muted" numberOfLines={1}>
          {name}
        </Text>
      )}
    </>
  );
}

interface ReviewersPickerProps extends Pick<ReviewersProps, "onEdit"> {
  pullRequest: PullRequestDetail;
  candidates: PullRequestCandidatesResponse;
  onError: (error: string | null) => void;
}

/** Opens beside its button; what it changed is one edit, as it closes. */
function ReviewersPicker({
  pullRequest,
  candidates,
  onEdit,
  onError,
}: ReviewersPickerProps): ReactNode {
  const [saving, setSaving] = useState(false);
  return (
    <FilterableSelect
      multiple
      applyOn="close"
      align="end"
      aria-label="Reviewers"
      filterPlaceholder="Filter people and teams"
      emptyLabel="No one matches"
      options={reviewerOptions(pullRequest, candidates)}
      filterOption={matchesReviewer}
      renderOption={(option) => <ReviewerOptionRow {...option} />}
      values={requestedValues(pullRequest)}
      render={(trigger) => (
        <LoadingIconButton
          {...trigger}
          size="sm"
          icon={<PencilSimpleRegularIcon />}
          withFocusVisibleOutline="inset"
          loading={saving}
          expectedDurationMs={1000}
          aria-label="Edit the requested reviewers"
        />
      )}
      onValuesChange={(selected) => {
        setSaving(true);
        onError(null);
        onEdit(reviewersEdit(pullRequest, selected))
          .catch((error: unknown) => {
            onError(errorToMessage(error));
          })
          .finally(() => {
            setSaving(false);
          });
      }}
    />
  );
}

/**
 * The reviewers section: who was asked and what each answered, re-request
 * beside an answered review, and a picker to ask or unask — offered only when
 * GitHub lets the viewer and the candidates were read. Every gesture is one
 * `reviewers` edit through `onEdit`.
 */
export function Reviewers({
  detail,
  candidates,
  onEdit,
}: ReviewersProps): ReactNode {
  const { pullRequest } = detail;
  // here rather than in the picker, whose panel is closed by then
  const [error, setError] = useState<string | null>(null);

  return (
    <TitledSection
      title="Reviewers"
      action={
        pullRequest.viewerCanUpdate && candidates !== null ? (
          <ReviewersPicker
            pullRequest={pullRequest}
            candidates={candidates}
            onEdit={onEdit}
            onError={setError}
          />
        ) : null
      }
    >
      <ReviewersSummary
        detail={detail}
        candidates={candidates}
        onEdit={onEdit}
      />
      {error === null ? null : <ErrorMessage>{error}</ErrorMessage>}
    </TitledSection>
  );
}
