/**
 * Local-only Seasonal Scenery preferences and per-launch scene rotation. Zero network,
 * geolocation or identity: seasons come from the local calendar, overrides live in localStorage.
 */

import {
  REGULAR_SCENES,
  activeHolidayScenes,
  activeHolidayWindows,
  isHolidayScene,
  isSceneForSeason,
  type SceneId,
} from "./sceneCatalog";

export const WINTER_SCENERY_STORAGE_KEY = "t3code:winter-scenery:enabled";
export const SEASON_OVERRIDE_STORAGE_KEY = "t3code:seasonal-scenery:season-override";
export const HOLIDAY_SPECIALS_STORAGE_KEY = "t3code:seasonal-scenery:holiday-specials";
export const MOTION_STORAGE_KEY = "t3code:seasonal-scenery:motion";
const SCENE_OVERRIDE_KEY_PREFIX = "t3code:seasonal-scenery:scene-override:";
const SESSION_SCENE_KEY_PREFIX = "t3code:seasonal-scenery:session-scene:";
const LAST_SCENE_KEY_PREFIX = "t3code:seasonal-scenery:last-scene:";
const HOLIDAY_SEEN_KEY_PREFIX = "t3code:seasonal-scenery:holiday-seen:";

/** v2.2 winter-only keys, read once as fallbacks so upgrading users keep their choice. */
export const LEGACY_WINTER_VARIATION_OVERRIDE_KEY =
  "t3code:seasonal-scenery:winter-variation-override";
export const LEGACY_WINTER_ROTATION_INDEX_KEY = "t3code:seasonal-scenery:winter-rotation-index";
export const LEGACY_WINTER_SESSION_VARIATION_KEY =
  "t3code:seasonal-scenery:session-winter-variation";
const LEGACY_WINTER_ROTATION = ["cottage", "igloo", "classic"] as const;

export const SEASONS = ["winter", "spring", "summer", "fall"] as const;
export type SeasonId = (typeof SEASONS)[number];
export type SeasonOverride = "auto" | SeasonId;
export type SceneOverride = "auto" | SceneId;
export type SceneOverrides = Readonly<Record<SeasonId, SceneOverride>>;
export type MotionPreference = "system" | "reduced";

export type SeasonalAction = "build-snowman" | "reset-snow";

const DEFAULT_SCENE: Readonly<Record<SeasonId, SceneId>> = {
  winter: "cottage",
  spring: "blossom",
  summer: "beach",
  fall: "leaves",
};

export interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SeasonalSceneryState {
  readonly enabled: boolean;
  readonly seasonOverride: SeasonOverride;
  readonly resolvedSeason: SeasonId;
  readonly autoSeason: SeasonId;
  readonly sceneOverrides: SceneOverrides;
  /** Scene override of the resolved season. */
  readonly sceneOverride: SceneOverride;
  /** Scene drawn for the resolved season (override, else this launch's rotation pick). */
  readonly activeScene: SceneId;
  /** Holiday scenes of the resolved season whose window contains today. */
  readonly activeHolidayScenes: readonly SceneId[];
  readonly holidaySpecials: boolean;
  readonly motion: MotionPreference;
}

export interface SeasonalStoreOptions {
  readonly localStorage?: MinimalStorage | null | undefined;
  readonly sessionStorage?: MinimalStorage | null | undefined;
  readonly now?: (() => Date) | undefined;
  /** Uniform [0, 1) source for rotation picks. */
  readonly random?: (() => number) | undefined;
}

export interface SeasonalSceneryStore {
  getSnapshot(): SeasonalSceneryState;
  setEnabled(next: boolean): void;
  toggle(): boolean;
  setSeasonOverride(next: SeasonOverride): void;
  setSceneOverride(season: SeasonId, next: SceneOverride): void;
  setHolidaySpecials(next: boolean): void;
  setMotionPreference(next: MotionPreference): void;
  refreshAutoSeason(date?: Date): void;
  subscribe(listener: () => void): () => void;
  emitAction(action: SeasonalAction): void;
  subscribeAction(listener: (action: SeasonalAction) => void): () => void;
}

