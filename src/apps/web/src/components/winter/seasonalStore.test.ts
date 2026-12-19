import { describe, expect, it } from "vite-plus/test";

import {
  isAreaClearOfSafeZones,
  minSafeZoneDistance,
  type SafeZoneRect,
} from "./safeZoneGeometry";
import {
  createSeasonalSkyEngine,
  drawSeasonalCardFrame,
  layoutSeasonalCardFrame,
  probeSeasonalSkyEngine,
  type NonWinterSeasonId,
  type SeasonalFramePlacement,
} from "./seasonalEngines";
import {
  SEASON_OVERRIDE_STORAGE_KEY,
  WINTER_ROTATION_INDEX_STORAGE_KEY,
  WINTER_SCENERY_STORAGE_KEY,
  WINTER_SESSION_VARIATION_KEY,
  WINTER_VARIATIONS,
  WINTER_VARIATION_OVERRIDE_KEY,
  createSeasonalSceneryStore,
  resolveSeasonFromLocalDate,
  type MinimalStorage,
  type SeasonId,
} from "./seasonalStore";
import { SNOW_DARK, SNOW_LIGHT } from "./winterSceneryEngine";
import { createWinterSceneryStore, readWinterSceneryEnabled } from "./winterSceneryStore";
import { computeWinterVariationLayout, drawWinterVariation } from "./winterVariations";

