import type { FeedMessageCategory, MessageCategory } from "@reviewflow/modules";
import { optionDocs } from "#/sections/account-options/optionDescriptions.ts";

export const dmMessageLabels: Record<MessageCategory, string> =
  optionDocs.messageCategories;

export const dmMessageCategories = Object.keys(
  dmMessageLabels,
) as MessageCategory[];

/** what a category covers in the webapp's notifications, less than on slack so far */
export const feedMessageLabels: Record<FeedMessageCategory, string> = {
  "pr-review": "Your review is requested",
};
