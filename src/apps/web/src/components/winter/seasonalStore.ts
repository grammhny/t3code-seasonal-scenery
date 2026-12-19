/**
 * Local-only preference and seasonal rotation store for Seasonal Scenery v2.
 *
 * Strictly zero network calls, zero geolocation, and zero identity collection:
 * - Auto-season is resolved strictly from the local calendar month (`Date.getMonth()`).
 * - Winter variations rotate once per launch/session (`cottage` -> `igloo` -> `classic`),
 *   pinned in `sessionStorage` for the duration of the session so route/thread navigation
 *   never causes flicker or re-rotation.
 * - All user overrides persist strictly in `localStorage`.
 */

export const WINTER_SCENERY_STORAGE_KEY = "t3code:winter-scenery:enabled";
export const SEASON_OVERRIDE_STORAGE_KEY = "t3code:seasonal-scenery:season-override";
export const WINTER_VARIATION_OVERRIDE_KEY = "t3code:seasonal-scenery:winter-variation-override";
export const WINTER_ROTATION_INDEX_STORAGE_KEY = "t3code:seasonal-scenery:winter-rotation-index";
export const WINTER_SESSION_VARIATION_KEY = "t3code:seasonal-scenery:session-winter-variation";

export const SEASONS = ["winter", "spring", "summer", "fall"] as const;
export type SeasonId = (typeof SEASONS)[number];
export type SeasonOverride = "auto" | SeasonId;

export const WINTER_VARIATIONS = ["cottage", "igloo", "classic"] as const;
export type WinterVariation = (typeof WINTER_VARIATIONS)[number];
export type WinterVariationOverride = "auto" | WinterVariation;

export type SeasonalAction = "build-snowman" | "reset-snow";

export interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SeasonalSceneryState {
  readonly enabled: boolean;
  readonly seasonOverride: SeasonOverride;
  readonly resolvedSeason: SeasonId;
  readonly autoSeason: SeasonId;
  readonly winterVariationOverride: WinterVariationOverride;
  readonly sessionWinterVariation: WinterVariation;
  readonly activeWinterVariation: WinterVariation;
}

export interface SeasonalStoreOptions {
  readonly localStorage?: MinimalStorage | null | undefined;
  readonly sessionStorage?: MinimalStorage | null | undefined;
  readonly now?: (() => Date) | undefined;
}

export interface SeasonalSceneryStore {
  getSnapshot(): SeasonalSceneryState;
  setEnabled(next: boolean): void;
  toggle(): boolean;
  setSeasonOverride(next: SeasonOverride): void;
  setWinterVariationOverride(next: WinterVariationOverride): void;
  refreshAutoSeason(date?: Date): void;
  subscribe(listener: () => void): () => void;
  emitAction(action: SeasonalAction): void;
  subscribeAction(listener: (action: SeasonalAction) => void): () => void;
}

export function isSeasonId(value: unknown): value is SeasonId {
  return value === "winter" || value === "spring" || value === "summer" || value === "fall";
}

export function isSeasonOverride(value: unknown): value is SeasonOverride {
  return value === "auto" || isSeasonId(value);
}

export function isWinterVariation(value: unknown): value is WinterVariation {
  return value === "cottage" || value === "igloo" || value === "classic";
}

export function isWinterVariationOverride(value: unknown): value is WinterVariationOverride {
  return value === "auto" || isWinterVariation(value);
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
): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function readSeasonalEnabled(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): boolean {
  const target = storage !== undefined ? storage : safeBrowserLocalStorage();
  const raw = safeGetItem(target, WINTER_SCENERY_STORAGE_KEY);
  if (raw === "false") return false;
  if (raw === "true") return true;
  return true;
}

export function readSeasonOverride(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): SeasonOverride {
  const target = storage !== undefined ? storage : safeBrowserLocalStorage();
  const raw = safeGetItem(target, SEASON_OVERRIDE_STORAGE_KEY);
  return isSeasonOverride(raw) ? raw : "auto";
}

export function readWinterVariationOverride(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): WinterVariationOverride {
  const target = storage !== undefined ? storage : safeBrowserLocalStorage();
  const raw = safeGetItem(target, WINTER_VARIATION_OVERRIDE_KEY);
  return isWinterVariationOverride(raw) ? raw : "auto";
}