function createMemoryStorage(initial?: Record<string, string>): MinimalStorage & {
  readonly map: Map<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    map,
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function createMockCanvasContext() {
  const counts = {
    stroke: 0,
    fill: 0,
    fillRect: 0,
    arc: 0,
    ellipse: 0,
    moveTo: 0,
    lineTo: 0,
    translate: 0,
    clearRect: 0,
    clip: 0,
    roundRect: 0,
    createRadialGradient: 0,
    createLinearGradient: 0,
    destinationOutFills: 0,
  };
  const compositeOps: string[] = [];
  const fillRectAreas: number[] = [];
  const radialRadii: number[] = [];
  const calls: string[] = [];
  let currentCompositeOp = "source-over";
  const grad = { addColorStop: () => {} };

  const ctx = {
    canvas: { width: 800, height: 200 },
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    get globalCompositeOperation() {
      return currentCompositeOp;
    },
    set globalCompositeOperation(op: string) {
      currentCompositeOp = op;
      compositeOps.push(op);
    },
    fillStyle: "",
    strokeStyle: "",
    save: () => {},
    restore: () => {
      currentCompositeOp = "source-over";
    },
    translate: () => {
      counts.translate++;
    },
    scale: () => {},
    rotate: () => {},
    clip: () => {
      counts.clip++;
    },
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {
      counts.moveTo++;
    },
    lineTo: () => {
      counts.lineTo++;
    },
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    arc: () => {
      counts.arc++;
    },
    arcTo: () => {},
    ellipse: () => {
      counts.ellipse++;
    },
    roundRect: () => {
      counts.roundRect++;
    },
    rect: () => {
      calls.push("rect");
    },
    fillRect: (_x: number, _y: number, w: number, h: number) => {
      counts.fillRect++;
      fillRectAreas.push(Math.abs(w * h));
    },
    clearRect: () => {
      counts.clearRect++;
    },
    stroke: () => {
      counts.stroke++;
      calls.push("stroke");
    },
    fill: () => {
      counts.fill++;
      calls.push("fill");
      if (currentCompositeOp === "destination-out") {
        counts.destinationOutFills++;
      }
    },
    createRadialGradient: (
      _x0: number,
      _y0: number,
      _r0: number,
      _x1: number,
      _y1: number,
      r1: number,
    ) => {
      counts.createRadialGradient++;
      radialRadii.push(r1);
      return grad;
    },
    createLinearGradient: () => {
      counts.createLinearGradient++;
      return grad;
    },
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    counts,
    compositeOps,
    fillRectAreas,
    radialRadii,
    calls,
  };
}

describe("seasonalStore", () => {
  it("resolves meteorological season strictly from local calendar month across all 12 months", () => {
    const expected: readonly SeasonId[] = [
      "winter", // Jan (0)
      "winter", // Feb (1)
      "spring", // Mar (2)
      "spring", // Apr (3)
      "spring", // May (4)
      "summer", // Jun (5)
      "summer", // Jul (6)
      "summer", // Aug (7)
      "fall", // Sep (8)
      "fall", // Oct (9)
      "fall", // Nov (10)
      "winter", // Dec (11)
    ];

    for (let month = 0; month < 12; month++) {
      const localDate = new Date(2026, month, 15, 12, 0, 0);
      expect(resolveSeasonFromLocalDate(localDate)).toBe(expected[month]);
    }
  });

  it("rotates winter variations across launches (cottage -> igloo -> classic -> cottage)", () => {
    expect(WINTER_VARIATIONS).toEqual(["cottage", "igloo", "classic"]);
    const ls = createMemoryStorage();

    // Launch 1 (fresh sessionStorage) -> cottage
    const ss1 = createMemoryStorage();
    const store1 = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss1,
      now: () => new Date(2026, 11, 19),
    });
    expect(store1.getSnapshot().sessionWinterVariation).toBe("cottage");
    expect(store1.getSnapshot().activeWinterVariation).toBe("cottage");
    expect(ls.getItem(WINTER_ROTATION_INDEX_STORAGE_KEY)).toBe("0");
    expect(ss1.getItem(WINTER_SESSION_VARIATION_KEY)).toBe("cottage");

    // Launch 2 (new sessionStorage) -> igloo
    const ss2 = createMemoryStorage();
    const store2 = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss2,
      now: () => new Date(2026, 11, 19),
    });
    expect(store2.getSnapshot().sessionWinterVariation).toBe("igloo");
    expect(ls.getItem(WINTER_ROTATION_INDEX_STORAGE_KEY)).toBe("1");

    // Launch 3 -> classic
    const ss3 = createMemoryStorage();
    const store3 = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss3,
      now: () => new Date(2026, 11, 19),
    });
    expect(store3.getSnapshot().sessionWinterVariation).toBe("classic");
    expect(ls.getItem(WINTER_ROTATION_INDEX_STORAGE_KEY)).toBe("2");

    // Launch 4 -> wraps back to cottage
    const ss4 = createMemoryStorage();
    const store4 = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss4,
      now: () => new Date(2026, 11, 19),
    });
    expect(store4.getSnapshot().sessionWinterVariation).toBe("cottage");
    expect(ls.getItem(WINTER_ROTATION_INDEX_STORAGE_KEY)).toBe("0");
  });

  it("keeps winter variation completely stable within a session without re-rotating", () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();

    const first = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss,
      now: () => new Date(2026, 0, 10),
    });
    expect(first.getSnapshot().sessionWinterVariation).toBe("cottage");
    expect(ls.getItem(WINTER_ROTATION_INDEX_STORAGE_KEY)).toBe("0");

    // Re-instantiating within the same session (e.g., navigation/remount) must NOT rotate
    const second = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss,
      now: () => new Date(2026, 0, 10),
    });
    expect(second.getSnapshot().sessionWinterVariation).toBe("cottage");
    expect(ls.getItem(WINTER_ROTATION_INDEX_STORAGE_KEY)).toBe("0");
  });

  it("supports manual season and winter variation overrides, refreshAutoSeason, and actions", () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    let currentDate = new Date(2026, 11, 19); // winter

    const store = createSeasonalSceneryStore({
      localStorage: ls,
      sessionStorage: ss,
      now: () => currentDate,
    });

    const snapshots: ReturnType<typeof store.getSnapshot>[] = [];
    const unsub = store.subscribe(() => {
      snapshots.push(store.getSnapshot());
    });

    // Referential stability when unchanged
    const initialSnap = store.getSnapshot();
    expect(store.getSnapshot()).toBe(initialSnap);
    expect(initialSnap.resolvedSeason).toBe("winter");
    expect(initialSnap.autoSeason).toBe("winter");

    // Manual season override
    store.setSeasonOverride("spring");
    expect(store.getSnapshot().seasonOverride).toBe("spring");
    expect(store.getSnapshot().resolvedSeason).toBe("spring");
    expect(ls.getItem(SEASON_OVERRIDE_STORAGE_KEY)).toBe("spring");

    // Manual winter variation override
    store.setWinterVariationOverride("igloo");
    expect(store.getSnapshot().winterVariationOverride).toBe("igloo");
    expect(store.getSnapshot().activeWinterVariation).toBe("igloo");
    expect(ls.getItem(WINTER_VARIATION_OVERRIDE_KEY)).toBe("igloo");

    // Back to auto season + date rolls into summer
    store.setSeasonOverride("auto");
    currentDate = new Date(2026, 6, 15);
    store.refreshAutoSeason();
    expect(store.getSnapshot().autoSeason).toBe("summer");
    expect(store.getSnapshot().resolvedSeason).toBe("summer");

    // Back to auto variation restores session-pinned variation
    store.setWinterVariationOverride("auto");
    expect(store.getSnapshot().activeWinterVariation).toBe("cottage");

    // Toggle enabled
    expect(store.toggle()).toBe(false);
    expect(ls.getItem(WINTER_SCENERY_STORAGE_KEY)).toBe("false");
    store.setEnabled(true);
    expect(ls.getItem(WINTER_SCENERY_STORAGE_KEY)).toBe("true");
    expect(snapshots.length).toBeGreaterThanOrEqual(6);

    // Actions channel
    const actions: string[] = [];
    const unsubAction = store.subscribeAction((a) => actions.push(a));
    store.emitAction("build-snowman");
    store.emitAction("reset-snow");
    expect(actions).toEqual(["build-snowman", "reset-snow"]);

    unsubAction();
    unsub();
  });

  it("maintains full backward compatibility via winterSceneryStore facade", () => {
    const ls = createMemoryStorage();
    expect(readWinterSceneryEnabled(ls)).toBe(true);

    const legacy = createWinterSceneryStore(ls);
    let calls = 0;
    const stop = legacy.subscribe(() => {
      calls++;
    });

    legacy.setEnabled(false);
    expect(legacy.getSnapshot()).toBe(false);
    expect(ls.getItem(WINTER_SCENERY_STORAGE_KEY)).toBe("false");
    expect(legacy.toggle()).toBe(true);
    expect(legacy.getSnapshot()).toBe(true);
    expect(calls).toBe(2);
    stop();
  });
});

