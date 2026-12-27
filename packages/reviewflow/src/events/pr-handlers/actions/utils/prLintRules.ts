import type { ParsePR, ParsePRRule, StatusInfo } from "@reviewflow/core";
import type { AccountOptions, TitleTicket } from "@reviewflow/modules";
import { matchesAnyNamePattern } from "@reviewflow/modules";

const escapeRegExp = (text: string): string =>
  text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

/** letters, a dash, digits: `GEN-123` */
const TICKET_KEY = String.raw`[A-Z][\dA-Z]+-\d+`;

const ticketLinkOf = (ticket: TitleTicket, key: string): string | undefined =>
  ticket.links
    .find(({ keyPrefix }) => key.startsWith(keyPrefix))
    ?.url.replaceAll("{key}", key);

const createTitleTicketRule = (ticket: TitleTicket): ParsePRRule => {
  const markers = ticket.noTicketMarkers.map(escapeRegExp);
  const ticketName = `${ticket.toolName} ${ticket.noun}`;
  return {
    regExp: new RegExp(String.raw`\s(${[TICKET_KEY, ...markers].join("|")})$`),
    status: ticket.statusName,
    createStatusInfo: (match, prInfo, isPrFromBot, repositoryName) => {
      // a status still, which a branch protection may require
      if (matchesAnyNamePattern(ticket.excludedRepositories, repositoryName)) {
        return {
          type: "success",
          title: `No ${ticketName} required in this repository`,
          summary: "",
        };
      }
      const key = match?.[1];
      if (key !== undefined && ticket.noTicketMarkers.includes(key)) {
        return { type: "success", title: `✓ No ${ticket.noun}`, summary: "" };
      }
      if (key !== undefined) {
        const url = ticketLinkOf(ticket, key);
        return {
          type: "success",
          inBody: true,
          title: `✓ ${ticketName}: ${key}`,
          summary: url ? `[${key}](${url})` : key,
          ...(url && { url }),
        };
      }
      if (isPrFromBot) {
        return {
          type: "success",
          title: `Title does not have ${ticketName} but PR created by bot`,
          summary: "",
        };
      }
      return {
        type: "failure",
        title: `Title does not have ${ticketName}`,
        summary: `The PR title should end with ${[ticket.exampleKey, ...ticket.noTicketMarkers].join(", or ")}`,
      };
    },
  };
};

const HEADINGS_AND_COMMENTS = [
  /^[\t ]*#+(?:[\t ].*)?$/gm,
  /<!--.*?-->|<!--[\s\S]*$/gs,
] as const;

const descriptionRule: ParsePRRule = {
  bot: false,
  regExp: /^(.*)$/s,
  createStatusInfo: (match) => {
    const description = match?.[1];
    if (!description?.trim()) {
      return {
        type: "failure",
        title: "Body is empty",
        summary: "The PR body should not be empty",
      };
    }
    let meaningful = description;
    for (const pattern of HEADINGS_AND_COMMENTS) {
      meaningful = meaningful.replace(pattern, "");
    }
    if (!meaningful.trim()) {
      return {
        type: "failure",
        title: "Body has no meaningful content",
        summary: "The PR body should not contains only titles and comments",
      };
    }
    return null;
  },
};

/** the branch name of a title, as `type/scope/subject` */
const idealBranchNameOf = (title: string, ticket?: TitleTicket): string => {
  let withoutMarker = title;
  for (const marker of ticket?.noTicketMarkers ?? []) {
    if (withoutMarker.endsWith(marker)) {
      withoutMarker = withoutMarker.slice(0, -marker.length).trimEnd();
    }
  }
  return withoutMarker
    .replaceAll(/\s*(?:\(|\):|:)\s*/g, "/")
    .replaceAll(/[\s,_-]+/g, "-");
};

const createBranchNameRule = (ticket?: TitleTicket): ParsePRRule => ({
  bot: false,
  regExp:
    /^(?<revert>revert-\d+-)?(?<type>build|chore|ci|docs|feat|fix|perf|refactor|style|test)(?<scope>\/[a-z-]+)?\/(?<breaking>!)?(?<subject>.*)$/,
  status: "branch-name",
  createStatusInfo: (match, { title }): StatusInfo => {
    const idealBranchName = idealBranchNameOf(title, ticket);
    if (!match) {
      return {
        type: "success",
        title: `⚠️ Suggested branch name: "${idealBranchName}"`,
        summary: "",
      };
    }
    if (match[0] === idealBranchName) {
      return {
        type: "success",
        title: "✓ The branch name matches PR title",
        summary: "",
      };
    }
    return {
      type: "success",
      title: "✓ The branch name is valid",
      summary: "",
    };
  },
});

const createBaseBranchRule = ({
  patterns,
  helpUrl,
}: NonNullable<AccountOptions["allowedBaseBranches"]>): ParsePRRule => ({
  regExp: /^(.*)$/,
  createStatusInfo: (match) => {
    if (match && matchesAnyNamePattern(patterns, match[1] ?? "")) return null;
    return {
      type: "failure",
      title: `PR to branches other than ${patterns.join(", ")} is not recommended`,
      summary: "",
      ...(helpUrl && { url: helpUrl }),
    };
  },
});

/** the rules the lint of a pull request applies, from the account's options */
export const createPrLintRules = (
  options: Pick<
    AccountOptions,
    | "allowedBaseBranches"
    | "requireDescription"
    | "suggestBranchName"
    | "titleTicket"
  >,
): ParsePR => ({
  title: options.titleTicket
    ? [createTitleTicketRule(options.titleTicket)]
    : [],
  body: options.requireDescription ? [descriptionRule] : [],
  head: options.suggestBranchName
    ? [createBranchNameRule(options.titleTicket)]
    : [],
  base: options.allowedBaseBranches
    ? [createBaseBranchRule(options.allowedBaseBranches)]
    : [],
});
