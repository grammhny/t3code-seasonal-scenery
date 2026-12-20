/**
 * Scene catalog for Seasonal Scenery: the named illustrated scenes of every season and
 * the date-windowed holiday specials. Pure data + local-calendar math, no DOM, no network.
 */

import type { SeasonId } from "./seasonalStore";

export const WINTER_SCENES = ["cottage", "igloo", "classic", "pines", "pond"] as const;
export const WINTER_HOLIDAY_SCENES = [
  "holiday-lights",
  "new-year",
  "lunar-new-year",
  "valentines",
] as const;
export const SPRING_SCENES = ["blossom", "tulips", "showers"] as const;
export const SPRING_HOLIDAY_SCENES = ["st-patricks", "easter"] as const;
export const SUMMER_SCENES = ["beach", "sandcastle", "tidepool"] as const;
export const SUMMER_HOLIDAY_SCENES = ["midsummer", "fireworks"] as const;
export const FALL_SCENES = ["leaves", "orchard", "woodland"] as const;
export const FALL_HOLIDAY_SCENES = ["halloween", "harvest"] as const;

export type WinterSceneId = (typeof WINTER_SCENES)[number] | (typeof WINTER_HOLIDAY_SCENES)[number];
export type SpringSceneId = (typeof SPRING_SCENES)[number] | (typeof SPRING_HOLIDAY_SCENES)[number];
export type SummerSceneId = (typeof SUMMER_SCENES)[number] | (typeof SUMMER_HOLIDAY_SCENES)[number];
export type FallSceneId = (typeof FALL_SCENES)[number] | (typeof FALL_HOLIDAY_SCENES)[number];
export type SceneId = WinterSceneId | SpringSceneId | SummerSceneId | FallSceneId;

export interface SceneIdBySeason {
  readonly winter: WinterSceneId;
  readonly spring: SpringSceneId;
  readonly summer: SummerSceneId;
  readonly fall: FallSceneId;
}

/** Everyday scenes eligible for "Rotate each launch" in each season (first = default). */
export const REGULAR_SCENES: { readonly [S in SeasonId]: readonly SceneIdBySeason[S][] } = {
  winter: WINTER_SCENES,
  spring: SPRING_SCENES,
  summer: SUMMER_SCENES,
  fall: FALL_SCENES,
};

export const HOLIDAY_SCENES: { readonly [S in SeasonId]: readonly SceneIdBySeason[S][] } = {
  winter: WINTER_HOLIDAY_SCENES,
  spring: SPRING_HOLIDAY_SCENES,
  summer: SUMMER_HOLIDAY_SCENES,
  fall: FALL_HOLIDAY_SCENES,
};

export function scenesForSeason<S extends SeasonId>(season: S): readonly SceneIdBySeason[S][] {
  const all: readonly SceneId[] = [...REGULAR_SCENES[season], ...HOLIDAY_SCENES[season]];
  return all as readonly SceneIdBySeason[S][];
}

export function isSceneForSeason<S extends SeasonId>(
  season: S,
  value: unknown,
): value is SceneIdBySeason[S] {
  return (scenesForSeason(season) as readonly unknown[]).includes(value);
}

export function isHolidayScene(value: unknown): boolean {
  return Object.values(HOLIDAY_SCENES).some((list) => (list as readonly unknown[]).includes(value));
}

/** Local-midnight day number, so windows compare whole calendar days in local time. */
function dayNumber(year: number, month0: number, day: number): number {
  return Math.round(new Date(year, month0, day).getTime() / 86_400_000);
}

/** Anonymous Gregorian Computus: Easter Sunday as [month0, day]. */
export function easterSunday(year: number): readonly [number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month - 1, day];
}

/** Fourth Thursday of November (US Thanksgiving) as a day-of-month. */
export function fourthThursdayOfNovember(year: number): number {
  const firstDow = new Date(year, 10, 1).getDay();
  const firstThursday = 1 + ((4 - firstDow + 7) % 7);
  return firstThursday + 21;
}

/** Lunar New Year dates (month0, day) for the years this release can reasonably be used in. */
const LUNAR_NEW_YEAR: Readonly<Record<number, readonly [number, number]>> = {
  2026: [1, 17],
  2027: [1, 6],
  2028: [0, 26],
  2029: [1, 13],
  2030: [1, 3],
  2031: [0, 23],
  2032: [1, 11],
};

export interface HolidayWindow {
  readonly scene: SceneId;
  readonly season: SeasonId;
  /** Inclusive local-day range. */
  readonly start: Date;
  readonly end: Date;
}

/** Every holiday window that could contain `date` (checks the neighbouring years too). */
export function holidayWindowsAround(date: Date): HolidayWindow[] {
  const out: HolidayWindow[] = [];
  const y0 = date.getFullYear();
  for (const year of [y0 - 1, y0, y0 + 1]) {
    const push = (
      scene: SceneId,
      season: SeasonId,
      sm: number,
      sd: number,
      em: number,
      ed: number,
      endYear = year,
    ): void => {
      out.push({ scene, season, start: new Date(year, sm, sd), end: new Date(endYear, em, ed) });
    };
    push("holiday-lights", "winter", 11, 12, 11, 30);
    push("new-year", "winter", 11, 31, 0, 1, year + 1);
    push("valentines", "winter", 1, 11, 1, 14);
    const lny = LUNAR_NEW_YEAR[year];
    if (lny) push("lunar-new-year", "winter", lny[0], lny[1] - 2, lny[0], lny[1] + 6);
    push("st-patricks", "spring", 2, 14, 2, 17);
    const [em, ed] = easterSunday(year);
    push("easter", "spring", em, ed - 7, em, ed + 1);
    push("midsummer", "summer", 5, 19, 5, 24);
    push("fireworks", "summer", 6, 1, 6, 5);
    push("halloween", "fall", 9, 24, 9, 31);
    const tg = fourthThursdayOfNovember(year);
    push("harvest", "fall", 10, tg - 4, 10, tg + 1);
  }
  return out;
}

function dayOf(date: Date): number {
  return dayNumber(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Holiday windows containing the local calendar day of `date`, for one season. */
export function activeHolidayWindows(season: SeasonId, date: Date): HolidayWindow[] {
  const today = dayOf(date);
  const out: HolidayWindow[] = [];
  for (const w of holidayWindowsAround(date)) {
    if (w.season !== season) continue;
    if (today < dayOf(w.start) || today > dayOf(w.end)) continue;
    if (!out.some((o) => o.scene === w.scene)) out.push(w);
  }
  return out;
}

/** Holiday scenes whose window contains the local calendar day of `date`, for one season. */
export function activeHolidayScenes(season: SeasonId, date: Date): SceneId[] {
  return activeHolidayWindows(season, date).map((w) => w.scene);
}

/** The window of `scene` that contains `date`, else the next upcoming one (for menu date hints). */
export function holidayWindowFor(scene: SceneId, date: Date): HolidayWindow | null {
  const today = dayOf(date);
  let best: HolidayWindow | null = null;
  for (const w of holidayWindowsAround(date)) {
    if (w.scene !== scene || dayOf(w.end) < today) continue;
    if (!best || w.start.getTime() < best.start.getTime()) best = w;
  }
  return best;
}