describe("winterVariations", () => {
  it("computes reserved spans for cottage and igloo when ridge >= 320 and empty for classic/narrow", () => {
    const wideRidge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };
    const narrowRidge = { x: 16, y: 116, w: 280, cornerRadiusPx: 16 };

    const classic = computeWinterVariationLayout("classic", wideRidge);
    expect(classic.reservedSpans).toEqual([]);

    const narrowCottage = computeWinterVariationLayout("cottage", narrowRidge);
    expect(narrowCottage.reservedSpans).toEqual([]);

    const cottage = computeWinterVariationLayout("cottage", wideRidge);
    expect(cottage.reservedSpans).toHaveLength(1);
    expect(cottage.anchorX).toBeGreaterThan(500);
    expect(cottage.reservedSpans[0]).toEqual({
      startX: cottage.anchorX - 34,
      endX: cottage.anchorX + 34,
    });

    const igloo = computeWinterVariationLayout("igloo", wideRidge);
    expect(igloo.reservedSpans).toHaveLength(1);
    expect(igloo.anchorX).toBeGreaterThan(500);
    expect(igloo.reservedSpans[0]).toEqual({
      startX: igloo.anchorX - 36,
      endX: igloo.anchorX + 36,
    });
  });

  it("draws cottage and igloo cleanly in dark, light, and reduced-motion modes, and no-ops for classic", () => {
    const ridge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };
    const heights = new Float32Array(688).fill(6);
    const cornerDrop = new Float32Array(688).fill(0);

    const classicMock = createMockCanvasContext();
    drawWinterVariation(classicMock.ctx, "classic", ridge, heights, cornerDrop, 12, true, false, SNOW_DARK);
    expect(classicMock.counts.fill).toBe(0);
    expect(classicMock.counts.stroke).toBe(0);

    for (const variation of ["cottage", "igloo"] as const) {
      for (const isDark of [true, false]) {
        for (const reducedMotion of [false, true]) {
          const mock = createMockCanvasContext();
          drawWinterVariation(
            mock.ctx,
            variation,
            ridge,
            heights,
            cornerDrop,
            14.2,
            isDark,
            reducedMotion,
            isDark ? SNOW_DARK : SNOW_LIGHT,
          );
          expect(mock.counts.translate).toBeGreaterThanOrEqual(1);
          expect(mock.counts.fill).toBeGreaterThan(5);
          expect(mock.counts.stroke).toBeGreaterThan(2);
          expect(mock.counts.createRadialGradient + mock.counts.createLinearGradient).toBeGreaterThan(2);
        }
      }
    }
  });
});

