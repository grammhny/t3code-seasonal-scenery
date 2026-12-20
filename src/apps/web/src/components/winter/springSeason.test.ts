import { describe, expect, it } from "vite-plus/test";

import { SPRING_HOLIDAY_SCENES, SPRING_SCENES } from "./sceneCatalog";
import { minSafeZoneDistance, type SafeZoneRect } from "./safeZoneGeometry";
import {
  createSeasonalSkyEngine,
  layoutSeasonalCardFrame,
  probeSeasonalSkyEngine,
} from "./seasonalEngines";
import { probeSpringScene, springPropAnchorLx } from "./springSeason";

const ALL_SCENES = [...SPRING_SCENES, ...SPRING_HOLIDAY_SCENES];
const RIDGE = { x: 16, y: 116, w: 800, cornerRadiusPx: 20 };

function createCountingContext() {
  const counts = { fill: 0, stroke: 0, createRadialGradient: 0 };
  const grad = { addColorStop: () => {} };
  const noop = () => {};
  const ctx = {
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalCompositeOperation: "source-over",
    fillStyle: "",
    strokeStyle: "",
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    clip: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fillRect: noop,
    clearRect: noop,
    fill: () => {
      counts.fill++;
    },
    stroke: () => {
      counts.stroke++;
    },
    createRadialGradient: () => {
      counts.createRadialGradient++;
      return grad;
    },
    createLinearGradient: () => grad,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, counts };
}

function makeEngine(scene: string) {
  const engine = createSeasonalSkyEngine("spring");
  engine.resize(832, 144, RIDGE);
  engine.setScene(scene);
  return engine;
}

function run(
  engine: ReturnType<typeof makeEngine>,
  ctx: CanvasRenderingContext2D,
  frames: number,
  t0 = 0,
): number {
  let t = t0;
  for (let i = 0; i < frames; i++) engine.stepAndDraw(ctx, (t += 1 / 60), 1 / 60, i % 2 === 0);
  return t;
}

function propGroundY(): number {
  return RIDGE.y - 3;
}

