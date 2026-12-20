import type { Config } from "./types.ts";

const config: Config<"devs"> = {
  prDefaultOptions: {
    autoMerge: false,
    autoMergeWithSkipCi: false,
    deleteAfterMerge: true,
  },
  parsePR: {
    title: [
      {
        excludeRepositoryNames: ["elax-dagster", "cowork-plugins"],
        regExp: /\s([A-Z][\dA-Z]+-(\d+)|\[no (ticket|issue)\])$/,
        status: "notion-ticket",
        createStatusInfo: (match, prInfo, isPrFromBot, repositoryName) => {
          if (match) {
            const ticket = match[1];
            if (ticket === "[no ticket]" || ticket === "[no issue]") {
              return {
                type: "success",
                title: "✓ No ticket",
                summary: "",
              };
            }

            const url = `https://www.notion.so/elaxenergie/${ticket}`;
            return {
              type: "success",
              inBody: true,
              title: `✓ Notion ticket: ${ticket}`,
              summary: `[${ticket}](${url})`,
              url,
            };
          }

          if (isPrFromBot) {
            return {
              type: "success",
              title: "Title does not have Notion ticket but PR created by bot",
              summary: "",
            };
          }

          if (repositoryName === "elax-dagster") {
            return {
              type: "success",
              title: "Title does not have Notion ticket.",
              summary: "",
            };
          }

          return {
            type: "failure",
            title: "Title does not have Notion ticket",
            summary: "The PR title should end with GEN-0000, or [no ticket]",
          };
        },
      },
    ],
  },
  teams: {
    devs: { githubTeamName: "devs" },
  },
};

export default config;
