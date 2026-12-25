/** A picture for an avatar, inlined so the stories read nothing from the network. */
export const portrait = (color: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40"><rect width="40" height="40" fill="${color}"/><circle cx="20" cy="15" r="7" fill="#fff"/><circle cx="20" cy="40" r="14" fill="#fff"/></svg>`,
  )}`;
