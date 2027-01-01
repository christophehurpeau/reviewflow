/** `URL.origin` is "null" for a scheme that is not of the web, like app: */
const getOrigin = (url: string): string | null => {
  const parsed = URL.parse(url);
  return parsed && `${parsed.protocol}//${parsed.host}`;
};

export const isSameOrigin = (url: string, otherUrl: string): boolean => {
  const origin = getOrigin(url);
  return origin !== null && origin === getOrigin(otherUrl);
};
