import { statSync } from "node:fs";
import { basename } from "node:path";
import type { Gh } from "./gh.ts";
import { hashFile } from "./prepareFiles.ts";
import type { Release, ReleaseAsset } from "./releases.ts";

interface SimulatedRelease extends Release {
  assets: ReleaseAsset[];
}

const notFound = (): Error => new Error("gh: Not Found (HTTP 404)");

/**
 * A `gh` which reads the releases through `readGh` and keeps what it is asked
 * to write in memory, for the dry run and the tests.
 */
export const simulateGh = (
  readGh: Gh,
): { gh: Gh; readAssets: (tag: string) => ReleaseAsset[] } => {
  const releases = new Map<string, SimulatedRelease | null>();
  let lastId = 0;
  const createId = (): number => {
    lastId -= 1;
    return lastId;
  };

  const readRelease = async (
    path: string,
    tag: string,
  ): Promise<SimulatedRelease> => {
    if (!releases.has(tag)) {
      let release: SimulatedRelease | null = null;
      try {
        const { id, name } = JSON.parse(await readGh(["api", path])) as Release;
        const assetsPath = path.replace(
          /tags\/.*$/,
          `${id}/assets?per_page=100`,
        );
        const pages = await readGh([
          "api",
          "--paginate",
          "--slurp",
          assetsPath,
        ]);
        release = {
          id,
          name,
          assets: (JSON.parse(pages) as ReleaseAsset[][]).flat(),
        };
      } catch (error) {
        if (!String(error).includes("HTTP 404")) throw error;
      }
      releases.set(tag, release);
    }
    const release = releases.get(tag);
    if (!release) throw notFound();
    return release;
  };

  const findRelease = (
    predicate: (release: SimulatedRelease) => boolean,
  ): SimulatedRelease => {
    const release = [...releases.values()].find(
      (candidate) => candidate && predicate(candidate),
    );
    if (!release) throw notFound();
    return release;
  };

  const write = (method: string, path: string, fields: string[]): string => {
    const [kind, id] = path.split("/").slice(-2) as [string, string];
    const name = fields
      .find((field) => field.startsWith("name="))
      ?.slice("name=".length);
    if (method === "POST" && path.endsWith("/git/refs")) {
      return "";
    }
    if (kind === "assets") {
      const isAsset = (asset: ReleaseAsset): boolean => asset.id === Number(id);
      const { assets } = findRelease((release) => release.assets.some(isAsset));
      const index = assets.findIndex(isAsset);
      if (method === "DELETE") {
        assets.splice(index, 1);
        return "";
      }
      if (method === "PATCH" && name) {
        if (assets.some((asset) => asset.name === name)) {
          throw new Error("gh: Validation Failed (HTTP 422) already_exists");
        }
        assets[index] = { ...assets[index]!, name };
        return "";
      }
    }
    if (kind === "releases" && method === "PATCH" && name) {
      findRelease((release) => release.id === Number(id)).name = name;
      return "";
    }
    throw new Error(`Not simulated: ${method} ${path}`);
  };

  const gh: Gh = async (args) => {
    const [command, action, tag] = args as [string, string, string];
    if (command === "release" && action === "create") {
      const name = args[args.indexOf("--title") + 1] ?? "";
      releases.set(tag, { id: createId(), name, assets: [] });
      return "";
    }
    if (command === "release" && action === "upload") {
      const release = releases.get(tag);
      if (!release) throw notFound();
      for (const path of args.slice(3, args.indexOf("--repo"))) {
        const name = basename(path);
        if (release.assets.some((asset) => asset.name === name)) {
          throw new Error(`asset under the same name already exists: ${name}`);
        }
        if (statSync(path).size === 0) throw new Error(`${name} is empty`);
        release.assets.push({
          id: createId(),
          name,
          state: "uploaded",
          digest: `sha256:${await hashFile(path, "sha256", "hex")}`,
        });
      }
      return "";
    }
    if (command === "api" && action === "--method") {
      return write(tag, args[3] ?? "", args.slice(4));
    }
    const path = args.at(-1) ?? "";
    const releaseTag = /\/releases\/tags\/([^/]+)$/.exec(path)?.[1];
    if (releaseTag) return JSON.stringify(await readRelease(path, releaseTag));
    const releaseId = /\/releases\/(-?\d+)\/assets\?/.exec(path)?.[1];
    if (releaseId) {
      return JSON.stringify([
        findRelease((release) => release.id === Number(releaseId)).assets,
      ]);
    }
    return readGh(args);
  };

  return { gh, readAssets: (tag) => releases.get(tag)?.assets ?? [] };
};
