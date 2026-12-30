import type { PullRequestImageProxies } from "@reviewflow/sdk";
import { createContext, use } from "react";

/**
 * Where GitHub serves the images of the pull request's bodies, by the url each
 * body wrote: its proxy, so an image's host never learns who read the pull
 * request nor when, or the signed url of a private repository's attachment.
 */
export const GithubImagesContext = createContext<PullRequestImageProxies>({});

const githubHost = /(?:^|\.)(?:github\.com|githubusercontent\.com)$/;

/**
 * Where to load an image from: the url GitHub serves it from, or the image
 * itself when GitHub hosts it (a public attachment); null for any other host,
 * whose image is linked rather than loaded.
 */
export const imageSourceOf = (
  src: string,
  proxies: PullRequestImageProxies,
): string | null => {
  const proxied = proxies[src];
  if (proxied !== undefined) return proxied;
  try {
    const { protocol, hostname } = new URL(src);
    return protocol === "https:" && githubHost.test(hostname) ? src : null;
  } catch {
    return null;
  }
};

export const useGithubImages = (): PullRequestImageProxies =>
  use(GithubImagesContext);
