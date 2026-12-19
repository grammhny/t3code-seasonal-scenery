import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_SAFE_ZONE_FEATHER_PX,
  type SafeZoneRect,
  hashSafeZones,
  isAreaClearOfSafeZones,
  measureComposerSafeZones,
  minSafeZoneDistance,
  outwardNormalRoundedRect,
  pointInsideAnySafeZone,
  punchOutSafeZones,
  safeZoneFalloffFactor,
  safeZoneFlowField,
  segmentClipAgainstSafeZones,
  serializeSafeZones,
  signedDistanceRoundedRect,
  transformSafeZonesToCorner,
} from "./safeZoneGeometry";
import {
  BASE_SNOWFALL_REFILL_PX_PER_SEC,
  FROST_DARK,
  FROST_LIGHT,
  MAX_SNOWMEN,
  SNOW_CLEAR_FULL_SPEED,
  SNOW_CLEAR_START_SPEED,
  SNOW_DARK,
  SNOW_LIGHT,
  SNOW_PUSH_MAX_SPEED,
  SNOW_PUSH_MIN_SPEED,
  SNOWMAN_KNOCK_SPEED,
  buildCornerCracks,
  buildCornerGeometry,
  classifySnowGestureSpeed,
  createSnowEngine,
  drawCardFrost,
  frostGrowForLen,
  mulberry32,
} from "./winterSceneryEngine";
import {
  WINTER_SCENERY_STORAGE_KEY,
  createWinterSceneryStore,
  readWinterSceneryEnabled,
} from "./winterSceneryStore";

