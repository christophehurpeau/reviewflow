import { createHash } from "node:crypto";

/** the sha git, and so GitHub's contents api, gives a file of this content */
export const computeGitBlobSha = (content: string): string =>
  createHash("sha1")
    .update(`blob ${Buffer.byteLength(content)}\0`)
    .update(content)
    .digest("hex");
