export interface StatusInfo {
  type: "failure" | "pending" | "success";
  inBody?: true;
  url?: string;
  title: string;
  summary: string;
  details?: string;
}

interface PrInfo {
  title: string;
}

export interface ParsePRRule {
  bot?: false;
  regExp: RegExp;
  status?: string;
  createStatusInfo: (
    match: RegExpMatchArray | null,
    prInfo: PrInfo,
    isPrFromBot: boolean,
    repositoryName: string,
  ) => StatusInfo | null;
}

export interface ParsePR {
  title?: ParsePRRule[];
  body?: ParsePRRule[];
  head?: ParsePRRule[];
  base?: ParsePRRule[];
}
