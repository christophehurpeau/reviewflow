const minuteMs = 60 * 1000;
const minutesPerHour = 60;
const hoursPerDay = 24;
const minutesPerDay = hoursPerDay * minutesPerHour;

interface DelayParts {
  count: number;
  unit: string;
  rest: number;
  restUnit: string;
}

const joinParts = ({ count, unit, rest, restUnit }: DelayParts): string =>
  rest === 0 ? `${count}${unit}` : `${count}${unit} ${rest}${restUnit}`;

/** `45m`, `3h 20m`, `2d 4h`: two units at most, the smaller one rounded */
export const formatPrDelay = (delayMs: number): string => {
  const minutes = Math.round(delayMs / minuteMs);
  if (minutes < 1) return "<1m";
  if (minutes < minutesPerHour) return `${minutes}m`;
  if (minutes < minutesPerDay) {
    return joinParts({
      count: Math.floor(minutes / minutesPerHour),
      unit: "h",
      rest: minutes % minutesPerHour,
      restUnit: "m",
    });
  }
  const hours = Math.round(minutes / minutesPerHour);
  return joinParts({
    count: Math.floor(hours / hoursPerDay),
    unit: "d",
    rest: hours % hoursPerDay,
    restUnit: "h",
  });
};
