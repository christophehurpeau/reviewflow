import type {
  PrRowFailedPart,
  PrRowStatus,
  PrSummary,
  ReviewRequestVerb,
} from "@reviewflow/modules";
import {
  formatPrChanges,
  formatPrFlowDate,
  selectPrOwners,
  selectPrRowStatus,
} from "@reviewflow/modules";
import {
  AccentScope,
  Avatar,
  AvatarImage,
  ExternalLink,
  ExternalLinkText,
  InteractiveBox,
  Text,
  View,
} from "alouette";
import type { ExternalOpenLinkBehavior } from "alouette";
import { Fragment } from "react";
import type { ReactNode } from "react";
import { isWebUrl } from "./is-web-url.ts";

/** matches what ExternalLinkText does on its own */
const openLinkBehavior: ExternalOpenLinkBehavior = {
  native: "webBrowser",
  web: "targetBlank",
};

const separator = <Text className="font-body text-muted text-sm">·</Text>;

const metaSeparator = <Text className="text-muted text-xs">·</Text>;

function PrFailedPart({ part }: { part: PrRowFailedPart }): ReactNode {
  if (typeof part === "string") return part;
  if (part.url === null || !isWebUrl(part.url)) return part.name;

  return (
    <ExternalLinkText
      size="sm"
      icon={null}
      href={part.url}
      text={part.name}
      aria-label={`Open check ${part.name}`}
      // the whole row opens the pull request, so the link must keep the press
      onPress={(event) => {
        event.stopPropagation();
      }}
    />
  );
}

/** `failed` in the danger accent, `changesRequested` in the warning one */
function PrStatusLine({
  failed,
  failedParts,
  changesRequested,
  isDraft,
  rest,
}: PrRowStatus): ReactNode {
  if (!failed && !changesRequested && !isDraft && !rest) return null;

  const hasAlert = Boolean(failed || changesRequested);

  return (
    <View className="flex-row flex-wrap items-baseline gap-xs">
      {failed ? (
        <AccentScope accent="danger">
          <Text className="font-body-bold text-accent text-sm">
            {failedParts.map((part, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- two checks can share a name
              <PrFailedPart key={index} part={part} />
            ))}
          </Text>
        </AccentScope>
      ) : null}

      {failed && changesRequested ? separator : null}

      {changesRequested ? (
        <AccentScope accent="warning">
          <Text className="font-body text-accent text-sm">
            {changesRequested}
          </Text>
        </AccentScope>
      ) : null}

      {hasAlert && (isDraft || rest) ? separator : null}

      {isDraft ? (
        <Text className="text-muted text-sm italic">draft</Text>
      ) : null}

      {isDraft && rest ? separator : null}

      {rest ? (
        <Text className="font-body text-muted text-sm">{rest}</Text>
      ) : null}
    </View>
  );
}

/** GitHub's picture of the author, or initials when reviewflow holds none. */
function PrAuthorAvatar({ creator }: Pick<PrSummary, "creator">): ReactNode {
  return (
    <Avatar
      size="sm"
      name={creator?.login ?? "ghost"}
      image={
        creator?.avatarUrl ? <AvatarImage src={creator.avatarUrl} /> : undefined
      }
    />
  );
}

interface PrRowProps {
  pr: PrSummary;
  /** the Drafts section already says it */
  showDraft?: boolean;
  /** irrelevant where the section is about something other than the checks */
  showPassedChecks?: boolean;
  /**
   * Whether the reviewers asked again join the ones awaited; off where the
   * section title already says every row in it was asked again.
   */
  showReRequests?: boolean;
  reviewRequestVerb?: ReviewRequestVerb;
  /** rendered as `you` rather than as one more login */
  currentUserLogin?: string;
}

export function PrRow({
  pr,
  showDraft = true,
  showPassedChecks = true,
  showReRequests = true,
  reviewRequestVerb = "awaiting",
  currentUserLogin,
}: PrRowProps): ReactNode {
  const status = selectPrRowStatus(pr, {
    currentUserLogin,
    showDraft,
    showPassedChecks,
    showReRequests,
    reviewRequestVerb,
  });

  const links = pr.statusLinks.filter(({ type }) => type === "success");
  const flowDate = formatPrFlowDate(pr);
  const owners = selectPrOwners(pr, { currentUserLogin });

  return (
    <View className="flex-1 flex-row items-start gap-sm">
      <PrAuthorAvatar creator={pr.creator} />
      <View className="min-w-0 flex-1 gap-xxs">
        <View className="flex-row flex-wrap items-center gap-xs">
          <Text className="font-mono text-xs text-muted">
            {`${pr.orgLogin}/${pr.repoName}#${pr.number}`}
          </Text>

          {links.map((link) => (
            <Fragment key={link.name}>
              {metaSeparator}
              {isWebUrl(link.url) ? (
                <ExternalLinkText
                  size="sm"
                  href={link.url}
                  text={link.label}
                  // the whole row opens the pull request, so the link must keep the press
                  onPress={(event) => {
                    event.stopPropagation();
                  }}
                />
              ) : (
                <Text className="text-xs text-muted">{link.label}</Text>
              )}
            </Fragment>
          ))}

          {pr.changes ? (
            <>
              {metaSeparator}
              <ExternalLink
                as={InteractiveBox}
                href={`${pr.url}/files`}
                openLinkBehavior={openLinkBehavior}
                role="link"
                // the whole row opens the pull request, so the link must keep the press
                onPress={(event) => {
                  event.stopPropagation();
                }}
              >
                <Text className="text-xs text-muted italic underline">
                  {formatPrChanges(pr.changes)}
                </Text>
              </ExternalLink>
            </>
          ) : null}

          {flowDate ? (
            <>
              {metaSeparator}
              <Text className="text-xs text-muted">{flowDate}</Text>
            </>
          ) : null}
        </View>

        <View className="flex-row flex-wrap items-baseline gap-xs">
          <Text className="font-body-bold">{pr.title}</Text>
          {owners ? (
            <Text className="text-muted text-sm">{owners.label}</Text>
          ) : null}
        </View>

        <PrStatusLine {...status} />
      </View>
    </View>
  );
}
