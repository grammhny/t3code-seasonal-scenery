import { describe, expect, it } from "vite-plus/test";

import { isAreaClearOfSafeZones, minSafeZoneDistance, type SafeZoneRect } from "./safeZoneGeometry";
import { SUMMER_HOLIDAY_SCENES, SUMMER_SCENES } from "./sceneCatalog";
import {
  createSeasonalSkyEngine,
  drawSeasonalCardFrame,
  layoutSeasonalCardFrame,
  probeSeasonalSkyEngine,
} from "./seasonalEngines";
import { SUMMER_MAX_TRANSIENTS, probeSummerScene } from "./summerSeason";

const ALL_SCENES = [...SUMMER_SCENES, ...SUMMER_HOLIDAY_SCENES];
const RIDGE = { x: 16, y: 116, w: 800, cornerRadiusPx: 20 };

function mockCtx(): { ctx: CanvasRenderingContext2D; calls: Map<string, number> } {
  const calls = new Map<string, number>();
  const gradient = { addColorStop: () => {} };
  const state: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return (..._args: unknown[]) => {
        const name = String(prop);
        calls.set(name, (calls.get(name) ?? 0) + 1);
        return name.startsWith("create") ? gradient : undefined;
      };
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function makeEngine(scene?: string) {
  const engine = createSeasonalSkyEngine("summer");
  engine.resize(832, 144, RIDGE);
  if (scene) engine.setScene(scene);
  return engine;
}

function run(engine: ReturnType<typeof makeEngine>, from: number, seconds: number, dt = 1 / 30) {
  const { ctx } = mockCtx();
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) engine.stepAndDraw(ctx, from + i * dt, dt, true);
}

