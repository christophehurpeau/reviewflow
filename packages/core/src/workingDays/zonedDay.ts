const secondMs = 1000;

const formattersByTimeZone = new Map<string, Intl.DateTimeFormat>();

const getFormatter = (timeZone: string): Intl.DateTimeFormat => {
  const known = formattersByTimeZone.get(timeZone);
  if (known) return known;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  formattersByTimeZone.set(timeZone, formatter);
  return formatter;
};

/** what the clocks of the zone show at `instant`, minus UTC; `instant` in whole seconds */
const getOffsetMs = (instant: number, timeZone: string): number => {
  const parts = Object.fromEntries(
    getFormatter(timeZone)
      .formatToParts(instant)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return (
    Date.UTC(
      parts.year!,
      parts.month! - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    ) - instant
  );
};

/** when the day `dayStart` stands for, a UTC midnight, starts in the zone */
export const toZonedDayStart = (dayStart: Date, timeZone: string): Date => {
  const local = Math.floor(dayStart.getTime() / secondMs) * secondMs;
  const guess = local - getOffsetMs(local, timeZone);
  // the offset at the guess is the right one when the clocks changed in between
  return new Date(local - getOffsetMs(guess, timeZone));
};
