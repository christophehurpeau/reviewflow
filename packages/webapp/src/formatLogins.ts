/** `a`, `a and b`, `a, b and c` */
export const formatLogins = (logins: readonly string[]): string => {
  const last = logins.at(-1) ?? "";
  return logins.length < 2
    ? last
    : `${logins.slice(0, -1).join(", ")} and ${last}`;
};