function createMockCanvasContext() {
  const counts = {
    stroke: 0,
    fill: 0,
    fillRect: 0,
    arc: 0,
    moveTo: 0,
    lineTo: 0,
    translate: 0,
    clearRect: 0,
    createRadialGradient: 0,
    createLinearGradient: 0,
    destinationOutFills: 0,
    destinationOutStrokes: 0,
    roundRect: 0,
  };
  const strokeStyles: string[] = [];
  const fillStyles: string[] = [];
  const compositeOps: string[] = [];
  let currentComposite = "source-over";
  const grad = { addColorStop: () => {} };
  const ctx = {
    canvas: { width: 800, height: 200 },
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    get globalCompositeOperation() {
      return currentComposite;
    },
    set globalCompositeOperation(v: string) {
      currentComposite = v;
      compositeOps.push(v);
    },
    set fillStyle(v: unknown) {
      if (typeof v === "string") fillStyles.push(v);
    },
    set strokeStyle(v: unknown) {
      if (typeof v === "string") strokeStyles.push(v);
    },
    save: () => {},
    restore: () => {},
    translate: () => {
      counts.translate++;
    },
    scale: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {
      counts.moveTo++;
    },
    lineTo: () => {
      counts.lineTo++;
    },
    quadraticCurveTo: () => {},
    arc: () => {
      counts.arc++;
    },
    arcTo: () => {},
    ellipse: () => {},
    roundRect: () => {
      counts.roundRect++;
    },
    fillRect: () => {
      counts.fillRect++;
    },
    clearRect: () => {
      counts.clearRect++;
    },
    stroke: () => {
      counts.stroke++;
      if (currentComposite === "destination-out") {
        counts.destinationOutStrokes++;
      }
    },
    fill: () => {
      counts.fill++;
      if (currentComposite === "destination-out") {
        counts.destinationOutFills++;
      }
    },
    createRadialGradient: () => {
      counts.createRadialGradient++;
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
    strokeStyles,
    fillStyles,
    compositeOps,
  };
}

function sumRange(arr: Float32Array, start = 0, end = arr.length): number {
  let total = 0;
  for (let i = Math.max(0, start); i < Math.min(arr.length, end); i++) {
    total += arr[i] ?? 0;
  }
  return total;
}

describe("winterSceneryEngine", () => {
  it("keeps deterministic mulberry32 sequences and 42% typing melt rim", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(frostGrowForLen(0)).toBeCloseTo(1, 5);
    expect(frostGrowForLen(36)).toBeCloseTo(0.42, 5);
    expect(frostGrowForLen(120)).toBeCloseTo(0.42, 5);
  });

  it("renders all 4 corners, 3-pass ice cracks, glints, and top inner rime in dark and light palettes", () => {
    const geom = buildCornerGeometry(7, 1.0, 16);
    expect(geom.specks.length).toBeGreaterThan(1000);
    expect(geom.ferns.length).toBeGreaterThan(10);
    expect(geom.cracks.segments.length).toBeGreaterThan(20);

    for (const palette of [FROST_DARK, FROST_LIGHT]) {
      const mock = createMockCanvasContext();
      drawCardFrost({
        ctx: mock.ctx,
        width: 720,
        height: 120,
        grow: 1,
        palette,
      });
      expect(mock.counts.translate).toBeGreaterThanOrEqual(4);
      expect(mock.strokeStyles).toContain(palette.crackGlowRgba);
      expect(mock.strokeStyles).toContain(palette.crackShadowRgba);
      expect(mock.strokeStyles).toContain(`rgb(${palette.crackCoreRgb})`);
      expect(mock.counts.fillRect).toBeGreaterThan(100);
      expect(mock.counts.createLinearGradient).toBeGreaterThan(4);
    }
  });

  it("supports snow plowing, snowman cap, swipe topple, reset, and static reduced-motion frames", () => {
    const engine = createSnowEngine();
    engine.resize(720, 144, { x: 16, y: 116, w: 688, cornerRadiusPx: 16 });
    engine.setContextFraction(0.55, { snap: true });

    const before = Array.from(engine.getPileHeights());
    const touched = engine.handlePointerMove(260, 110, 16, 0, true, 10);
    expect(touched).toBe(true);
    const after = Array.from(engine.getPileHeights());
    expect(after).not.toEqual(before);

    for (const ratio of [0.18, 0.4, 0.62, 0.84, 0.5]) {
      engine.pileAndBuildSnowman(ratio);
    }
    expect(engine.getSnowmanCount()).toBe(MAX_SNOWMEN);

    const staticMock = createMockCanvasContext();
    engine.stepAndDraw(staticMock.ctx, 12, 0, SNOW_DARK);
    expect(staticMock.counts.arc).toBeGreaterThan(10);
    expect(staticMock.counts.fill).toBeGreaterThan(10);

    const lightMock = createMockCanvasContext();
    engine.stepAndDraw(lightMock.ctx, 12.016, 0.016, SNOW_LIGHT);
    expect(lightMock.counts.fill).toBeGreaterThan(10);

    const target = engine.getSnowmen()[0];
    expect(target).toBeDefined();
    if (target) {
      const idx = Math.round(target.localX);
      const baseY = 116 - (engine.getPileHeights()[idx] ?? 0);
      engine.handlePointerMove(target.x, baseY - 18, 32, 0, false, 13);
      expect(engine.getSnowmanCount()).toBe(MAX_SNOWMEN - 1);
    }

    engine.resetSnow();
    expect(engine.getSnowmanCount()).toBe(0);
  });

  it("classifies snow gesture speeds consistently across exported thresholds", () => {
    expect(SNOW_PUSH_MIN_SPEED).toBe(6);
    expect(SNOW_PUSH_MAX_SPEED).toBe(165);
    expect(SNOW_CLEAR_START_SPEED).toBe(215);
    expect(SNOW_CLEAR_FULL_SPEED).toBe(320);
    expect(SNOWMAN_KNOCK_SPEED).toBe(235);
    expect(BASE_SNOWFALL_REFILL_PX_PER_SEC).toBe(0.55);

    expect(classifySnowGestureSpeed(0)).toBe("idle");
    expect(classifySnowGestureSpeed(5.9)).toBe("idle");
    expect(classifySnowGestureSpeed(12)).toBe("push");
    expect(classifySnowGestureSpeed(140)).toBe("push");
    expect(classifySnowGestureSpeed(180)).toBe("transition");
    expect(classifySnowGestureSpeed(215)).toBe("clear");
    expect(classifySnowGestureSpeed(500)).toBe("clear");
  });

  it("handles slow plowing identically at 60Hz vs 120Hz and conserves snow mass (<= before)", () => {
    const runAtRate = (hz: number) => {
      const engine = createSnowEngine();
      engine.resize(720, 144, { x: 16, y: 116, w: 688, cornerRadiusPx: 16 });
      engine.setContextFraction(0.6, { snap: true });
      const before = Array.from(engine.getPileHeights());
      const beforeMass = sumRange(engine.getPileHeights());
      const dt = 1 / hz;
      const speed = 70; // Slow push regime (< 165 px/s)
      const steps = hz; // 1 second = 70px travel
      for (let i = 1; i <= steps; i++) {
        const x = 180 + i * speed * dt;
        engine.handlePointerMove(x, 111, speed * dt, 0, true, 1 + i * dt, dt);
      }
      const after = engine.getPileHeights();
      const afterMass = sumRange(after);
      expect(afterMass).toBeLessThanOrEqual(beforeMass + 1e-4);
      // Expect forward buildup downstream of the swipe endpoint (x=250 -> ridge idx 234 -> dep ~252)
      let maxDelta = 0;
      for (let i = 220; i < 290; i++) {
        maxDelta = Math.max(maxDelta, (after[i] ?? 0) - (before[i] ?? 0));
      }
      return { afterMass, beforeMass, maxDelta };
    };

    const r60 = runAtRate(60);
    const r120 = runAtRate(120);
    expect(r60.maxDelta).toBeGreaterThan(1.0);
    expect(r120.maxDelta).toBeGreaterThan(1.0);
    expect(Math.abs(r60.afterMass - r120.afterMass) / r60.beforeMass).toBeLessThan(0.06);
  });

  it("clears snow through the base layer on fast sweep with zero forward buildup and refills gradually", () => {
    const engine = createSnowEngine();
    engine.resize(720, 144, { x: 16, y: 116, w: 688, cornerRadiusPx: 16 });
    engine.setContextFraction(0.5, { snap: true });
    const before = Array.from(engine.getPileHeights());
    const beforeMass = sumRange(engine.getPileHeights());

    // Fast clearing sweep (~600 px/s >> SNOW_CLEAR_FULL_SPEED)
    const dt = 1 / 60;
    for (let i = 1; i <= 10; i++) {
      const x = 200 + i * 12;
      engine.handlePointerMove(x, 112, 12, 0, true, 5 + i * dt, dt);
    }

    const cleared = engine.getPileHeights();
    const afterMass = sumRange(cleared);
    expect(afterMass).toBeLessThan(beforeMass * 0.85);

    // Swept region should drop right through the base layer toward 0px
    const sweptMin = Math.min(...Array.from(cleared.slice(210, 290)));
    expect(sweptMin).toBeLessThan(0.8);

    // Zero forward mound buildup ahead of the fast sweep
    for (let i = 290; i < 360; i++) {
      expect(cleared[i] ?? 0).toBeLessThanOrEqual((before[i] ?? 0) + 0.05);
    }

    // Gradual snowfall refill: after 1s of falling snow it rises gently, after 10s it recovers strongly
    const mock = createMockCanvasContext();
    let t = 6;
    for (let f = 0; f < 60; f++) {
      engine.stepAndDraw(mock.ctx, t, dt, SNOW_DARK);
      t += dt;
    }
    const after1s = sumRange(engine.getPileHeights(), 210, 290) / 80;
    expect(after1s).toBeGreaterThan(sweptMin);
    expect(after1s).toBeLessThan(3.5);

    for (let f = 0; f < 540; f++) {
      engine.stepAndDraw(mock.ctx, t, dt, SNOW_DARK);
      t += dt;
    }
    const after10s = sumRange(engine.getPileHeights(), 210, 290) / 80;
    expect(after10s).toBeGreaterThan(after1s + 1.5);
  });

  it("keeps snowmen standing during rest/slow pass, flicks directionally on fast sweep, and respects reservedSpans", () => {
    const engine = createSnowEngine();
    engine.resize(720, 144, { x: 16, y: 116, w: 688, cornerRadiusPx: 16 });
    engine.setContextFraction(0.5, { snap: true });

    // Reserve central span for a cottage/igloo so snowmen never spawn inside it
    engine.setReservedSpans([{ startX: 300, endX: 390 }]);
    const smReserved = engine.pileAndBuildSnowman(0.5);
    expect(smReserved).not.toBeNull();
    if (smReserved) {
      expect(smReserved.localX < 282 || smReserved.localX > 408).toBe(true);
    }

    const target = engine.getSnowmen()[0];
    expect(target).toBeDefined();
    if (!target) return;

    const idx = Math.round(target.localX);
    const baseY = 116 - (engine.getPileHeights()[idx] ?? 0);

    // Slow pass (< SNOWMAN_KNOCK_SPEED) waves but NEVER knocks down the snowman
    const dt = 1 / 60;
    for (let i = 1; i <= 10; i++) {
      engine.handlePointerMove(target.x - 10 + i * 1.5, baseY - 16, 1.5, 0, false, 10 + i * dt, dt);
    }
    expect(engine.getSnowmanCount()).toBe(1);

    // Separate touch tap reset prevents synthetic jumps from knocking it down
    engine.resetPointerTracking();
    const beforeDownstream = sumRange(engine.getPileHeights(), idx + 8, idx + 36);
    const beforeUpstream = sumRange(engine.getPileHeights(), idx - 36, idx - 8);

    // Fast directed flick rightward (>= SNOWMAN_KNOCK_SPEED)
    engine.handlePointerMove(target.x - 12, baseY - 16, 0, 0, false, 20, dt);
    engine.handlePointerMove(target.x + 12, baseY - 16, 24, 0, false, 20 + dt, dt);
    expect(engine.getSnowmanCount()).toBe(0);
    expect(engine.getTopplingCount?.()).toBeGreaterThanOrEqual(4);

    // Snow mass redistributes directionally downstream (right side)
    const afterDownstream = sumRange(engine.getPileHeights(), idx + 8, idx + 36);
    const afterUpstream = sumRange(engine.getPileHeights(), idx - 36, idx - 8);
    expect(afterDownstream).toBeGreaterThan(beforeDownstream + 10);
    expect(afterDownstream - beforeDownstream).toBeGreaterThan(afterUpstream - beforeUpstream);

    // Invoke optional onBeforeFrontDrift hook cleanly during stepAndDraw
    let hookCalled = false;
    const mock = createMockCanvasContext();
    engine.stepAndDraw(mock.ctx, 20.05, 0.016, SNOW_DARK, () => {
      hookCalled = true;
    });
    expect(hookCalled).toBe(true);
  });
});

