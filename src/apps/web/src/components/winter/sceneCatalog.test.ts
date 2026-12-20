import { describe, expect, it } from "vite-plus/test";

import {
  HOLIDAY_SCENES,
  REGULAR_SCENES,
  activeHolidayScenes,
  easterSunday,
  fourthThursdayOfNovember,
  holidayWindowFor,
  isSceneForSeason,
} from "./sceneCatalog";
import { SEASONS } from "./seasonalStore";

const day = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe("sceneCatalog", () => {
  it("keeps every season's scene ids unique and owned by that season only", () => {
    const all = SEASONS.flatMap((s) => [...REGULAR_SCENES[s], ...HOLIDAY_SCENES[s]]);
    expect(new Set(all).size).toBe(all.length);
    for (const season of SEASONS) {
      for (const scene of all) {
        const own = [...REGULAR_SCENES[season], ...HOLIDAY_SCENES[season]].some((s) => s === scene);
        expect(isSceneForSeason(season, scene)).toBe(own);
      }
    }
  });

  it("computes Easter and US Thanksgiving dates", () => {
    expect(easterSunday(2027)).toEqual([2, 28]);
    expect(easterSunday(2028)).toEqual([3, 16]);
    expect(fourthThursdayOfNovember(2026)).toBe(26);
    expect(fourthThursdayOfNovember(2027)).toBe(25);
  });

  it("activates holiday windows on their local calendar days", () => {
    expect(activeHolidayScenes("spring", day(2027, 3, 28))).toContain("easter");
    expect(activeHolidayScenes("spring", day(2028, 4, 16))).toContain("easter");
    expect(activeHolidayScenes("spring", day(2028, 4, 20))).not.toContain("easter");
    expect(activeHolidayScenes("fall", day(2026, 11, 26))).toContain("harvest");
    expect(activeHolidayScenes("fall", day(2027, 11, 25))).toContain("harvest");
    expect(activeHolidayScenes("winter", day(2027, 2, 6))).toContain("lunar-new-year");
    expect(activeHolidayScenes("winter", day(2026, 12, 19))).toEqual(["holiday-lights"]);
    expect(activeHolidayScenes("winter", day(2026, 12, 11))).toEqual([]);
    // Holidays only surface for their own season.
    expect(activeHolidayScenes("fall", day(2026, 12, 19))).toEqual([]);
  });

  it("carries the new-year window across Dec 31 -> Jan 1 at both day edges", () => {
    expect(activeHolidayScenes("winter", day(2026, 12, 30, 23))).toEqual(["holiday-lights"]);
    expect(activeHolidayScenes("winter", day(2026, 12, 31, 0))).toEqual(["new-year"]);
    expect(activeHolidayScenes("winter", day(2027, 1, 1, 23))).toEqual(["new-year"]);
    expect(activeHolidayScenes("winter", day(2027, 1, 2, 0))).toEqual([]);
  });

  it("finds the current or next window for menu date hints", () => {
    const current = holidayWindowFor("holiday-lights", day(2026, 12, 19));
    expect(current?.start).toEqual(new Date(2026, 11, 12));
    expect(current?.end).toEqual(new Date(2026, 11, 30));

    const lunar = holidayWindowFor("lunar-new-year", day(2026, 12, 19));
    expect(lunar?.start).toEqual(new Date(2027, 1, 4));

    const nextEaster = holidayWindowFor("easter", day(2027, 4, 1));
    expect(nextEaster?.start).toEqual(new Date(2028, 3, 9));
  });
});