describe("summer scenes", () => {
  it("renders every scene animated, still (dt=0) and in the card frame, with bounded transients", () => {
    for (const scene of ALL_SCENES) {
      const engine = makeEngine(scene);
      for (const isDark of [true, false]) {
        const still = mockCtx();
        engine.stepAndDraw(still.ctx, 5, 0, isDark);
        expect((still.calls.get("fill") ?? 0) + (still.calls.get("stroke") ?? 0)).toBeGreaterThan(
          40,
        );
        const again = mockCtx();
        engine.stepAndDraw(again.ctx, 5, 0, isDark);
        expect(again.calls).toEqual(still.calls);

        const frame = mockCtx();
        drawSeasonalCardFrame("summer", {
          ctx: frame.ctx,
          width: 720,
          height: 124,
          grow: 1,
          isDark,
          sceneId: scene,
        });
        expect(frame.calls.get("fill") ?? 0).toBeGreaterThan(10);
      }

      // Long session with constant fast sweeps and sky flicks never grows past the caps.
      const { ctx } = mockCtx();
      for (let i = 0; i < 1800; i++) {
        const t = 10 + i / 30;
        engine.stepAndDraw(ctx, t, 1 / 30, i % 2 === 0);
        const x = 40 + ((i * 23) % 760);
        engine.handlePointerMove(
          x,
          i % 3 === 0 ? 50 : 108,
          24,
          i % 5 === 0 ? -40 : 0,
          false,
          t,
          0.016,
        );
        if (i % 120 === 0) engine.puff(14, 0.5);
        const probe = probeSeasonalSkyEngine(engine);
        expect(probe?.transientCount ?? 0).toBeLessThanOrEqual(SUMMER_MAX_TRANSIENTS);
      }
      expect(probeSummerScene(engine)?.activeBursts ?? 0).toBeLessThanOrEqual(2);
      engine.reset();
      expect(engine.hasActivePuffs()).toBe(false);
      expect(probeSummerScene(engine)?.scene).toBe(scene);
    }
  });

  it("falls back to the default beach for unknown ids and fades between scenes once drawing", () => {
    const engine = makeEngine("not-a-scene");
    expect(probeSummerScene(engine)?.scene).toBe("beach");
    expect(probeSeasonalSkyEngine(engine)?.anchoredSpans).toEqual([]);

    engine.setScene("sandcastle");
    expect(probeSummerScene(engine)?.scene).toBe("sandcastle");
    run(engine, 0, 1);

    // After the first frame a switch fades out, swaps, and fades in rather than popping.
    engine.setScene("tidepool");
    expect(probeSummerScene(engine)?.scene).toBe("sandcastle");
    expect(probeSummerScene(engine)?.pendingScene).toBe("tidepool");
    run(engine, 1, 0.6);
    expect(probeSummerScene(engine)?.scene).toBe("tidepool");
    expect(probeSummerScene(engine)?.pendingScene).toBeNull();

    // Reduced motion (dt=0) applies a pending switch immediately; switching back cancels it.
    engine.setScene("winter-only");
    const { ctx } = mockCtx();
    engine.stepAndDraw(ctx, 3, 0, true);
    expect(probeSummerScene(engine)?.scene).toBe("beach");
    engine.setScene("midsummer");
    engine.setScene("beach");
    expect(probeSummerScene(engine)?.pendingScene).toBeNull();
  });

  it("reserves a low sand pad for props toward the right, leaving the left and center calm", () => {
    for (const scene of ALL_SCENES) {
      const engine = makeEngine(scene);
      const probe = probeSeasonalSkyEngine(engine);
      if (!probe) throw new Error("missing probe");
      if (scene === "beach") {
        expect(probe.anchoredSpans).toEqual([]);
        continue;
      }
      expect(probe.anchoredSpans).toHaveLength(1);
      for (const span of probe.anchoredSpans) {
        expect(span.startX).toBeGreaterThan(RIDGE.w * 0.75);
        expect(span.endX).toBeLessThan(RIDGE.w - 16);
        const pad = probe.ridgeHeights.slice(span.startX + 16, span.endX - 16);
        expect(Math.max(...pad)).toBeLessThanOrEqual(6);
      }
      // Slow pushes can't heap sand back over the props.
      for (let i = 0; i < 30; i++) {
        engine.handlePointerMove(RIDGE.x + 600 + i * 3, 110, 3, 0, true, 20 + i * 0.05, 0.05);
      }
      const after = probeSeasonalSkyEngine(engine);
      const span = after?.anchoredSpans[0];
      if (!after || !span) throw new Error("missing span");
      expect(Math.max(...after.ridgeHeights.slice(span.startX + 16, span.endX - 16))).toBeLessThan(
        7.2,
      );
    }
    // Narrow composers draw no props at all.
    const narrow = createSeasonalSkyEngine("summer");
    narrow.resize(300, 144, { x: 16, y: 116, w: 280, cornerRadiusPx: 16 });
    narrow.setScene("sandcastle");
    expect(probeSeasonalSkyEngine(narrow)?.anchoredSpans).toEqual([]);
  });

  it("tumbles beach shells on a flick and lets them settle where they land", () => {
    const engine = makeEngine("beach");
    run(engine, 0, 0.5);
    const before = probeSummerScene(engine);
    const shell = before?.anchors.reduce((a, b) => (b.homeLx > a.homeLx ? b : a));
    if (!shell) throw new Error("missing anchor");
    const x = RIDGE.x + shell.homeLx;
    engine.handlePointerMove(x, 106, 14, 0, false, 1, 0.016);
    run(engine, 1, 0.1);
    const flying = probeSummerScene(engine)?.anchors.find((a) => a.homeLx === shell.homeLx);
    expect(flying?.resting).toBe(false);
    run(engine, 1.1, 4);
    const settled = probeSummerScene(engine)?.anchors.find((a) => a.homeLx === shell.homeLx);
    expect(settled?.resting).toBe(true);
    expect(Math.abs(settled?.ox ?? 0)).toBeGreaterThan(1);
    expect(Math.abs(settled?.ox ?? 0)).toBeLessThanOrEqual(24);
    expect(Math.abs(Math.sin((settled?.spin ?? 0) / 2))).toBeLessThan(0.05);
  });

  it("crumbles the sandcastle on a fast sweep, never fully, and rebuilds it over time", () => {
    const engine = makeEngine("sandcastle");
    run(engine, 0, 0.5);
    const probe = probeSummerScene(engine);
    if (!probe) throw new Error("missing probe");
    const cx = RIDGE.x + probe.propX;
    // A slow pass leaves it intact.
    engine.handlePointerMove(cx, 96, 2, 0, false, 1, 0.05);
    expect(probeSummerScene(engine)?.castleErosion.every((e) => e === 0)).toBe(true);
    for (let i = 0; i < 40; i++) engine.handlePointerMove(cx, 90, 20, 0, false, 2 + i * 0.2, 0.016);
    const hit = probeSummerScene(engine)?.castleErosion ?? [];
    expect(Math.max(...hit)).toBeGreaterThan(0.3);
    expect(Math.max(...hit)).toBeLessThan(0.621);
    expect(engine.hasActivePuffs()).toBe(true);
    run(engine, 12, 20);
    expect(probeSummerScene(engine)?.castleErosion.every((e) => e === 0)).toBe(true);
  });

  it("sends the tide-pool crab scuttling away from a fast cursor and back home later", () => {
    const engine = makeEngine("tidepool");
    run(engine, 0, 0.5);
    const probe = probeSummerScene(engine);
    if (!probe) throw new Error("missing probe");
    const crabX = RIDGE.x + probe.propX - 1;
    engine.handlePointerMove(crabX - 30, 108, 20, 0, false, 1, 0.016);
    run(engine, 1, 0.8);
    expect(probeSummerScene(engine)?.crabOffset ?? 0).toBeGreaterThan(15);
    run(engine, 2, 8);
    expect(Math.abs(probeSummerScene(engine)?.crabOffset ?? 99)).toBeLessThan(6);
    // Slow movement doesn't spook it.
    engine.handlePointerMove(crabX + 10, 108, 2, 0, false, 11, 0.05);
    run(engine, 11, 0.5);
    expect(Math.abs(probeSummerScene(engine)?.crabOffset ?? 99)).toBeLessThan(6);
  });

  it("swings the midsummer lantern and launches at most one extra firework per flick window", () => {
    const mid = makeEngine("midsummer");
    run(mid, 0, 0.5);
    const p = probeSummerScene(mid);
    if (!p) throw new Error("missing probe");
    mid.handlePointerMove(RIDGE.x + p.propX + 18, 96, 18, 0, false, 1, 0.016);
    run(mid, 1, 0.2);
    expect(Math.abs(probeSummerScene(mid)?.lanternAngle ?? 0)).toBeGreaterThan(0.02);
    run(mid, 2, 20);
    expect(Math.abs(probeSummerScene(mid)?.lanternAngle ?? 1)).toBeLessThan(0.1);

    const fw = makeEngine("fireworks");
    expect(probeSummerScene(fw)?.activeBursts).toBe(0);
    expect(fw.handlePointerMove(500, 60, 2, -30, false, 1, 0.016)).toBe(true);
    expect(probeSummerScene(fw)?.activeBursts).toBe(1);
    fw.handlePointerMove(520, 60, 2, -30, false, 1.5, 0.016);
    expect(probeSummerScene(fw)?.activeBursts).toBe(1);
  });

  it("keeps every scene's frame corner art clear of composer controls", () => {
    const zones: readonly SafeZoneRect[] = [
      { x: 4, y: 72, w: 52, h: 48, r: 16, kind: "control" },
      { x: 538, y: 76, w: 100, h: 40, r: 12, kind: "control" },
      { x: 666, y: 72, w: 52, h: 48, r: 16, kind: "focus" },
      { x: 11, y: 12, w: 600, h: 32, r: 11, kind: "text" },
      { x: 636, y: 8, w: 50, h: 30, r: 12, kind: "control" },
    ];
    const { ctx } = mockCtx();
    for (const sceneId of [...ALL_SCENES, "unknown"]) {
      for (const width of [720, 420]) {
        const placements = layoutSeasonalCardFrame("summer", {
          ctx,
          width,
          height: 124,
          grow: 1,
          safeZones: zones,
          sceneId,
        });
        expect(placements.length).toBeGreaterThan(0);
        for (const p of placements) {
          if (p.kind === "drift") {
            expect(minSafeZoneDistance(p.x, p.y, zones).dist).toBeGreaterThanOrEqual(3);
          } else {
            expect(isAreaClearOfSafeZones(p.x, p.y, p.r, zones, 3)).toBe(true);
          }
        }
      }
    }
  });
});