describe("safeZoneGeometry", () => {
  const sampleZones: SafeZoneRect[] = [
    { x: 20, y: 18, w: 120, h: 32, r: 8, kind: "text" },
    { x: 560, y: 74, w: 56, h: 38, r: 19, kind: "focus" },
    { x: 620, y: 74, w: 48, h: 38, r: 19, kind: "control" },
  ];

  it("computes exact SDF, outward normals, corner transforms, clipping, hashing, and destination-out punch-out", () => {
    const z = sampleZones[0]!;
    expect(signedDistanceRoundedRect(z.x + z.w / 2, z.y + z.h / 2, z)).toBeLessThan(0);
    expect(signedDistanceRoundedRect(z.x - 10, z.y + z.h / 2, z)).toBeCloseTo(10, 4);
    expect(outwardNormalRoundedRect(z.x - 5, z.y + z.h / 2, z).x).toBeCloseTo(-1, 3);
    expect(pointInsideAnySafeZone(z.x + 10, z.y + 10, sampleZones)).toBe(true);
    expect(pointInsideAnySafeZone(300, 40, sampleZones)).toBe(false);

    const clipped = segmentClipAgainstSafeZones(5, z.y + 16, 100, z.y + 16, sampleZones);
    expect(clipped).not.toBeNull();
    if (clipped) {
      expect(clipped.x).toBeLessThanOrEqual(z.x);
      expect(pointInsideAnySafeZone(clipped.x, clipped.y, sampleZones)).toBe(false);
    }
    expect(segmentClipAgainstSafeZones(z.x + 10, z.y + 10, z.x + 40, z.y + 10, sampleZones)).toBeNull();

    // Transform into top-right corner local coordinates (tx=720, ty=0, sx=-1, sy=1)
    const localTR = transformSafeZonesToCorner(sampleZones, 720, 0, -1, 1, 200);
    expect(localTR.length).toBeGreaterThanOrEqual(2);
    for (const lz of localTR) {
      expect(lz.w).toBeGreaterThan(0);
      expect(lz.h).toBeGreaterThan(0);
    }

    expect(serializeSafeZones(sampleZones)).toBe(serializeSafeZones(sampleZones));
    expect(hashSafeZones(sampleZones)).toBe(hashSafeZones(sampleZones));
    expect(hashSafeZones(sampleZones)).not.toBe(hashSafeZones([]));

    const mock = createMockCanvasContext();
    punchOutSafeZones(mock.ctx, sampleZones);
    expect(mock.compositeOps).toContain("destination-out");
    // 11 nested smoothstep outer feather fills + 1 exact inner fill = 12 fills per zone, 0 strokes
    expect(mock.counts.destinationOutFills).toBe(sampleZones.length * 12);
    expect(mock.counts.destinationOutStrokes).toBe(0);

    // Shared contour-molding math helpers
    expect(DEFAULT_SAFE_ZONE_FEATHER_PX).toBe(24);
    expect(minSafeZoneDistance(z.x - 10, z.y + 16, sampleZones).dist).toBeCloseTo(10, 3);
    expect(minSafeZoneDistance(z.x + 10, z.y + 16, sampleZones).dist).toBeLessThan(0);
    expect(safeZoneFalloffFactor(z.x + 10, z.y + 16, sampleZones, 24)).toBe(0);
    expect(safeZoneFalloffFactor(z.x - 12, z.y + 16, sampleZones, 24)).toBeCloseTo(0.5, 3);
    expect(safeZoneFalloffFactor(z.x - 30, z.y + 16, sampleZones, 24)).toBe(1);
    const flow = safeZoneFlowField(z.x - 10, z.y + 16, 1, 0, sampleZones, 38);
    expect(flow.strength).toBeGreaterThan(0.4);
    expect(flow.headOn).toBeGreaterThan(0.9);
    expect(Math.abs(flow.dirY)).toBeGreaterThan(0.5);
    expect(isAreaClearOfSafeZones(z.x - 5, z.y + 16, 8, sampleZones, 3)).toBe(false);
    expect(isAreaClearOfSafeZones(z.x - 20, z.y + 16, 8, sampleZones, 3)).toBe(true);
  });

  it("measures sibling .text-placeholder Range client rects accurately when editor is empty (including wrapped lines)", () => {
    const prevDoc = globalThis.document;
    const prevGetComputedStyle = globalThis.getComputedStyle;
    const prevNodeFilter = globalThis.NodeFilter;
    const prevTextarea = globalThis.HTMLTextAreaElement;
    const prevInput = globalThis.HTMLInputElement;
    try {
      class StubTextarea {}
      class StubInput {}
      Object.defineProperty(globalThis, "HTMLTextAreaElement", {
        value: StubTextarea,
        configurable: true,
      });
      Object.defineProperty(globalThis, "HTMLInputElement", {
        value: StubInput,
        configurable: true,
      });
      const placeholderTextNode = {
        textContent: "Ask anything. @ files, $ skills, / commands",
        parentElement: null as unknown as HTMLElement,
      };
      const fakePlaceholderEl = {
        hidden: false,
        classList: { contains: () => false },
        getAttribute: () => null,
        hasAttribute: () => false,
        parentElement: null as unknown as HTMLElement,
        getBoundingClientRect: () => ({ left: 16, top: 16, right: 360, bottom: 60, width: 344, height: 44 }),
      };
      placeholderTextNode.parentElement = fakePlaceholderEl as unknown as HTMLElement;

      const fakeParent = {
        hidden: false,
        classList: { contains: () => false },
        getAttribute: () => null,
        hasAttribute: () => false,
        parentElement: null as unknown as HTMLElement,
        querySelector: (sel: string) =>
          sel === ".text-placeholder" ? (fakePlaceholderEl as unknown as HTMLElement) : null,
      };
      const fakeEditor = {
        hidden: false,
        innerText: "",
        textContent: "",
        classList: { contains: () => false },
        getAttribute: (name: string) =>
          name === "aria-placeholder" ? "Ask anything. @ files, $ skills, / commands" : null,
        hasAttribute: () => false,
        parentElement: fakeParent as unknown as HTMLElement,
        querySelector: () => null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ left: 16, top: 16, right: 360, bottom: 60, width: 344, height: 44 }),
      };
      fakePlaceholderEl.parentElement = fakeParent as unknown as HTMLElement;

      const fakeCard = {
        hidden: false,
        classList: { contains: () => false },
        getAttribute: () => null,
        hasAttribute: () => false,
        parentElement: null,
        querySelector: (sel: string) =>
          sel === '[data-testid="composer-editor"]' ? (fakeEditor as unknown as HTMLElement) : null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 382, bottom: 112, width: 382, height: 112 }),
      };
      fakeParent.parentElement = fakeCard as unknown as HTMLElement;

      let walkerIdx = 0;
      Object.defineProperty(globalThis, "NodeFilter", {
        value: { SHOW_TEXT: 4 },
        configurable: true,
      });
      Object.defineProperty(globalThis, "getComputedStyle", {
        value: () => ({
          display: "block",
          visibility: "visible",
          opacity: "1",
          position: "relative",
          overflow: "visible",
          clip: "auto",
          clipPath: "none",
          borderTopLeftRadius: "8px",
          content: "none",
          font: "14px sans-serif",
          lineHeight: "20px",
          fontSize: "14px",
        }),
        configurable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: {
          activeElement: null,
          createElement: () => ({ getContext: () => null }),
          createTreeWalker: () => ({
            nextNode: () => (walkerIdx++ === 0 ? placeholderTextNode : null),
          }),
          createRange: () => ({
            selectNodeContents: () => {},
            getClientRects: () => [
              { left: 16, top: 18, right: 336, bottom: 36, width: 320, height: 18 },
              { left: 16, top: 40, right: 120, bottom: 58, width: 104, height: 18 },
            ],
          }),
        },
        configurable: true,
      });

      const zones = measureComposerSafeZones(fakeCard as unknown as HTMLElement);
      expect(zones.length).toBe(2);
      expect(zones[0]?.kind).toBe("text");
      // Line 1 covers the full placeholder width (right >= 336 + padX = 343), NOT 0.72 * 344 = 248!
      expect((zones[0]?.x ?? 0) + (zones[0]?.w ?? 0)).toBeGreaterThanOrEqual(343);
      // Line 2 covers only the wrapped second line footprint, keeping right void open.
      expect((zones[1]?.x ?? 0) + (zones[1]?.w ?? 0)).toBeLessThan(140);
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDoc, configurable: true });
      Object.defineProperty(globalThis, "getComputedStyle", {
        value: prevGetComputedStyle,
        configurable: true,
      });
      Object.defineProperty(globalThis, "NodeFilter", { value: prevNodeFilter, configurable: true });
      Object.defineProperty(globalThis, "HTMLTextAreaElement", {
        value: prevTextarea,
        configurable: true,
      });
      Object.defineProperty(globalThis, "HTMLInputElement", {
        value: prevInput,
        configurable: true,
      });
    }
  });

  it("bends and clips corner cracks outside safe zones and filters nearby glints across dark/light and narrow/wide", () => {
    const scenarios = [
      { w: 720, h: 120, palette: FROST_DARK, zones: sampleZones },
      { w: 720, h: 120, palette: FROST_LIGHT, zones: sampleZones },
      {
        w: 360,
        h: 112,
        palette: FROST_DARK,
        zones: [
          { x: 16, y: 16, w: 200, h: 28, r: 8, kind: "text" as const },
          { x: 250, y: 64, w: 94, h: 40, r: 20, kind: "focus" as const },
        ],
      },
    ];

    for (const sc of scenarios) {
      const localTR = transformSafeZonesToCorner(sc.zones, sc.w, 0, -1, 1, 220);
      const cracks = buildCornerCracks(7, 1.0, 16, localTR);
      for (const seg of cracks.segments) {
        expect(pointInsideAnySafeZone(seg.x0, seg.y0, localTR)).toBe(false);
        expect(pointInsideAnySafeZone(seg.x1, seg.y1, localTR)).toBe(false);
        if (seg.taper1 !== undefined) {
          expect(seg.taper1).toBeGreaterThanOrEqual(0);
          expect(seg.taper1).toBeLessThanOrEqual(1);
        }
      }
      for (const g of cracks.glints) {
        expect(isAreaClearOfSafeZones(g.x, g.y, g.size + 4, localTR, 0)).toBe(true);
      }

      const mock = createMockCanvasContext();
      drawCardFrost({
        ctx: mock.ctx,
        width: sc.w,
        height: sc.h,
        grow: 1,
        palette: sc.palette,
        safeZones: sc.zones,
      });
      expect(mock.compositeOps).toContain("destination-out");
      expect(mock.counts.destinationOutFills).toBe(sc.zones.length * 12);
    }
  });
});

describe("winterSceneryStore", () => {
  it("defaults enabled and persists strictly in local storage", () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => {
        backing.set(key, value);
      },
    };
    expect(readWinterSceneryEnabled(storage)).toBe(true);
    const store = createWinterSceneryStore(storage);
    let changes = 0;
    const stop = store.subscribe(() => {
      changes++;
    });
    store.setEnabled(false);
    expect(store.getSnapshot()).toBe(false);
    expect(backing.get(WINTER_SCENERY_STORAGE_KEY)).toBe("false");
    expect(store.toggle()).toBe(true);
    expect(backing.get(WINTER_SCENERY_STORAGE_KEY)).toBe("true");
    expect(changes).toBe(2);
    stop();
  });
});
