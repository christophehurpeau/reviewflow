/**
 * A date git prints, in UTC. A commit may carry any date, up to a year
 * JavaScript cannot read: it is then the epoch, so that one commit does not
 * fail the read of the others.
 */
export const toIsoDate = (value: string): string => {
  const date = new Date(value);
  return (Number.isNaN(date.getTime()) ? new Date(0) : date).toISOString();
};
