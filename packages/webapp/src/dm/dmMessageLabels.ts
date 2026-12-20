import type { MessageCategory } from "@reviewflow/modules";
import { optionDocs } from "#/sections/account-options/optionDescriptions.ts";

export const dmMessageLabels: Record<MessageCategory, string> =
  optionDocs.messageCategories;

export const dmMessageCategories = Object.keys(
  dmMessageLabels,
) as MessageCategory[];