describe("seasonalEngines", () => {
  const seasons: readonly NonWinterSeasonId[] = ["spring", "summer", "fall"];
  const sampleSafeZones: readonly SafeZoneRect[] = [
    { x: 14, y: 74, w: 40, h: 36, r: 10, kind: "control" },
    { x: 64, y: 74, w: 120, h: 36, r: 10, kind: "control" },
    { x: 640, y: 74, w: 40, h: 36, r: 10, kind: "focus" },
    { x: 18, y: 16, w: 240, h: 24, r: 6, kind: "text" },
  ];
  // Real composer-like layout: Attach, Model picker, Dictate, Send, placeholder line.
  const composerZones: readonly SafeZoneRect[] = [
    { x: 4, y: 72, w: 52, h: 48, r: 16, kind: "control" },
    { x: 538, y: 76, w: 100, h: 40, r: 12, kind: "control" },
    { x: 630, y: 76, w: 44, h: 40, r: 12, kind: "control" },
    { x: 666, y: 72, w: 52, h: 48, r: 16, kind: "focus" },
    { x: 11, y: 12, w: 320, h: 32, r: 11, kind: "text" },
  ];
  // Crowded: long typed line reaching the right edge + a control parked in the hero corner.
  const crowdedZones: readonly SafeZoneRect[] = [
    ...composerZones.slice(0, 4),
    { x: 11, y: 12, w: 600, h: 32, r: 11, kind: "text" },
    { x: 636, y: 8, w: 50, h: 30, r: 12, kind: "control" },
    { x: 560, y: 48, w: 64, h: 22, r: 8, kind: "attachment" },
  ];

  const frameOptions = (
    ctx: CanvasRenderingContext2D,
    safeZones: readonly SafeZoneRect[],
    grow = 1,
    width = 720,
  ) => ({ ctx, width, height: 124, grow, isDark: true, safeZones });

  const heroExtent = (placements: readonly SeasonalFramePlacement[], width: number): number => {
    let ext = 0;
    for (const p of placements) {
      if (p.kind === "drift" || p.y > 62) continue;
      ext = Math.max(ext, width - p.x);
    }
    return ext;
  };

  it("renders illustrated card frames in dark & light themes with no neon haze boxes or bokeh", () => {
    for (const season of seasons) {
      for (const isDark of [true, false]) {
        const mock = createMockCanvasContext();
        drawSeasonalCardFrame(season, {
          ctx: mock.ctx,
          width: 720,
          height: 124,
          grow: 1,
          isDark,
          safeZones: sampleSafeZones,
        });
        expect(mock.counts.clearRect).toBe(1);
        expect(mock.counts.translate).toBeGreaterThanOrEqual(2);
        expect(mock.counts.fill).toBeGreaterThan(24);
        expect(mock.counts.stroke).toBeGreaterThan(6);
        // No glowing full-corner haze rectangles and no giant bokeh / radial glow orbs.
        expect(mock.fillRectAreas.every((a) => a <= 9)).toBe(true);
        expect(mock.radialRadii.every((r) => r <= 24)).toBe(true);
        // Feathered punch-out runs only as the finishing fallback.
        expect(mock.counts.destinationOutFills).toBeGreaterThanOrEqual(sampleSafeZones.length);
        expect(mock.compositeOps).toContain("destination-out");
        expect(mock.calls.lastIndexOf("stroke")).toBeLessThan(mock.calls.lastIndexOf("fill"));
      }

      // Typing recession (grow = 0.42) still draws restrained scenery + punch-out.
      const typingMock = createMockCanvasContext();
      drawSeasonalCardFrame(season, frameOptions(typingMock.ctx, sampleSafeZones, 0.42));
      expect(typingMock.counts.fill).toBeGreaterThan(6);
      expect(typingMock.counts.destinationOutFills).toBeGreaterThanOrEqual(sampleSafeZones.length);

      // grow ~ 0 clears and draws nothing.
      const offMock = createMockCanvasContext();
      drawSeasonalCardFrame(season, frameOptions(offMock.ctx, sampleSafeZones, 0));
      expect(offMock.counts.clearRect).toBe(1);
      expect(offMock.counts.fill).toBe(0);
    }
  });

  it("places every frame object whole outside rounded control contours (zero isAreaClearOfSafeZones violations)", () => {
    const mock = createMockCanvasContext();
    for (const season of seasons) {
      for (const zones of [sampleSafeZones, composerZones, crowdedZones]) {
        for (const grow of [1, 0.7, 0.42]) {
          for (const width of [720, 420]) {
            const placements = layoutSeasonalCardFrame(season, frameOptions(mock.ctx, zones, grow, width));
            expect(placements.length).toBeGreaterThan(0);
            for (const p of placements) {
              expect(p.x).toBeGreaterThanOrEqual(0);
              expect(p.x).toBeLessThanOrEqual(width);
              expect(p.y).toBeGreaterThanOrEqual(0);
              expect(p.y).toBeLessThanOrEqual(124);
              if (p.kind === "drift") {
                expect(minSafeZoneDistance(p.x, p.y, zones).dist).toBeGreaterThanOrEqual(3);
              } else {
                expect(isAreaClearOfSafeZones(p.x, p.y, p.r, zones, 3)).toBe(true);
              }
            }
          }
        }
      }
    }
  });

  it("molds fall leaf piles around a control parked in the hero corner instead of punching a hole", () => {
    const mock = createMockCanvasContext();
    const open = layoutSeasonalCardFrame("fall", frameOptions(mock.ctx, composerZones));
    const crowded = layoutSeasonalCardFrame("fall", frameOptions(mock.ctx, crowdedZones));
    const openLeaves = open.filter((p) => p.kind === "leaf");
    const crowdedLeaves = crowded.filter((p) => p.kind === "leaf");
    expect(openLeaves.length).toBeGreaterThanOrEqual(24);
    // Leaves still flow into the remaining glass around the parked control...
    expect(crowdedLeaves.length).toBeGreaterThan(4);
    // The open layout would have covered the parked control; the molded one flows around it.
    const parked = crowdedZones.find((z) => z.kind === "control" && z.y < 20);
    expect(parked).toBeDefined();
    if (!parked) return;
    const touchingParked = (list: readonly SeasonalFramePlacement[]) =>
      list.filter((p) => minSafeZoneDistance(p.x, p.y, [parked]).dist < p.r + 3).length;
    expect(touchingParked(openLeaves)).toBeGreaterThan(0);
    expect(touchingParked(crowdedLeaves)).toBe(0);
    // ...tapering smaller near the rounded contour rather than being sliced.
    const avgR = (list: readonly SeasonalFramePlacement[]) =>
      list.reduce((acc, p) => acc + p.r, 0) / Math.max(1, list.length);
    expect(avgR(crowdedLeaves)).toBeLessThanOrEqual(avgR(openLeaves) + 0.25);
    for (const leaf of crowdedLeaves) {
      expect(isAreaClearOfSafeZones(leaf.x, leaf.y, leaf.r, crowdedZones, 3)).toBe(true);
    }
    // Typing melt: the hero pile recedes toward the corner.
    const typing = layoutSeasonalCardFrame("fall", frameOptions(mock.ctx, composerZones, 0.42));
    expect(heroExtent(typing, 720)).toBeLessThan(heroExtent(open, 720));
  });

  it("tapers the summer sand drift contour smoothly to 0px before reaching a control on the rim", () => {
    const mock = createMockCanvasContext();
    const rimControl: SafeZoneRect = { x: 600, y: 0, w: 44, h: 30, r: 12, kind: "control" };
    const zones = [...composerZones, rimControl];
    const open = layoutSeasonalCardFrame("summer", frameOptions(mock.ctx, composerZones));
    const molded = layoutSeasonalCardFrame("summer", frameOptions(mock.ctx, zones));
    const topArm = (list: readonly SeasonalFramePlacement[]) =>
      list.filter((p) => p.kind === "drift" && p.y < 40 && p.x < 716);
    const openTop = topArm(open);
    const moldedTop = topArm(molded);
    expect(openTop.length).toBeGreaterThan(20);
    // No contour sample inside or hugging the rim control...
    for (const p of moldedTop) {
      expect(minSafeZoneDistance(p.x, p.y, zones).dist).toBeGreaterThanOrEqual(3);
    }
    // ...and the drift thins out as it approaches the contour (thickness slope-limited).
    const near = moldedTop.filter((p) => p.x > rimControl.x + rimControl.w && p.x < rimControl.x + rimControl.w + 10);
    for (const p of near) expect(p.y).toBeLessThan(8);
    const thick = openTop.filter((p) => p.x > 690);
    expect(Math.max(...thick.map((p) => p.y))).toBeGreaterThan(12);
    // Pebble / shell tucks exist and fit whole.
    expect(open.some((p) => p.kind === "shell" || p.kind === "pebble")).toBe(true);
  });

  it("grows the spring blossom sprig along control contours and ends every branch in a bud", () => {
    const mock = createMockCanvasContext();
    for (const zones of [composerZones, crowdedZones]) {
      const placements = layoutSeasonalCardFrame("spring", frameOptions(mock.ctx, zones));
      const twig = placements.filter((p) => p.kind === "twig");
      const buds = placements.filter((p) => p.kind === "bud");
      const blossoms = placements.filter((p) => p.kind === "blossom");
      if (zones === composerZones) {
        expect(twig.length).toBeGreaterThan(20);
        expect(buds.length).toBeGreaterThanOrEqual(2);
        expect(blossoms.length).toBeGreaterThanOrEqual(3);
        // Bottom-left grass / petal tuck.
        expect(placements.some((p) => (p.kind === "blade" || p.kind === "petal") && p.y > 90 && p.x < 200)).toBe(true);
      }
      for (const p of [...twig, ...buds, ...blossoms]) {
        expect(isAreaClearOfSafeZones(p.x, p.y, p.r, zones, 3)).toBe(true);
      }
    }
  });

  it("runs spring, summer, and fall sky engines across animated, static (dt=0), slow pass, fast sweep, puff, and reset", () => {
    const ridge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };

    for (const season of seasons) {
      const engine = createSeasonalSkyEngine(season);
      expect(engine.season).toBe(season);
      engine.resize(720, 144, ridge);

      // Static reduced-motion frames (dt === 0) are rich and perfectly repeatable.
      const staticMock = createMockCanvasContext();
      engine.stepAndDraw(staticMock.ctx, 10, 0, true);
      expect(staticMock.counts.clearRect).toBe(1);
      expect(staticMock.counts.fill + staticMock.counts.stroke).toBeGreaterThan(40);
      const staticMock2 = createMockCanvasContext();
      engine.stepAndDraw(staticMock2.ctx, 10, 0, true);
      expect(staticMock2.counts).toEqual(staticMock.counts);
      expect(staticMock.fillRectAreas.every((a) => a <= 9)).toBe(true);

      // Animated light-mode frame
      const lightMock = createMockCanvasContext();
      engine.stepAndDraw(lightMock.ctx, 10.016, 0.016, false);
      expect(lightMock.counts.fill + lightMock.counts.stroke).toBeGreaterThan(40);

      // Slow pointer pass near the shoulders, then a fast sweep across the ridge.
      const slowTouched = engine.handlePointerMove(100, 110, 4, 0, true, 11.0, 0.05);
      expect(slowTouched).toBe(true);
      engine.handlePointerMove(280, 110, 48, -4, false, 11.016, 0.016);
      engine.resetPointerTracking();

      // Puff lifecycle
      engine.puff(8, 0.7);
      expect(engine.hasActivePuffs()).toBe(true);

      const puffStepMock = createMockCanvasContext();
      engine.stepAndDraw(puffStepMock.ctx, 11.05, 0.032, true);
      expect(puffStepMock.counts.fill + puffStepMock.counts.stroke).toBeGreaterThan(10);

      engine.clearPuffs();
      expect(engine.hasActivePuffs()).toBe(false);

      engine.puff(5, 0.8);
      engine.reset();
      expect(engine.hasActivePuffs()).toBe(false);
    }
  });

  it("keeps the top edge balanced: grounded shoulder piles, rich fall carpet, sprouting spring meadow, and gentle drifting pieces", () => {
    const ridge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };
    const limits: Record<NonWinterSeasonId, readonly [number, number]> = {
      fall: [10, 14],
      spring: [8, 12],
      summer: [3, 4],
    };
    for (const season of seasons) {
      const engine = createSeasonalSkyEngine(season);
      engine.resize(720, 144, ridge);
      const probe = probeSeasonalSkyEngine(engine);
      expect(probe).not.toBeNull();
      if (!probe) continue;
      const [lo, hi] = limits[season];
      expect(probe.ambientCount).toBeGreaterThanOrEqual(lo);
      expect(probe.ambientCount).toBeLessThanOrEqual(hi);

      const h = probe.ridgeHeights;
      const left = Math.max(...h.slice(0, Math.floor(h.length * 0.3)));
      const right = Math.max(...h.slice(Math.floor(h.length * 0.7)));
      const centerSlice = h.slice(Math.floor(h.length * 0.4), Math.floor(h.length * 0.6));
      const center = Math.max(...centerSlice);
      expect(left).toBeGreaterThanOrEqual(10);
      expect(left).toBeLessThanOrEqual(19);
      expect(right).toBeGreaterThanOrEqual(10);
      expect(right).toBeLessThanOrEqual(19);
      if (season === "summer") {
        // Calm gentle sand dip in the middle of the berm.
        expect(Math.min(...centerSlice)).toBeGreaterThanOrEqual(3.5);
        expect(center).toBeLessThanOrEqual(6.5);
      } else if (season === "fall") {
        // Continuous accumulating leaf carpet across the full composer edge.
        expect(Math.min(...centerSlice)).toBeGreaterThanOrEqual(3.0);
        expect(center).toBeLessThanOrEqual(7.0);
        expect(probe.settledLeafCount ?? 0).toBeGreaterThan(60);
      } else {
        expect(center).toBeLessThan(1);
        expect(probe.sproutedFlowerCount ?? 0).toBeGreaterThanOrEqual(8);
      }

      // Fast sweeps produce a lively gust without unbounded particle growth.
      for (let i = 0; i < 20; i++) {
        engine.handlePointerMove(60 + i * 30, 108, 30, 0, false, 20 + i * 0.016, 0.016);
      }
      const after = probeSeasonalSkyEngine(engine);
      expect(after?.transientCount ?? 0).toBeLessThanOrEqual(season === "summer" ? 40 : 44);
    }
  });

  it("wipes the entire summer sand berm including both shoulders with smooth slopes and gentle wind refill", () => {
    const ridge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };
    const engine = createSeasonalSkyEngine("summer");
    engine.resize(720, 144, ridge);
    const before = probeSeasonalSkyEngine(engine);
    expect(before).not.toBeNull();
    if (!before) return;
    expect(before.anchoredSpans).toEqual([]);

    // Slow drag rightward across open sand near the center sculpts a heap ahead.
    const lx = 330;
    for (let i = 0; i < 6; i++) {
      engine.handlePointerMove(ridge.x + lx + i, 112, 1, 0, true, 30 + i * 0.05, 0.05);
    }
    const sculpted = probeSeasonalSkyEngine(engine);
    if (!sculpted) return;
    const under = sculpted.ridgeHeights[lx] ?? 0;
    const ahead = Math.max(...sculpted.ridgeHeights.slice(lx + 8, lx + 30));
    expect(under).toBeLessThan((before.ridgeHeights[lx] ?? 0) - 0.3);
    expect(ahead).toBeGreaterThan(Math.max(...before.ridgeHeights.slice(lx + 8, lx + 30)) + 0.3);

    // Repeated fast sweeps straight over BOTH decorated shoulders clear every column cleanly (no stuck blocks).
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < 36; i++) {
        engine.handlePointerMove(ridge.x + 18 + i * 18, 110, 18, 0, false, 40 + pass + i * 0.016, 0.016);
      }
    }
    const swept = probeSeasonalSkyEngine(engine);
    if (!swept) return;
    const leftPeakBefore = Math.max(...before.ridgeHeights.slice(0, Math.floor(before.ridgeHeights.length * 0.3)));
    const rightPeakBefore = Math.max(...before.ridgeHeights.slice(Math.floor(before.ridgeHeights.length * 0.7)));
    const leftPeakAfter = Math.max(...swept.ridgeHeights.slice(0, Math.floor(swept.ridgeHeights.length * 0.3)));
    const rightPeakAfter = Math.max(...swept.ridgeHeights.slice(Math.floor(swept.ridgeHeights.length * 0.7)));
    expect(leftPeakAfter).toBeLessThan(leftPeakBefore * 0.35);
    expect(rightPeakAfter).toBeLessThan(rightPeakBefore * 0.35);

    // No cliff walls between adjacent columns.
    let maxStep = 0;
    for (let i = 16; i < swept.ridgeHeights.length - 17; i++) {
      maxStep = Math.max(maxStep, Math.abs((swept.ridgeHeights[i] ?? 0) - (swept.ridgeHeights[i + 1] ?? 0)));
    }
    expect(maxStep).toBeLessThan(2.0);

    // Wind gently refills the berm toward its resting profile.
    const refillMock = createMockCanvasContext();
    for (let i = 0; i < 120; i++) engine.stepAndDraw(refillMock.ctx, 50 + i * 0.05, 0.05, true);
    const refilled = probeSeasonalSkyEngine(engine);
    expect(Math.max(...(refilled?.ridgeHeights.slice(0, 200) ?? [0]))).toBeGreaterThan(leftPeakAfter + 1.0);

    engine.reset();
    const reset = probeSeasonalSkyEngine(engine);
    expect(reset?.ridgeHeights[lx]).toBeCloseTo(before.ridgeHeights[lx] ?? 0, 5);
  });

  it("sprouts pastel spring daisies that wipe cleanly into fluttering petals and regrow", () => {
    const ridge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };
    const engine = createSeasonalSkyEngine("spring");
    engine.resize(720, 144, ridge);
    const before = probeSeasonalSkyEngine(engine);
    expect(before).not.toBeNull();
    const initialFlowers = before?.sproutedFlowerCount ?? 0;
    expect(initialFlowers).toBeGreaterThanOrEqual(8);

    // Fast sweep across the ridge wipes sprouted daisies and petals into fluttering breeze particles.
    for (let i = 0; i < 28; i++) {
      engine.handlePointerMove(ridge.x + 20 + i * 24, 108, 24, 0, false, 15 + i * 0.016, 0.016);
    }
    const swept = probeSeasonalSkyEngine(engine);
    expect(swept?.sproutedFlowerCount ?? initialFlowers).toBeLessThan(initialFlowers * 0.4);
    expect(swept?.transientCount ?? 0).toBeGreaterThan(0);

    // Over time, wiped daisies sprout back smoothly.
    const mock = createMockCanvasContext();
    for (let i = 0; i < 220; i++) engine.stepAndDraw(mock.ctx, 20 + i * 0.05, 0.05, true);
    const regrown = probeSeasonalSkyEngine(engine);
    expect(regrown?.sproutedFlowerCount ?? 0).toBeGreaterThan(swept?.sproutedFlowerCount ?? 0);
  });

  it("accumulates a continuous fall leaf layer as leaves land, supports raking, and sweeps cleanly away", () => {
    const ridge = { x: 16, y: 116, w: 688, cornerRadiusPx: 16 };
    const engine = createSeasonalSkyEngine("fall");
    engine.resize(720, 144, ridge);
    const before = probeSeasonalSkyEngine(engine);
    expect(before).not.toBeNull();
    const volBefore = (before?.ridgeHeights ?? new Float32Array(0)).reduce((a, b) => a + b, 0);
    const leavesBefore = before?.settledLeafCount ?? 0;

    // Run several seconds of calm snowfall-style leaf fall; leaves visibly accumulate.
    const mock = createMockCanvasContext();
    for (let i = 0; i < 300; i++) engine.stepAndDraw(mock.ctx, 5 + i * 0.05, 0.05, true);
    const accumulated = probeSeasonalSkyEngine(engine);
    const volAfter = (accumulated?.ridgeHeights ?? new Float32Array(0)).reduce((a, b) => a + b, 0);
    expect(volAfter).toBeGreaterThan(volBefore + 5);
    expect(accumulated?.settledLeafCount ?? 0).toBeGreaterThan(leavesBefore);

    // Fast sweep across the ridge clears leaf volume down and launches flying maple/oak gusts.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < 30; i++) {
        engine.handlePointerMove(ridge.x + 20 + i * 22, 110, 22, 0, false, 30 + pass + i * 0.016, 0.016);
      }
    }
    const swept = probeSeasonalSkyEngine(engine);
    const volSwept = (swept?.ridgeHeights ?? new Float32Array(0)).reduce((a, b) => a + b, 0);
    expect(volSwept).toBeLessThan(volAfter * 0.55);
    expect(swept?.transientCount ?? 0).toBeGreaterThan(0);
  });
});
