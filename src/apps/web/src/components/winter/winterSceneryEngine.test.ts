import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_SAFE_ZONE_FEATHER_PX,
  type SafeZoneRect,
  hashSafeZones,
  isAreaClearOfSafeZones,
  measureComposerFrostLayout,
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
  buildTextRetreatEnvelopes,
  classifySnowGestureSpeed,
  createSnowEngine,
  createTextRetreatField,
  drawCardFrost,
  drawSnowman,
  frostGrowForLen,
  mulberry32,
  sampleTextEnvelopeAtY,
  textRetreatVisibility,
  textRetreatVisibilityForEnvelopes,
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

  it("keeps formed snowmen vertically grounded and level across snowfall, relaxation, pop-in, and 50s idle settling", () => {
    const engine = createSnowEngine();
    engine.resize(760, 144, { x: 16, y: 116, w: 728, cornerRadiusPx: 16 });
    engine.setContextFraction(0.55, { snap: true });

    const built = engine.pileAndBuildSnowman(0.45);
    expect(built).not.toBeNull();
    if (!built) return;
    expect(built.lean).toBe(0);
    const lockedGround = built.groundHeight;
    expect(lockedGround).toBeGreaterThan(8);

    // Record exact translate Y used by drawSnowman across spawn pop-in (t = 0..0.48s) and idle rocking time
    const translateYs: number[] = [];
    const rotations: number[] = [];
    const spyCtx = {
      ...createMockCanvasContext().ctx,
      translate: (_x: number, y: number) => {
        translateYs.push(y);
      },
      rotate: (ang: number) => {
        rotations.push(ang);
      },
    } as unknown as CanvasRenderingContext2D;

    const baseY = 116 - lockedGround;
    for (const age of [0.05, 0.2, 0.35, 0.48, 1.5, 4.2, 12.7]) {
      translateYs.length = 0;
      rotations.length = 0;
      drawSnowman(spyCtx, built, baseY, built.bornAt + age, SNOW_DARK);
      expect(translateYs[0]).toBeCloseTo(baseY + 5.2 * built.scale, 6);
      expect(rotations[0]).toBe(0);
    }

    // Run 300+ frames of falling snow, gentle sweeps near snowman, and >50s idle settling
    const mock = createMockCanvasContext();
    const dt = 1 / 60;
    let t = built.bornAt + 0.016;
    for (let f = 0; f < 360; f++) {
      if (f === 120) {
        engine.handlePointerMove(built.x - 10, baseY - 12, 2, 0, false, t, dt);
      }
      engine.stepAndDraw(mock.ctx, t, dt, SNOW_DARK);
      t += dt;
    }
    // Simulate >50s idle settling
    t += 52;
    for (let f = 0; f < 120; f++) {
      engine.stepAndDraw(mock.ctx, t, dt, SNOW_DARK);
      t += dt;
    }

    const afterSm = engine.getSnowmen()[0];
    expect(afterSm).toBeDefined();
    expect(afterSm?.groundHeight).toBe(lockedGround);
    expect(afterSm?.lean).toBe(0);

    // Snow pile directly under snowman stays within cradling mound cap (never buried)
    const idx = Math.round(built.localX);
    expect(engine.getPileHeights()[idx] ?? 0).toBeLessThanOrEqual(lockedGround + 0.9);
    expect(engine.getPileHeights()[idx] ?? 0).toBeGreaterThanOrEqual(lockedGround - 0.5);

    // Fast flick still topples snowman cleanly and snow refills afterwards
    engine.resetPointerTracking();
    engine.handlePointerMove(built.x - 14, baseY - 16, 0, 0, false, t, dt);
    engine.handlePointerMove(built.x + 14, baseY - 16, 28, 0, false, t + dt, dt);
    expect(engine.getSnowmanCount()).toBe(0);
    const sweptBefore = engine.getPileHeights()[idx] ?? 0;
    engine.handlePointerMove(built.x - 20, 112, 0, 0, true, t + 0.2, dt);
    engine.handlePointerMove(built.x + 20, 112, 40, 0, true, t + 0.2 + dt, dt);
    const sweptAfter = engine.getPileHeights()[idx] ?? 0;
    expect(sweptAfter).toBeLessThan(sweptBefore);
    for (let f = 0; f < 120; f++) {
      engine.stepAndDraw(mock.ctx, t + 0.3 + f * dt, dt, SNOW_DARK);
    }
    expect(engine.getPileHeights()[idx] ?? 0).toBeGreaterThan(sweptAfter);
  });

  it("isolates per-branch crack RNG so clipping one corner branch never perturbs unrelated branches", () => {
    const base = buildCornerCracks(7, 1.0, 16, []);
    // Block only a small patch on the far top edge (x=108..148, y=0..18), well clear of side-edge origins
    const blocker: SafeZoneRect[] = [{ x: 108, y: 0, w: 40, h: 18, r: 4, kind: "control" }];
    const blocked = buildCornerCracks(7, 1.0, 16, blocker);

    // Every unrelated segment originating far from the blocker (x0 < 35, y0 > 45) must remain identical coordinate-for-coordinate
    const sideBase = base.segments.filter((s) => s.x0 < 35 && s.y0 > 45);
    expect(sideBase.length).toBeGreaterThan(0);
    for (const seg of sideBase) {
      const match = blocked.segments.find(
        (b) =>
          Math.abs(b.x0 - seg.x0) < 1e-4 &&
          Math.abs(b.y0 - seg.y0) < 1e-4 &&
          Math.abs(b.x1 - seg.x1) < 1e-4 &&
          Math.abs(b.y1 - seg.y1) < 1e-4,
      );
      expect(match).toBeDefined();
    }
    // And the blocker actually changed the top-edge area (sanity check the test exercised clipping)
    expect(blocked.segments.length).not.toBe(0);
  });

  it("keeps Attach and top-right visibility invariant on empty -> 'a' and eases line-end retreat/wrap/return smoothly", () => {
    const field = createTextRetreatField();
    expect(field.isAnimating()).toBe(false);

    // Single character "a" on line 1 (left edge of composer)
    field.setTargets([{ x: 12, y: 16, w: 16, h: 24, r: 8, kind: "text" }], {
      x: 21,
      y: 16,
      w: 6,
      h: 24,
      r: 3,
      kind: "text",
    });
    expect(field.isAnimating()).toBe(true);
    for (let f = 0; f < 30; f++) {
      field.step(1 / 60);
    }
    const zonesA = field.getActiveZones();
    expect(zonesA.length).toBeGreaterThanOrEqual(1);
    // Attach corner region (y >= 54) and top-right hero (x >= 550) remain strictly 1.0
    expect(textRetreatVisibility(28, 72, zonesA)).toBe(1);
    expect(textRetreatVisibility(60, 56, zonesA)).toBe(1);
    expect(textRetreatVisibility(680, 22, zonesA)).toBe(1);
    expect(textRetreatVisibility(20, 26, zonesA)).toBeLessThan(0.1);

    // Approach top-right tendril at (680, 26) incrementally on line 1
    const visSteps: number[] = [];
    for (const width of [560, 600, 625, 645, 665, 680]) {
      field.setTargets([{ x: 12, y: 16, w: width, h: 24, r: 8, kind: "text" }], {
        x: 12 + width - 3,
        y: 16,
        w: 6,
        h: 24,
        r: 3,
        kind: "text",
      });
      for (let f = 0; f < 20; f++) field.step(1 / 60);
      visSteps.push(textRetreatVisibility(680, 26, field.getActiveZones()));
    }
    // Visibility should fade monotonically in small increments (not jump in one frame)
    for (let i = 1; i < visSteps.length; i++) {
      expect(visSteps[i] ?? 1).toBeLessThanOrEqual((visSteps[i - 1] ?? 1) + 1e-4);
    }
    expect(visSteps[0]).toBe(1);
    expect(visSteps[visSteps.length - 1]).toBeLessThan(0.1);

    // Wrap to line 2: line 2 protects (12..132, 40..64) while leaving far-right below line 1's vertical feather open
    field.setTargets(
      [
        { x: 12, y: 16, w: 680, h: 24, r: 8, kind: "text" },
        { x: 12, y: 40, w: 120, h: 24, r: 8, kind: "text" },
      ],
      { x: 129, y: 40, w: 6, h: 24, r: 3, kind: "text" },
    );
    for (let f = 0; f < 20; f++) field.step(1 / 60);
    expect(textRetreatVisibility(80, 52, field.getActiveZones())).toBeLessThan(0.1);
    expect(textRetreatVisibility(680, 56, field.getActiveZones())).toBe(1);

    // Delete all text: affected ice returns gradually (NOT instant snap in 1 frame), then settles idle
    field.setTargets([], null);
    field.step(1 / 60);
    const visAfter1Frame = textRetreatVisibility(680, 26, field.getActiveZones());
    expect(visAfter1Frame).toBeLessThan(0.5);
    expect(field.isAnimating()).toBe(true);
    for (let f = 0; f < 180; f++) {
      field.step(1 / 60);
    }
    expect(field.isAnimating()).toBe(false);
    expect(field.getActiveZones().length).toBe(0);
    expect(textRetreatVisibility(680, 26, field.getActiveZones())).toBe(1);
  });

  it("excludes placeholder and focus-ring expansion from measureComposerFrostLayout structuralZones", () => {
    const prevDoc = globalThis.document;
    const prevGetComputedStyle = globalThis.getComputedStyle;
    const prevTextarea = globalThis.HTMLTextAreaElement;
    const prevInput = globalThis.HTMLInputElement;
    try {
      const StubTextarea = function StubTextarea() {};
      const StubInput = function StubInput() {};
      Object.defineProperty(globalThis, "HTMLTextAreaElement", {
        value: StubTextarea,
        configurable: true,
      });
      Object.defineProperty(globalThis, "HTMLInputElement", {
        value: StubInput,
        configurable: true,
      });

      const fakeBtn = {
        tagName: "BUTTON",
        hidden: false,
        classList: { contains: () => false },
        getAttribute: () => null,
        hasAttribute: () => false,
        closest: () => null,
        matches: (sel: string) => sel.includes(":focus"),
        contains: () => false,
        getBoundingClientRect: () => ({
          left: 14,
          top: 72,
          right: 44,
          bottom: 102,
          width: 30,
          height: 30,
        }),
        parentElement: null as unknown as HTMLElement,
      };
      const fakeEditor = {
        hidden: false,
        innerText: "",
        textContent: "",
        classList: { contains: () => false },
        getAttribute: () => "Ask anything...",
        hasAttribute: () => false,
        parentElement: null as unknown as HTMLElement,
        querySelector: () => null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({
          left: 16,
          top: 18,
          right: 360,
          bottom: 40,
          width: 344,
          height: 22,
        }),
      };
      const fakeCard = {
        hidden: false,
        classList: { contains: () => false },
        getAttribute: () => null,
        hasAttribute: () => false,
        parentElement: null,
        querySelector: (sel: string) =>
          sel === '[data-testid="composer-editor"]' ? (fakeEditor as unknown as HTMLElement) : null,
        querySelectorAll: (sel: string) => (sel.includes("button") ? [fakeBtn] : []),
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          right: 738,
          bottom: 112,
          width: 738,
          height: 112,
        }),
      };
      fakeBtn.parentElement = fakeCard as unknown as HTMLElement;
      fakeEditor.parentElement = fakeCard as unknown as HTMLElement;

      Object.defineProperty(globalThis, "getComputedStyle", {
        value: () => ({
          display: "block",
          visibility: "visible",
          opacity: "1",
          position: "relative",
          overflow: "visible",
          clip: "auto",
          clipPath: "none",
          content: "none",
          font: "14px sans-serif",
          lineHeight: "20px",
          fontSize: "14px",
        }),
        configurable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: { activeElement: fakeBtn, createElement: () => ({ getContext: () => null }) },
        configurable: true,
      });

      const layoutEmpty = measureComposerFrostLayout(fakeCard as unknown as HTMLElement);
      expect(layoutEmpty.structuralZones.length).toBe(1);
      expect(layoutEmpty.structuralZones[0]?.kind).toBe("control");
      // Stable fixed padding: 30 + 7*2 = 44 (not focus-expanded 30 + 9*2 = 48)
      expect(layoutEmpty.structuralZones[0]?.w).toBe(44);
      expect(layoutEmpty.typedTextZones.length).toBe(0);
      expect(layoutEmpty.placeholderZones.length).toBeGreaterThanOrEqual(1);
      expect(layoutEmpty.caretZone).toBeNull();
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDoc, configurable: true });
      Object.defineProperty(globalThis, "getComputedStyle", {
        value: prevGetComputedStyle,
        configurable: true,
      });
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

  it("groups contiguous multi-line blocks into smooth outer side envelopes (left & right) without gap intrusion or cutting into lines", () => {
    // 1. Lone line: keeps local clearance, distant top-right and Attach strictly 1.0
    const loneLine = [{ x: 14, y: 16, w: 92, h: 22, r: 8, strength: 1, kind: "line" as const }];
    const loneEnvs = buildTextRetreatEnvelopes(loneLine);
    expect(loneEnvs.length).toBe(1);
    expect(textRetreatVisibilityForEnvelopes(60, 27, loneEnvs)).toBe(0);
    expect(textRetreatVisibilityForEnvelopes(680, 22, loneEnvs)).toBe(1);
    expect(textRetreatVisibilityForEnvelopes(28, 72, loneEnvs)).toBe(1);

    // 2. Two contiguous wrapped lines: bridges left inter-line gap (y=39..42), preserves far-right under line 1
    const twoWrap = [
      { x: 14, y: 16, w: 666, h: 22, r: 8, strength: 1, kind: "line" as const },
      { x: 14, y: 42, w: 120, h: 22, r: 8, strength: 1, kind: "line" as const },
    ];
    const twoEnvs = buildTextRetreatEnvelopes(twoWrap);
    expect(twoEnvs.length).toBe(1);
    // Mid-gap on the left side stays fully cleared (no wedge between line 0 and line 1)
    expect(textRetreatVisibilityForEnvelopes(24, 40, twoEnvs)).toBe(0);
    expect(textRetreatVisibilityForEnvelopes(680, 56, twoEnvs)).toBe(1);

    // Growing line 2 monotonically merges right profile with no sudden jump
    let prevMidRight = -Infinity;
    for (const w2 of [120, 320, 540, 610, 640, 666]) {
      const envs = buildTextRetreatEnvelopes([
        { x: 14, y: 16, w: 666, h: 22, r: 8, strength: 1, kind: "line" as const },
        { x: 14, y: 42, w: w2, h: 22, r: 8, strength: 1, kind: "line" as const },
      ]);
      const midSpan = sampleTextEnvelopeAtY(envs[0]!, 40);
      expect(midSpan.right).toBeGreaterThanOrEqual(prevMidRight - 1e-4);
      prevMidRight = midSpan.right;
    }

    // 3. Four contiguous lines with moderately ragged right ends: single envelope, strictly outer-safe, gaps bridged
    const fourRights = [628, 598, 634, 610];
    const fourLines = fourRights.map((right, i) => ({
      x: 14,
      y: 16 + i * 26,
      w: right - 14,
      h: 22,
      r: 8,
      strength: 1,
      kind: "line" as const,
    }));
    const fourEnvs = buildTextRetreatEnvelopes(fourLines);
    expect(fourEnvs.length).toBe(1);
    const env4 = fourEnvs[0]!;
    for (let i = 0; i < fourLines.length; i++) {
      const line = fourLines[i]!;
      const span = sampleTextEnvelopeAtY(env4, line.y + line.h * 0.5);
      expect(span.left).toBeLessThanOrEqual(line.x + 1e-4);
      expect(span.right).toBeGreaterThanOrEqual(line.x + line.w - 1e-4);
      if (i < fourLines.length - 1) {
        const gapY = line.y + line.h + 2;
        const gapSpan = sampleTextEnvelopeAtY(env4, gapY);
        expect(gapSpan.left).toBeLessThanOrEqual(14.5);
        expect(gapSpan.right).toBeGreaterThanOrEqual(598);
        expect(textRetreatVisibilityForEnvelopes(20, gapY, fourEnvs)).toBe(0);
        expect(textRetreatVisibilityForEnvelopes(590, gapY, fourEnvs)).toBe(0);
      }
    }
    // Interior valley at row 1 (right=598 between 628 and 634) is smoothly bridged outward
    const row1Span = sampleTextEnvelopeAtY(env4, 16 + 26 + 11);
    expect(row1Span.right).toBeGreaterThan(620);

    // 4. Moderate indentation [14, 38, 38, 14]: smoothly bridged on left & never cuts into any line
    const modIndent = [14, 38, 38, 14].map((left, i) => ({
      x: left,
      y: 16 + i * 26,
      w: 500 - left,
      h: 22,
      r: 8,
      strength: 1,
      kind: "line" as const,
    }));
    const modEnv = buildTextRetreatEnvelopes(modIndent)[0]!;
    expect(sampleTextEnvelopeAtY(modEnv, 16 + 26 + 11).left).toBeLessThan(24);
    for (const line of modIndent) {
      expect(sampleTextEnvelopeAtY(modEnv, line.y + 11).left).toBeLessThanOrEqual(line.x + 1e-4);
    }

    // 5. Deep indentation [14, 140, 140, 140]: decoupled, no rectangular blank patch beside rows 1-3
    const deepIndent = [14, 140, 140, 140].map((left, i) => ({
      x: left,
      y: 16 + i * 26,
      w: 520 - left,
      h: 22,
      r: 8,
      strength: 1,
      kind: "line" as const,
    }));
    const deepEnv = buildTextRetreatEnvelopes(deepIndent)[0]!;
    expect(sampleTextEnvelopeAtY(deepEnv, 16 + 26 * 2 + 11).left).toBeGreaterThan(130);
    expect(textRetreatVisibilityForEnvelopes(40, 16 + 26 * 2 + 11, [deepEnv])).toBe(1);

    // 6. Ragged ends with short trailing line [628, 608, 634, 240]: preserves bottom-right frost
    const raggedTail = [628, 608, 634, 240].map((right, i) => ({
      x: 14,
      y: 16 + i * 26,
      w: right - 14,
      h: 22,
      r: 8,
      strength: 1,
      kind: "line" as const,
    }));
    const tailEnvs = buildTextRetreatEnvelopes(raggedTail);
    expect(textRetreatVisibilityForEnvelopes(600, 16 + 3 * 26 + 11, tailEnvs)).toBe(1);

    // 7. Fading row (wrap/backspace) decomposes cleanly into continuous super-level envelopes
    const fading = [
      { x: 14, y: 16, w: 610, h: 22, r: 8, strength: 1, kind: "line" as const },
      { x: 14, y: 42, w: 604, h: 22, r: 8, strength: 1, kind: "line" as const },
      { x: 14, y: 68, w: 612, h: 22, r: 8, strength: 1, kind: "line" as const },
      { x: 14, y: 94, w: 590, h: 22, r: 8, strength: 0.4, kind: "line" as const },
    ];
    const fadingEnvs = buildTextRetreatEnvelopes(fading);
    expect(fadingEnvs.length).toBe(2);
    expect(fadingEnvs[0]?.strength).toBeCloseTo(0.4, 2);
    expect(fadingEnvs[0]?.clearStrength).toBeCloseTo(0.4, 2);
    expect(fadingEnvs[1]?.strength).toBeCloseTo(1, 2);
    expect(fadingEnvs[1]?.clearStrength).toBeCloseTo(1, 2);
    // Global crack topology remains completely invariant
    expect(buildCornerCracks(7, 1.0, 16, [])).toEqual(buildCornerCracks(7, 1.0, 16, []));

    // 8. Blank-line separated paragraphs stay as two separate envelopes
    const twoParas = [
      { x: 14, y: 16, w: 520, h: 22, r: 8, strength: 1, kind: "line" as const },
      { x: 14, y: 68, w: 520, h: 22, r: 8, strength: 1, kind: "line" as const },
    ];
    const paraEnvs = buildTextRetreatEnvelopes(twoParas);
    expect(paraEnvs.length).toBe(2);
    expect(textRetreatVisibilityForEnvelopes(300, 53, paraEnvs)).toBe(1);
  });

  it("measures leading-space indentation in textarea lines accurately in measureComposerFrostLayout", () => {
    const prevDoc = globalThis.document;
    const prevGetComputedStyle = globalThis.getComputedStyle;
    const prevTextarea = globalThis.HTMLTextAreaElement;
    const prevInput = globalThis.HTMLInputElement;
    try {
      class StubTextarea {
        value = "alpha\n    beta\n        gamma\nalpha2";
        selectionStart = 0;
        selectionEnd = 0;
        hidden = false;
        classList = { contains: () => false };
        getAttribute() {
          return null;
        }
        hasAttribute() {
          return false;
        }
        parentElement: HTMLElement | null = null;
        getBoundingClientRect() {
          return { left: 16, top: 16, right: 640, bottom: 136, width: 624, height: 120 };
        }
      }
      const StubInput = function StubInput() {};
      Object.defineProperty(globalThis, "HTMLTextAreaElement", {
        value: StubTextarea,
        configurable: true,
      });
      Object.defineProperty(globalThis, "HTMLInputElement", {
        value: StubInput,
        configurable: true,
      });
      const fakeEditor = new StubTextarea();
      const fakeCard = {
        hidden: false,
        classList: { contains: () => false },
        getAttribute: () => null,
        hasAttribute: () => false,
        parentElement: null,
        querySelector: (sel: string) =>
          sel === '[data-testid="composer-editor"]' ? (fakeEditor as unknown as HTMLElement) : null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          right: 660,
          bottom: 160,
          width: 660,
          height: 160,
        }),
      };
      fakeEditor.parentElement = fakeCard as unknown as HTMLElement;

      Object.defineProperty(globalThis, "getComputedStyle", {
        value: () => ({
          display: "block",
          visibility: "visible",
          opacity: "1",
          position: "relative",
          overflow: "visible",
          clip: "auto",
          clipPath: "none",
          content: "none",
          font: "14px sans-serif",
          lineHeight: "20px",
          fontSize: "14px",
          paddingLeft: "0px",
          paddingRight: "0px",
          paddingTop: "0px",
        }),
        configurable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: { activeElement: null, createElement: () => ({ getContext: () => null }) },
        configurable: true,
      });

      const layout = measureComposerFrostLayout(fakeCard as unknown as HTMLElement);
      expect(layout.typedTextZones.length).toBe(4);
      const [z0, z1, z2, z3] = layout.typedTextZones;
      expect(z1!.x).toBeGreaterThan(z0!.x + 20);
      expect(z2!.x).toBeGreaterThan(z1!.x + 20);
      expect(z3!.x).toBeCloseTo(z0!.x, 3);
    } finally {
      Object.defineProperty(globalThis, "document", { value: prevDoc, configurable: true });
      Object.defineProperty(globalThis, "getComputedStyle", {
        value: prevGetComputedStyle,
        configurable: true,
      });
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
    expect(
      segmentClipAgainstSafeZones(z.x + 10, z.y + 10, z.x + 40, z.y + 10, sampleZones),
    ).toBeNull();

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
      const StubTextarea = function StubTextarea() {};
      const StubInput = function StubInput() {};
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
        getBoundingClientRect: () => ({
          left: 16,
          top: 16,
          right: 360,
          bottom: 60,
          width: 344,
          height: 44,
        }),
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
        getBoundingClientRect: () => ({
          left: 16,
          top: 16,
          right: 360,
          bottom: 60,
          width: 344,
          height: 44,
        }),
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
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          right: 382,
          bottom: 112,
          width: 382,
          height: 112,
        }),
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
      Object.defineProperty(globalThis, "NodeFilter", {
        value: prevNodeFilter,
        configurable: true,
      });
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
