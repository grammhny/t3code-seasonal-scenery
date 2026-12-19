/**
 * Backward-compatible preference store facade for the Winter scenery overlay.
 *
 * Delegates directly to the shared `enabled` preference in `seasonalStore.ts`
 * under `t3code:winter-scenery:enabled` with zero network calls or bridge extensions.
 */

import {
  WINTER_SCENERY_STORAGE_KEY,
  createSeasonalSceneryStore,
  getSeasonalScenerySnapshot,
  readSeasonalEnabled,
  setSeasonalEnabled,
  subscribeSeasonalScenery,
  toggleSeasonalEnabled,
  type MinimalStorage,
} from "./seasonalStore";

export { WINTER_SCENERY_STORAGE_KEY, type MinimalStorage };

export interface WinterSceneryStore {
  getSnapshot(): boolean;
  setEnabled(next: boolean): void;
  toggle(): boolean;
  subscribe(listener: () => void): () => void;
}

export function readWinterSceneryEnabled(
  storage?: Pick<MinimalStorage, "getItem"> | null,
): boolean {
  return readSeasonalEnabled(storage);
}

export function createWinterSceneryStore(storage?: MinimalStorage | null): WinterSceneryStore {
  const backing = createSeasonalSceneryStore({
    localStorage: storage,
    sessionStorage: null,
  });

  return {
    getSnapshot() {
      return backing.getSnapshot().enabled;
    },
    setEnabled(next: boolean) {
      backing.setEnabled(next);
    },
    toggle() {
      return backing.toggle();
    },
    subscribe(listener: () => void) {
      let prev = backing.getSnapshot().enabled;
      return backing.subscribe(() => {
        const cur = backing.getSnapshot().enabled;
        if (cur !== prev) {
          prev = cur;
          listener();
        }
      });
    },
  };
}

export function getWinterScenerySnapshot(): boolean {
  return getSeasonalScenerySnapshot().enabled;
}

export function setWinterSceneryEnabled(next: boolean): void {
  setSeasonalEnabled(next);
}

export function toggleWinterSceneryEnabled(): boolean {
  return toggleSeasonalEnabled();
}

export function subscribeWinterScenery(listener: () => void): () => void {
  let prev = getSeasonalScenerySnapshot().enabled;
  return subscribeSeasonalScenery(() => {
    const cur = getSeasonalScenerySnapshot().enabled;
    if (cur !== prev) {
      prev = cur;
      listener();
    }
  });
}