export function sceneOverrideStorageKey(season: SeasonId): string {
  return SCENE_OVERRIDE_KEY_PREFIX + season;
}

export function sessionSceneStorageKey(season: SeasonId): string {
  return SESSION_SCENE_KEY_PREFIX + season;
}

export function lastSceneStorageKey(season: SeasonId): string {
  return LAST_SCENE_KEY_PREFIX + season;
}

/** One marker per holiday window, keyed by the window's start year. */
export function holidaySeenStorageKey(scene: SceneId, windowStartYear: number): string {
  return `${HOLIDAY_SEEN_KEY_PREFIX}${scene}:${windowStartYear}`;
}

export function isSeasonId(value: unknown): value is SeasonId {
  return value === "winter" || value === "spring" || value === "summer" || value === "fall";
}

export function isSeasonOverride(value: unknown): value is SeasonOverride {
  return value === "auto" || isSeasonId(value);
}

export function isSceneOverrideForSeason(season: SeasonId, value: unknown): value is SceneOverride {
  return value === "auto" || isSceneForSeason(season, value);
}

export function isMotionPreference(value: unknown): value is MotionPreference {
  return value === "system" || value === "reduced";
}

/**
 * Resolves the meteorological season strictly from the local calendar month:
 * Dec-Feb (11, 0, 1) -> winter, Mar-May (2, 3, 4) -> spring,
 * Jun-Aug (5, 6, 7) -> summer, Sep-Nov (8, 9, 10) -> fall.
 */
export function resolveSeasonFromLocalDate(date: Date = new Date()): SeasonId {
  const month = date.getMonth();
  if (month === 11 || month === 0 || month === 1) return "winter";
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  return "fall";
}

