/**
 * GitHub serves the images of a body through camo, its image proxy, so the
 * host of an image a stranger put in a pull request never learns who read it
 * nor when. A camo url is signed with GitHub's key: it cannot be built, only
 * read from the html GitHub renders (`bodyHTML`), where each proxied `<img>`
 * keeps the url the markdown wrote in `data-canonical-src`.
 *
 * An attachment of a private repository is not proxied: its own url answers
 * 404 without a github.com session, and the html carries a signed one instead,
 * valid for 5 minutes, with nothing naming the url the markdown wrote. The
 * attachment's id, which both carry, is what pairs them. Whoever keeps a read
 * must read again before the signature expires.
 */

const imgTag = /<img\b[^>]*>/gi;

const signedAttachment =
  /^https:\/\/private-user-images\.githubusercontent\.com\/\d+\/\d+-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.\w+\?/i;

/** The url the markdown wrote for the attachment `src` is a signed url of, null for any other. */
const attachmentUrlOf = (src: string): string | null => {
  const id = signedAttachment.exec(src)?.[1];
  return id === undefined
    ? null
    : `https://github.com/user-attachments/assets/${id}`;
};

const decodeAttribute = (value: string): string =>
  value
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

const attribute = (tag: string, name: string): string | null => {
  const match = new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag);
  return match?.[1] === undefined ? null : decodeAttribute(match[1]);
};

/** The url each image of `html` was written with, to the one GitHub serves it from. */
export const imageProxiesOf = (
  html: string | null | undefined,
): Record<string, string> => {
  const proxies: Record<string, string> = {};
  for (const [tag] of (html ?? "").matchAll(imgTag)) {
    const src = attribute(tag, "src");
    if (src === null) continue;
    const written =
      attribute(tag, "data-canonical-src") ?? attachmentUrlOf(src);
    if (written !== null && src !== written) proxies[written] = src;
  }
  return proxies;
};

/** Every body's proxies of one part, merged. */
export const mergeImageProxies = (
  htmls: readonly (string | null | undefined)[],
): Record<string, string> =>
  Object.assign({}, ...htmls.map(imageProxiesOf)) as Record<string, string>;
