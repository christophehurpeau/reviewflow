import type { PublicHolidaysCountry } from "@reviewflow/modules";
import Holidays from "date-holidays";

const defaultLanguage = "en";

interface PublicHolidaysPlace {
  country: string;
  region?: string;
}

/** `FR`, or `FR-57` for a region of its own holidays */
const parsePublicHolidays = (publicHolidays: string): PublicHolidaysPlace => {
  const [country = "", region] = publicHolidays.split("-");
  return region ? { country, region } : { country };
};

const createHolidays = ({ country, region }: PublicHolidaysPlace): Holidays =>
  region ? new Holidays(country, region) : new Holidays(country);

/** every country, and its regions having holidays of their own */
export const listPublicHolidaysCountries = (): PublicHolidaysCountry[] => {
  const holidays = new Holidays();
  return Object.entries(holidays.getCountries(defaultLanguage))
    .map(([code, name]) => ({
      code,
      name,
      regions: Object.entries(
        holidays.getStates(code, defaultLanguage) ?? {},
      ).map(([regionCode, regionName]) => ({
        code: regionCode,
        name: regionName,
      })),
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
};

/** date-holidays knows no holiday of an unknown country, and ignores an unknown region */
export const arePublicHolidaysKnown = (publicHolidays: string): boolean => {
  const { country, region } = parsePublicHolidays(publicHolidays);
  const holidays = new Holidays();
  if (!Object.hasOwn(holidays.getCountries(defaultLanguage), country)) {
    return false;
  }
  return (
    region === undefined ||
    Object.hasOwn(holidays.getStates(country, defaultLanguage) ?? {}, region)
  );
};

/** `France`, or `France, Département Moselle` */
export const getPublicHolidaysName = (publicHolidays: string): string => {
  const { country, region } = parsePublicHolidays(publicHolidays);
  const holidays = new Holidays();
  const countryName =
    holidays.getCountries(defaultLanguage)[country] ?? publicHolidays;
  const regionName =
    region && holidays.getStates(country, defaultLanguage)?.[region];
  return regionName ? `${countryName}, ${regionName}` : countryName;
};

export interface CalendarPlace {
  timeZone: string;
  /** ISO: 1 is Monday, 7 Sunday */
  weekend: readonly number[];
}

const defaultPlace: CalendarPlace = { timeZone: "UTC", weekend: [6, 7] };

// `getWeekInfo` is missing from the types of typescript
interface LocaleWithWeekInfo extends Intl.Locale {
  getWeekInfo?: () => { weekend: number[] };
}

const readWeekend = (country: string): readonly number[] => {
  const locale: LocaleWithWeekInfo = new Intl.Locale("und", {
    region: country,
  });
  return locale.getWeekInfo?.().weekend ?? defaultPlace.weekend;
};

/**
 * Where the days start and which are the weekend. A country of several time
 * zones has the first one, its region's when it is chosen.
 */
export const readCalendarPlace = (
  publicHolidays: string | undefined,
): CalendarPlace => {
  if (publicHolidays === undefined) return defaultPlace;
  const place = parsePublicHolidays(publicHolidays);
  return {
    timeZone: createHolidays(place).getTimezones()[0] ?? defaultPlace.timeZone,
    weekend: readWeekend(place.country),
  };
};

export interface DaysOffInterval {
  start: number;
  end: number;
}

export const listPublicHolidays = (
  publicHolidays: string,
  year: number,
): DaysOffInterval[] =>
  createHolidays(parsePublicHolidays(publicHolidays))
    .getHolidays(year)
    .filter(({ type }) => type === "public")
    .map(({ start, end }) => ({ start: start.getTime(), end: end.getTime() }));