function safeBrowserLocalStorage(): MinimalStorage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function safeBrowserSessionStorage(): MinimalStorage | null {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function safeGetItem(
  storage: Pick<MinimalStorage, "getItem"> | null | undefined,
  key: string,
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(
  storage: Pick<MinimalStorage, "setItem"> | null | undefined,
  key: string,
  value: string,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function resolveTarget(
  storage: Pick<MinimalStorage, "getItem"> | null | undefined,
): Pick<MinimalStorage, "getItem"> | null {
  return storage !== undefined ? storage : safeBrowserLocalStorage();
}

export function readSeasonalEnabled(storage?: Pick<MinimalStorage, "getItem"> | null): boolean {
  return safeGetItem(resolveTarget(storage), WINTER_SCENERY_STORAGE_KEY) !== "false";
}

export function readSeasonOverride(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): SeasonOverride {
  const raw = safeGetItem(resolveTarget(storage), SEASON_OVERRIDE_STORAGE_KEY);
  return isSeasonOverride(raw) ? raw : "auto";
}

export function readSceneOverride(
  season: SeasonId,
  storage?: Pick<MinimalStorage, "getItem"> | null,
): SceneOverride {
  const target = resolveTarget(storage);
  let raw = safeGetItem(target, sceneOverrideStorageKey(season));
  if (raw === null && season === "winter") {
    raw = safeGetItem(target, LEGACY_WINTER_VARIATION_OVERRIDE_KEY);
  }
  return isSceneOverrideForSeason(season, raw) ? raw : "auto";
}

export function readHolidaySpecialsEnabled(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): boolean {
  return safeGetItem(resolveTarget(storage), HOLIDAY_SPECIALS_STORAGE_KEY) !== "false";
}

export function readMotionPreference(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): MotionPreference {
  const raw = safeGetItem(resolveTarget(storage), MOTION_STORAGE_KEY);
  return isMotionPreference(raw) ? raw : "system";
}

function readLastScene(season: SeasonId, ls: MinimalStorage | null): string | null {
  const raw = safeGetItem(ls, lastSceneStorageKey(season));
  if (raw !== null || season !== "winter") return raw;
  const idx = Number.parseInt(safeGetItem(ls, LEGACY_WINTER_ROTATION_INDEX_KEY) ?? "", 10);
  if (!Number.isFinite(idx)) return null;
  const len = LEGACY_WINTER_ROTATION.length;
  return LEGACY_WINTER_ROTATION[((idx % len) + len) % len] ?? null;
}

function readOverrides(ls: MinimalStorage | null): SceneOverrides {
  return {
    winter: readSceneOverride("winter", ls),
    spring: readSceneOverride("spring", ls),
    summer: readSceneOverride("summer", ls),
    fall: readSceneOverride("fall", ls),
  };
}

export function createSeasonalSceneryStore(options?: SeasonalStoreOptions): SeasonalSceneryStore {
  const getLocal = (): MinimalStorage | null =>
    options?.localStorage !== undefined ? options.localStorage : safeBrowserLocalStorage();
  const getSession = (): MinimalStorage | null =>
    options?.sessionStorage !== undefined ? options.sessionStorage : safeBrowserSessionStorage();
  const getNow = options?.now ?? (() => new Date());
  const random = options?.random ?? Math.random;

  const lsInit = getLocal();
  let enabled = readSeasonalEnabled(lsInit);
  let seasonOverride = readSeasonOverride(lsInit);
  let sceneOverrides = readOverrides(lsInit);
  let holidaySpecials = readHolidaySpecialsEnabled(lsInit);
  let motion = readMotionPreference(lsInit);
  let today = getNow();
  let autoSeason = resolveSeasonFromLocalDate(today);
  const launchPicks = new Map<SeasonId, SceneId>();

  // Rotation pick for one season, made the first time that season is shown in this launch.
  function pickLaunchScene(season: SeasonId): SceneId {
    const ls = getLocal();
    const ss = getSession();
    const holidays = holidaySpecials ? activeHolidayWindows(season, today) : [];
    const eligible: SceneId[] = [...REGULAR_SCENES[season], ...holidays.map((w) => w.scene)];
    const sessionKey = sessionSceneStorageKey(season);

    let pinned = safeGetItem(ss, sessionKey);
    if (pinned === null && season === "winter") {
      pinned = safeGetItem(ss, LEGACY_WINTER_SESSION_VARIATION_KEY);
    }
    const pinnedScene = eligible.find((scene) => scene === pinned);
    if (pinnedScene) {
      safeSetItem(ss, sessionKey, pinnedScene);
      return pinnedScene;
    }

    let chosen: SceneId | undefined;
    for (const w of holidays) {
      const seenKey = holidaySeenStorageKey(w.scene, w.start.getFullYear());
      // Only force the reveal when the marker persists, or it would show every launch.
      if (safeGetItem(ls, seenKey) === null && safeSetItem(ls, seenKey, "1")) {
        chosen = w.scene;
        break;
      }
    }
    if (!chosen) {
      const last = readLastScene(season, ls);
      const pool = eligible.length > 1 ? eligible.filter((scene) => scene !== last) : eligible;
      const r = random();
      const idx = Math.floor(
        (Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999) : 0) * pool.length,
      );
      chosen = pool[idx] ?? DEFAULT_SCENE[season];
    }
    safeSetItem(ls, lastSceneStorageKey(season), chosen);
    safeSetItem(ss, sessionKey, chosen);
    return chosen;
  }

  function activeSceneFor(season: SeasonId): SceneId {
    const override = sceneOverrides[season];
    if (override !== "auto") return override;
    let pick = launchPicks.get(season);
    // Hidden scenery must not advance rotation or spend a holiday reveal.
    if (!pick && !enabled) return DEFAULT_SCENE[season];
    if (!pick) {
      pick = pickLaunchScene(season);
      launchPicks.set(season, pick);
    }
    return pick;
  }

  function buildState(): SeasonalSceneryState {
    const resolvedSeason: SeasonId = seasonOverride === "auto" ? autoSeason : seasonOverride;
    return {
      enabled,
      seasonOverride,
      resolvedSeason,
      autoSeason,
      sceneOverrides,
      sceneOverride: sceneOverrides[resolvedSeason],
      activeScene: activeSceneFor(resolvedSeason),
      activeHolidayScenes: activeHolidayScenes(resolvedSeason, today),
      holidaySpecials,
      motion,
    };
  }

  let snapshot = buildState();
  const listeners = new Set<() => void>();
  const actionListeners = new Set<(action: SeasonalAction) => void>();

  function commit(): void {
    snapshot = buildState();
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // Keep other subscribers synced if one throws.
      }
    }
  }

  return {
    getSnapshot() {
      return snapshot;
    },
    setEnabled(next: boolean) {
      const value = Boolean(next);
      if (value === enabled) return;
      enabled = value;
      safeSetItem(getLocal(), WINTER_SCENERY_STORAGE_KEY, value ? "true" : "false");
      commit();
    },
    toggle() {
      const next = !enabled;
      this.setEnabled(next);
      return next;
    },
    setSeasonOverride(next: SeasonOverride) {
      const value: SeasonOverride = isSeasonOverride(next) ? next : "auto";
      if (value === seasonOverride) return;
      seasonOverride = value;
      safeSetItem(getLocal(), SEASON_OVERRIDE_STORAGE_KEY, value);
      commit();
    },
    setSceneOverride(season: SeasonId, next: SceneOverride) {
      if (!isSeasonId(season) || !isSceneOverrideForSeason(season, next)) return;
      if (sceneOverrides[season] === next) return;
      sceneOverrides = { ...sceneOverrides, [season]: next };
      safeSetItem(getLocal(), sceneOverrideStorageKey(season), next);
      commit();
    },
    setHolidaySpecials(next: boolean) {
      const value = Boolean(next);
      if (value === holidaySpecials) return;
      holidaySpecials = value;
      safeSetItem(getLocal(), HOLIDAY_SPECIALS_STORAGE_KEY, value ? "true" : "false");
      if (!value) {
        for (const [season, pick] of launchPicks) {
          if (isHolidayScene(pick)) launchPicks.delete(season);
        }
      }
      commit();
    },
    setMotionPreference(next: MotionPreference) {
      const value: MotionPreference = isMotionPreference(next) ? next : "system";
      if (value === motion) return;
      motion = value;
      safeSetItem(getLocal(), MOTION_STORAGE_KEY, value);
      commit();
    },
    refreshAutoSeason(date?: Date) {
      const next = date ?? getNow();
      if (next.toDateString() === today.toDateString()) return;
      today = next;
      autoSeason = resolveSeasonFromLocalDate(next);
      commit();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emitAction(action: SeasonalAction) {
      for (const listener of actionListeners) {
        try {
          listener(action);
        } catch {
          // Keep other action listeners running if one throws.
        }
      }
    },
    subscribeAction(listener: (action: SeasonalAction) => void) {
      actionListeners.add(listener);
      return () => {
        actionListeners.delete(listener);
      };
    },
  };
}

const defaultStore = createSeasonalSceneryStore();

export function getSeasonalScenerySnapshot(): SeasonalSceneryState {
  return defaultStore.getSnapshot();
}

export function subscribeSeasonalScenery(listener: () => void): () => void {
  return defaultStore.subscribe(listener);
}

export function setSeasonalEnabled(next: boolean): void {
  defaultStore.setEnabled(next);
}

export function toggleSeasonalEnabled(): boolean {
  return defaultStore.toggle();
}

export function setSeasonOverride(next: SeasonOverride): void {
  defaultStore.setSeasonOverride(next);
}

export function setSceneOverride(season: SeasonId, next: SceneOverride): void {
  defaultStore.setSceneOverride(season, next);
}

export function setHolidaySpecialsEnabled(next: boolean): void {
  defaultStore.setHolidaySpecials(next);
}

export function setMotionPreference(next: MotionPreference): void {
  defaultStore.setMotionPreference(next);
}

export function refreshAutoSeason(date?: Date): void {
  defaultStore.refreshAutoSeason(date);
}

export function emitSeasonalAction(action: SeasonalAction): void {
  defaultStore.emitAction(action);
}

export function subscribeSeasonalAction(listener: (action: SeasonalAction) => void): () => void {
  return defaultStore.subscribeAction(listener);
}