/**
 * Resolves the session-pinned winter variation:
 * - If `sessionStorage` already holds a valid variation, reuses it without advancing the counter.
 * - Otherwise advances the local rotation index `(idx + 1) % 3`, persists it to `localStorage`,
 *   and pins the chosen variation in `sessionStorage` for the rest of the launch.
 */
export function resolveSessionWinterVariation(
  localStorageTarget?: MinimalStorage | null,
  sessionStorageTarget?: MinimalStorage | null,
): WinterVariation {
  const ls = localStorageTarget !== undefined ? localStorageTarget : safeBrowserLocalStorage();
  const ss = sessionStorageTarget !== undefined ? sessionStorageTarget : safeBrowserSessionStorage();

  const existing = safeGetItem(ss, WINTER_SESSION_VARIATION_KEY);
  if (isWinterVariation(existing)) {
    return existing;
  }

  const rawIdx = safeGetItem(ls, WINTER_ROTATION_INDEX_STORAGE_KEY);
  let idx = -1;
  if (rawIdx !== null) {
    const parsed = Number.parseInt(rawIdx, 10);
    if (Number.isFinite(parsed)) {
      idx = parsed;
    }
  }

  const len = WINTER_VARIATIONS.length;
  const nextIdx = (((idx + 1) % len) + len) % len;
  const chosen: WinterVariation = WINTER_VARIATIONS[nextIdx] ?? "cottage";

  safeSetItem(ls, WINTER_ROTATION_INDEX_STORAGE_KEY, String(nextIdx));
  safeSetItem(ss, WINTER_SESSION_VARIATION_KEY, chosen);

  return chosen;
}

function buildState(
  enabled: boolean,
  seasonOverride: SeasonOverride,
  autoSeason: SeasonId,
  winterVariationOverride: WinterVariationOverride,
  sessionWinterVariation: WinterVariation,
): SeasonalSceneryState {
  const resolvedSeason: SeasonId = seasonOverride === "auto" ? autoSeason : seasonOverride;
  const activeWinterVariation: WinterVariation =
    winterVariationOverride === "auto" ? sessionWinterVariation : winterVariationOverride;
  return {
    enabled,
    seasonOverride,
    resolvedSeason,
    autoSeason,
    winterVariationOverride,
    sessionWinterVariation,
    activeWinterVariation,
  };
}

export function createSeasonalSceneryStore(
  options?: SeasonalStoreOptions,
): SeasonalSceneryStore {
  const getLocal = (): MinimalStorage | null =>
    options?.localStorage !== undefined ? options.localStorage : safeBrowserLocalStorage();
  const getSession = (): MinimalStorage | null =>
    options?.sessionStorage !== undefined ? options.sessionStorage : safeBrowserSessionStorage();
  const getNow = options?.now ?? (() => new Date());

  const lsInit = getLocal();
  const ssInit = getSession();

  let enabled = readSeasonalEnabled(lsInit);
  let seasonOverride = readSeasonOverride(lsInit);
  let autoSeason = resolveSeasonFromLocalDate(getNow());
  let winterVariationOverride = readWinterVariationOverride(lsInit);
  const sessionWinterVariation = resolveSessionWinterVariation(lsInit, ssInit);

  let snapshot = buildState(
    enabled,
    seasonOverride,
    autoSeason,
    winterVariationOverride,
    sessionWinterVariation,
  );

  const listeners = new Set<() => void>();
  const actionListeners = new Set<(action: SeasonalAction) => void>();

  function commit(): void {
    snapshot = buildState(
      enabled,
      seasonOverride,
      autoSeason,
      winterVariationOverride,
      sessionWinterVariation,
    );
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
    setWinterVariationOverride(next: WinterVariationOverride) {
      const value: WinterVariationOverride = isWinterVariationOverride(next) ? next : "auto";
      if (value === winterVariationOverride) return;
      winterVariationOverride = value;
      safeSetItem(getLocal(), WINTER_VARIATION_OVERRIDE_KEY, value);
      commit();
    },
    refreshAutoSeason(date?: Date) {
      const nextAuto = resolveSeasonFromLocalDate(date ?? getNow());
      if (nextAuto === autoSeason) return;
      autoSeason = nextAuto;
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

export function setWinterVariationOverride(next: WinterVariationOverride): void {
  defaultStore.setWinterVariationOverride(next);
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
