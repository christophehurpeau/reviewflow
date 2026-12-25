/** a parameter written twice in the url reaches a screen as an array */
export type UrlParam = string[] | string | undefined;

export const firstUrlValueOf = (value: UrlParam): string | undefined =>
  (Array.isArray(value) ? value[0] : value) || undefined;

/** each value once, the empty ones left out */
export const allUrlValuesOf = (value: UrlParam): string[] => {
  if (value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.filter(Boolean))];
};
