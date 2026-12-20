import { describe, expect, it } from "vite-plus/test";

import { createFallSkyEngine, probeFallScene } from "./fallSeason";
import { isAreaClearOfSafeZones, minSafeZoneDistance, type SafeZoneRect } from "./safeZoneGeometry";
import { FALL_HOLIDAY_SCENES, FALL_SCENES } from "./sceneCatalog";
import { layoutSeasonalCardFrame, probeSeasonalSkyEngine } from "./seasonalEngines";

const RIDGE = { x: 16, y: 116, w: 800, cornerRadiusPx: 20 };
const ALL_SCENES = [...FALL_SCENES, ...FALL_HOLIDAY_SCENES];
const DT = 1 / 60;

function createMockContext() {
  const counts = { fill: 0, stroke: 0 };
  const gradient = { addColorStop: () => {} };
  const target: Record<string | symbol, unknown> = {
    fill: () => {
      counts.fill++;
    },
    stroke: () => {
      counts.stroke++;
    },
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
  };
  const ctx = new Proxy(target, {
    get: (t, key) => (key in t ? t[key] : () => {}),
    set: (t, key, value) => {
      t[key] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, counts };
}

function makeEngine(scene: string) {
  const engine = createFallSkyEngine();
  engine.resize(832, 144, RIDGE);
  engine.setScene(scene);
  return engine;
}

function run(engine: ReturnType<typeof makeEngine>, seconds: number, start = 100, dt = DT): void {
  const { ctx } = createMockContext();
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) engine.stepAndDraw(ctx, start + i * dt, dt, true);
}

function sum(a: Float32Array): number {
  return a.reduce((acc, v) => acc + v, 0);
}

describe("fall scenes", () => {
  it("renders every scene animated and still, with bounded state after long simulations", () => {
    for (const scene of ALL_SCENES) {
      const engine = makeEngine(scene);
      for (const isDark of [true, false]) {
        const still = createMockContext();
        engine.stepAndDraw(still.ctx, 10, 0, isDark);
        const still2 = createMockContext();
        engine.stepAndDraw(still2.ctx, 10, 0, isDark);
        expect(still.counts.fill).toBeGreaterThan(60);
        expect(still2.counts).toEqual(still.counts);
        const live = createMockContext();
        engine.stepAndDraw(live.ctx, 10.02, DT, isDark);
        expect(live.counts.fill).toBeGreaterThan(60);
      }

      const { ctx } = createMockContext();
      let t = 20;
      for (let i = 0; i < 2400; i++) {
        t += 0.04;
        if (i % 300 === 0) engine.puff(12, 0.7);
        if (i % 90 < 30) engine.handlePointerMove(40 + (i % 90) * 26, 110, 26, 0, false, t, DT);
        else if (i % 90 < 60) engine.handlePointerMove(300 + (i % 2), 110, 1, 0, false, t, DT);
        engine.stepAndDraw(ctx, t, 0.04, i % 2 === 0);
      }
      const probe = probeSeasonalSkyEngine(engine);
      expect(probe?.transientCount ?? 99).toBeLessThanOrEqual(44);
      expect(probe?.settledLeafCount ?? 999).toBeLessThanOrEqual(280);
      expect(probe?.ambientCount).toBe(12);
      expect(Math.max(...(probe?.ridgeHeights ?? [99]))).toBeLessThanOrEqual(20);

      engine.reset();
      expect(engine.hasActivePuffs()).toBe(false);
      expect(probeFallScene(engine)?.scene).toBe(scene);
    }
  });

  it("switches scenes without resetting the pile and falls back to leaves for unknown ids", () => {
    const engine = makeEngine("leaves");
    run(engine, 2);
    const before = probeSeasonalSkyEngine(engine);
    expect(before?.anchoredSpans).toEqual([]);

    engine.setScene("orchard");
    const after = probeSeasonalSkyEngine(engine);
    const span = after?.anchoredSpans[0];
    expect(span).toBeDefined();
    if (!before || !after || !span) return;
    expect(after.settledLeafCount).toBe(before.settledLeafCount);
    // Outside the prop span the live carpet is untouched; inside it is pressed low.
    for (const i of [60, 200, 400]) {
      expect(after.ridgeHeights[i]).toBeCloseTo(before.ridgeHeights[i] ?? 0, 5);
    }
    const mid = Math.round((span.startX + span.endX) / 2);
    expect(after.ridgeHeights[mid] ?? 99).toBeLessThanOrEqual(3.4 + 1e-4);

    engine.setScene("not-a-scene");
    expect(probeFallScene(engine)?.scene).toBe("leaves");
    expect(probeSeasonalSkyEngine(engine)?.anchoredSpans).toEqual([]);
  });

  it("keeps props on the right of the ridge, inside it, and unburied by landing leaves", () => {
    for (const scene of ALL_SCENES.filter((s) => s !== "leaves")) {
      const engine = makeEngine(scene);
      const span = probeSeasonalSkyEngine(engine)?.anchoredSpans[0];
      expect(span).toBeDefined();
      if (!span) continue;
      expect(span.startX).toBeGreaterThan(RIDGE.w * 0.6);
      expect(span.endX).toBeLessThan(RIDGE.w - 20);

      // Raking toward the prop and minutes of falling leaves never heap up over it.
      let t = 0;
      for (let i = 0; i < 120; i++) {
        t += DT;
        engine.handlePointerMove(RIDGE.x + span.startX + 10 + (i % 2), 110, 1, 0, true, t, DT);
      }
      run(engine, 60, 100, 0.1);
      const h = probeSeasonalSkyEngine(engine)?.ridgeHeights ?? new Float32Array(0);
      for (let i = span.startX + 8; i <= span.endX - 8; i++) {
        expect(h[i] ?? 0).toBeLessThanOrEqual(3.4 + 1e-4);
      }
    }

    // Narrow composers drop the prop entirely.
    const narrow = createFallSkyEngine();
    narrow.resize(300, 144, { ...RIDGE, w: 280 });
    narrow.setScene("halloween");
    expect(probeFallScene(narrow)?.propAnchorX).toBeNull();
  });

  it("gathers leaves into a heap under a slow hover, scatters them on a flick, and relaxes back", () => {
    const engine = makeEngine("leaves");
    const lx = 300;
    const before = probeSeasonalSkyEngine(engine);
    if (!before) throw new Error("no probe");
    const restUnder = before.ridgeHeights[lx] ?? 0;

    const { ctx } = createMockContext();
    let t = 10;
    for (let i = 0; i < 90; i++) {
      t += DT;
      engine.handlePointerMove(
        RIDGE.x + lx + (i % 2 ? 0.5 : -0.5),
        110,
        i % 2 ? 1 : -1,
        0,
        false,
        t,
        DT,
      );
      engine.stepAndDraw(ctx, t, DT, true);
    }
    const gathered = probeSeasonalSkyEngine(engine);
    if (!gathered) throw new Error("no probe");
    const heap = Math.max(...gathered.ridgeHeights.slice(lx - 4, lx + 5));
    expect(heap).toBeGreaterThan(restUnder + 4);
    // The ring around the heap was drawn in.
    expect(gathered.ridgeHeights[lx + 26] ?? 99).toBeLessThan(before.ridgeHeights[lx + 26] ?? 0);

    const settledBefore = gathered.settledLeafCount ?? 0;
    for (let i = 0; i < 10; i++) {
      t += DT;
      engine.handlePointerMove(RIDGE.x + lx - 60 + i * 14, 110, 14, 0, false, t, DT);
    }
    const flicked = probeSeasonalSkyEngine(engine);
    expect(flicked?.transientCount ?? 0).toBeGreaterThan(6);
    expect(flicked?.settledLeafCount ?? 999).toBeLessThan(settledBefore);
    expect(flicked?.ridgeHeights[lx] ?? 99).toBeLessThan(heap * 0.6);

    // Scattered leaves drift back down and land on the carpet rather than vanishing mid-air.
    for (let i = 0; i < 300; i++) {
      t += DT;
      engine.stepAndDraw(ctx, t, DT, true);
    }
    const landed = probeSeasonalSkyEngine(engine);
    expect(landed?.transientCount).toBe(0);
    expect(landed?.settledLeafCount ?? 0).toBeGreaterThan(flicked?.settledLeafCount ?? 0);

    // A fresh gathered heap relaxes back toward the resting carpet.
    const relaxEngine = makeEngine("leaves");
    for (let i = 0; i < 90; i++) {
      relaxEngine.handlePointerMove(RIDGE.x + lx, 110, i % 2 ? 1 : -1, 0, false, i * DT, DT);
    }
    const peak = probeSeasonalSkyEngine(relaxEngine)?.ridgeHeights[lx] ?? 0;
    run(relaxEngine, 90, 100, 0.05);
    const relaxed = probeSeasonalSkyEngine(relaxEngine)?.ridgeHeights[lx] ?? 99;
    expect(relaxed).toBeLessThan(restUnder + (peak - restUnder) * 0.5);
    expect(
      sum(probeSeasonalSkyEngine(relaxEngine)?.ridgeHeights ?? new Float32Array(0)),
    ).toBeGreaterThan(sum(before.ridgeHeights) * 0.8);
  });

  it("reacts to brisk sweeps per scene and settles back, ignoring slow hovers", () => {
    const sweepOver = (engine: ReturnType<typeof makeEngine>, x: number, t: number) =>
      engine.handlePointerMove(x, RIDGE.y - 6, 14, 0, false, t, DT);

    const orchard = makeEngine("orchard");
    const ax = RIDGE.x + (probeFallScene(orchard)?.propAnchorX ?? 0);
    orchard.handlePointerMove(ax + 14, RIDGE.y - 6, 1, 0, false, 1, 0.1);
    run(orchard, 1);
    expect(probeFallScene(orchard)?.appleOffsets).toEqual([0, 0]);
    expect(sweepOver(orchard, ax + 14, 3)).toBe(true);
    run(orchard, 4);
    const offsets = probeFallScene(orchard)?.appleOffsets ?? [];
    expect(Math.abs(offsets[1] ?? 0)).toBeGreaterThan(1);
    expect(offsets[1] ?? 99).toBeLessThanOrEqual(6 + 1e-6);
    const settledOffsets = [...offsets];
    run(orchard, 2, 200);
    expect(probeFallScene(orchard)?.appleOffsets).toEqual(settledOffsets);
    orchard.reset();
    expect(probeFallScene(orchard)?.appleOffsets).toEqual([0, 0]);

    const woodland = makeEngine("woodland");
    sweepOver(woodland, ax - 18, 3);
    run(woodland, 1);
    expect(probeFallScene(woodland)?.hedgehogOut).toBe(0);
    run(woodland, 5, 150);
    expect(probeFallScene(woodland)?.hedgehogOut).toBe(1);

    const halloween = makeEngine("halloween");
    sweepOver(halloween, ax, 3);
    expect(probeFallScene(halloween)?.candleGutter).toBe(1);
    run(halloween, 2);
    expect(probeFallScene(halloween)?.candleGutter).toBe(0);

    const harvest = makeEngine("harvest");
    sweepOver(harvest, ax - 16, 3);
    run(harvest, 0.1);
    expect(Math.abs(probeFallScene(harvest)?.sheafSway ?? 0)).toBeGreaterThan(0.01);
    run(harvest, 6, 150);
    expect(probeFallScene(harvest)?.sheafSway).toBe(0);
  });

  it("keeps every scene's frame placements clear of control contours", () => {
    const { ctx } = createMockContext();
    const zoneSets: readonly (readonly SafeZoneRect[])[] = [
      [
        { x: 4, y: 72, w: 52, h: 48, r: 16, kind: "control" },
        { x: 538, y: 76, w: 100, h: 40, r: 12, kind: "control" },
        { x: 666, y: 72, w: 52, h: 48, r: 16, kind: "focus" },
        { x: 11, y: 12, w: 320, h: 32, r: 11, kind: "text" },
      ],
      [
        { x: 11, y: 12, w: 600, h: 32, r: 11, kind: "text" },
        { x: 636, y: 8, w: 50, h: 30, r: 12, kind: "control" },
        { x: 666, y: 72, w: 52, h: 48, r: 16, kind: "focus" },
      ],
    ];
    for (const sceneId of ALL_SCENES) {
      let accents = 0;
      for (const safeZones of zoneSets) {
        for (const width of [720, 420]) {
          for (const grow of [1, 0.42]) {
            const placements = layoutSeasonalCardFrame("fall", {
              ctx,
              width,
              height: 124,
              grow,
              isDark: true,
              safeZones,
              sceneId,
            });
            for (const p of placements) {
              if (p.kind === "drift") {
                expect(minSafeZoneDistance(p.x, p.y, safeZones).dist).toBeGreaterThanOrEqual(3);
              } else {
                expect(isAreaClearOfSafeZones(p.x, p.y, p.r, safeZones, 3)).toBe(true);
              }
            }
            accents += placements.filter((p) => p.kind === "pebble").length;
          }
        }
      }
      if (sceneId === "leaves") expect(accents).toBe(0);
      else expect(accents).toBeGreaterThan(0);
    }
  });
});
