/** A link of the account's options holds any url, of any scheme. */
export const isWebUrl = (value: string): boolean => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};
