import { describe, expect, it } from "vitest";
import { isPublicHolidaysFormat } from "@reviewflow/modules";
import {
  arePublicHolidaysKnown,
  getPublicHolidaysName,
  listPublicHolidaysCountries,
} from "./publicHolidays.ts";

describe("arePublicHolidaysKnown", () => {
  it.each(["FR", "FR-57", "GB-ENG", "US-CA"])("knows %s", (code) => {
    expect(arePublicHolidaysKnown(code)).toBe(true);
  });

  it.each(["ZZ", "FR-ZZ", "constructor", "FR-constructor"])(
    "does not know %s",
    (code) => {
      expect(arePublicHolidaysKnown(code)).toBe(false);
    },
  );
});

describe("getPublicHolidaysName", () => {
  it.each([
    ["FR", "France"],
    ["FR-57", "France, Département Moselle"],
    ["ZZ", "ZZ"],
  ])("names %s %s", (code, name) => {
    expect(getPublicHolidaysName(code)).toBe(name);
  });
});

describe("listPublicHolidaysCountries", () => {
  const countries = listPublicHolidaysCountries();

  it("names the countries in English, with their regions", () => {
    const germany = countries.find(({ code }) => code === "DE");
    expect(germany?.name).toBe("Germany");
    expect(germany?.regions.map(({ code }) => code)).toContain("BY");
  });

  it("only offers codes the option accepts", () => {
    const codes = countries.flatMap(({ code, regions }) => [
      code,
      ...regions.map((region) => `${code}-${region.code}`),
    ]);
    expect(codes.filter((code) => !isPublicHolidaysFormat(code))).toEqual([]);
  });
});