describe("spring scenes", () => {
  it("renders every scene animated, still and after a long busy session with bounded counts", () => {
    for (const scene of ALL_SCENES) {
      const { ctx, counts } = createCountingContext();
      const engine = makeEngine(scene);
      engine.stepAndDraw(ctx, 0, 0, true);
      expect(counts.fill).toBeGreaterThan(40);
      let t = run(engine, ctx, 60);
      const anchor = RIDGE.x + springPropAnchorLx(RIDGE.w);
      for (let i = 0; i < 2400; i++) {
        if (i % 3 === 0) engine.puff(8, 0);
        const x = i % 2 === 0 ? anchor - 30 + (i % 60) : 100 + (i % 600);
        engine.handlePointerMove(x, 104, 24, -3, i % 7 === 0, t, 0.016);
        engine.stepAndDraw(ctx, (t += 1 / 60), 1 / 60, true);
      }
      const probe = probeSeasonalSkyEngine(engine);
      const spring = probeSpringScene(engine);
      expect(probe?.ambientCount).toBe(10);
      expect(probe?.transientCount).toBeLessThanOrEqual(44);
      expect(spring?.activeRipples).toBeLessThanOrEqual(6);
      expect(spring?.activeDrops).toBeLessThanOrEqual(3);
      // Quiet time lets every cleared petal resettle.
      run(engine, ctx, 900, t);
      expect(probeSpringScene(engine)?.clearedPetalCount).toBe(0);
      expect(probeSeasonalSkyEngine(engine)?.transientCount).toBe(0);
    }
  });

  it("draws a complete still prop at dt = 0 and keeps the default scene's cost close to today", () => {
    const blossom = createCountingContext();
    makeEngine("blossom").stepAndDraw(blossom.ctx, 0, 0, false);
    for (const scene of ALL_SCENES) {
      const { ctx, counts } = createCountingContext();
      const engine = makeEngine(scene);
      engine.stepAndDraw(ctx, 0, 0, false);
      const spring = probeSpringScene(engine);
      expect(spring?.propScene).toBe(scene);
      expect(spring?.propAlpha).toBe(scene === "blossom" ? 0 : 1);
      if (scene !== "blossom") expect(counts.fill).toBeGreaterThan(blossom.counts.fill * 0.8);
      expect(counts.createRadialGradient).toBeLessThanOrEqual(3);
    }
  });

  it("switches scenes with a cross-fade and falls back to blossom for unknown ids", () => {
    const { ctx } = createCountingContext();
    const engine = makeEngine("blossom");
    run(engine, ctx, 10);
    engine.setScene("tulips");
    run(engine, ctx, 4);
    const mid = probeSpringScene(engine);
    expect(mid?.propScene).toBe("tulips");
    expect(mid?.propAlpha).toBeGreaterThan(0);
    expect(mid?.propAlpha).toBeLessThan(1);
    run(engine, ctx, 30);
    expect(probeSpringScene(engine)?.propAlpha).toBe(1);

    engine.setScene("easter");
    run(engine, ctx, 4);
    expect(probeSpringScene(engine)?.propScene).toBe("tulips");
    run(engine, ctx, 40);
    expect(probeSpringScene(engine)).toMatchObject({ propScene: "easter", propAlpha: 1 });

    for (const bogus of ["igloo", "beach", "", "TULIPS"]) {
      engine.setScene(bogus);
      run(engine, ctx, 40);
      expect(probeSpringScene(engine)).toMatchObject({ scene: "blossom", propAlpha: 0 });
      expect(probeSeasonalSkyEngine(engine)?.anchoredSpans).toEqual([]);
      engine.setScene("showers");
      run(engine, ctx, 40);
    }
    engine.reset();
    engine.stepAndDraw(ctx, 99, 1 / 60, true);
    expect(probeSpringScene(engine)?.scene).toBe("showers");
  });

  it("reserves a right-of-center span inside the ridge for props", () => {
    for (const w of [320, 520, 800, 1200]) {
      const { ctx } = createCountingContext();
      for (const scene of ALL_SCENES) {
        const engine = createSeasonalSkyEngine("spring");
        engine.resize(w + 32, 144, { ...RIDGE, w });
        engine.setScene(scene);
        engine.stepAndDraw(ctx, 0, 0, true);
        const spans = probeSeasonalSkyEngine(engine)?.anchoredSpans ?? [];
        if (scene === "blossom") {
          expect(spans).toEqual([]);
          continue;
        }
        expect(spans).toHaveLength(1);
        const span = spans[0];
        expect(span?.startX).toBeGreaterThan(w * 0.6);
        expect(span?.endX).toBeLessThan(w - 12);
      }
    }
    const narrow = createSeasonalSkyEngine("spring");
    narrow.resize(300, 144, { ...RIDGE, w: 280 });
    narrow.setScene("tulips");
    expect(probeSeasonalSkyEngine(narrow)?.anchoredSpans).toEqual([]);
  });

  it("gathers open-ground petals under a slow sweep and scatters them on a quick flick", () => {
    const { ctx } = createCountingContext();
    const engine = makeEngine("blossom");
    let t = run(engine, ctx, 30);
    const near = (xs: readonly number[], c: number) => xs.filter((x) => Math.abs(x - c) < 8);
    const before = probeSpringScene(engine)?.openPetalXs ?? [];
    for (let s = 0; s < 120; s++) {
      engine.handlePointerMove(RIDGE.x + 284 + s * 1.5, 112, 1.5, 0, false, t, 0.016);
      engine.stepAndDraw(ctx, (t += 1 / 60), 1 / 60, true);
    }
    const end = 284 + 119 * 1.5;
    const gathered = probeSpringScene(engine)?.openPetalXs ?? [];
    expect(near(gathered, end).length).toBeGreaterThan(near(before, end).length + 1);
    expect(probeSpringScene(engine)?.clearedPetalCount).toBe(0);

    for (let s = 0; s < 12; s++) {
      engine.handlePointerMove(RIDGE.x + end - 60 + s * 12, 112, 12, 0, false, t, 0.016);
      engine.stepAndDraw(ctx, (t += 1 / 60), 1 / 60, true);
    }
    expect(probeSpringScene(engine)?.clearedPetalCount).toBeGreaterThan(2);
    expect(probeSeasonalSkyEngine(engine)?.transientCount).toBeGreaterThan(0);

    run(engine, ctx, 60 * 40, t);
    const settled = probeSpringScene(engine)?.openPetalXs ?? [];
    expect(probeSpringScene(engine)?.clearedPetalCount).toBe(0);
    expect(near(settled, end).length).toBeLessThanOrEqual(near(before, end).length + 1);
  });

  it("props respond to the cursor: tulips sway, puddle ripples, bunny ducks and returns", () => {
    const anchor = RIDGE.x + springPropAnchorLx(RIDGE.w);
    const { ctx } = createCountingContext();

    const tulips = makeEngine("tulips");
    let t = run(tulips, ctx, 30);
    tulips.handlePointerMove(anchor + 4, propGroundY() - 27, 6, 0, false, t, 0.05);
    tulips.stepAndDraw(ctx, (t += 1 / 60), 1 / 60, true);
    expect(probeSpringScene(tulips)?.maxPropSway).toBeGreaterThan(0);
    run(tulips, ctx, 300, t);
    expect(probeSpringScene(tulips)?.maxPropSway).toBe(0);

    const showers = makeEngine("showers");
    t = run(showers, ctx, 30);
    const ripplesBefore = probeSpringScene(showers)?.activeRipples ?? 0;
    showers.handlePointerMove(anchor + 5, propGroundY() - 2, 3, 0, false, t, 0.05);
    expect(probeSpringScene(showers)?.activeRipples).toBe(ripplesBefore + 1);

    const easter = makeEngine("easter");
    t = run(easter, ctx, 30);
    easter.handlePointerMove(anchor + 10, propGroundY() - 8, 2, 0, false, t, 0.05);
    run(easter, ctx, 20, t);
    expect(probeSpringScene(easter)?.bunnyDuck).toBe(0);
    easter.handlePointerMove(anchor + 10, propGroundY() - 8, 30, 0, false, t, 0.016);
    t = run(easter, ctx, 20, t);
    expect(probeSpringScene(easter)?.bunnyDuck).toBe(1);
    run(easter, ctx, 60 * 5, t);
    expect(probeSpringScene(easter)?.bunnyDuck).toBe(0);
  });

  it("keeps every scene's frame placements clear of safe zones", () => {
    const { ctx } = createCountingContext();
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
        { x: 560, y: 48, w: 64, h: 22, r: 8, kind: "attachment" },
      ],
    ];
    for (const sceneId of ALL_SCENES) {
      for (const safeZones of zoneSets) {
        const placements = layoutSeasonalCardFrame("spring", {
          ctx,
          width: 720,
          height: 124,
          grow: 1,
          isDark: true,
          sceneId,
          safeZones,
        });
        expect(placements.length).toBeGreaterThan(0);
        for (const p of placements) {
          if (p.kind === "drift") continue;
          expect(minSafeZoneDistance(p.x, p.y, safeZones).dist - p.r).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});
