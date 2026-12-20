import type { LabelRole } from "@reviewflow/modules";
import { optionDocs } from "./optionDescriptions.ts";

export const labelRoleTitle = (role: LabelRole): string =>
  optionDocs.labelRoles[role].title;

export const labelRoleDescription = (role: LabelRole): string =>
  optionDocs.labelRoles[role].description;
