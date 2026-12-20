import { useGT } from "gt-react";
import { useEffect, useSyncExternalStore } from "react";

import { observeResize } from "~/lib/observeResize";

import {
  type SafeZoneRect,
  measureComposerFrostLayout,
  measureComposerSafeZones,
  serializeSafeZones,
} from "./safeZoneGeometry";
import {
  type NonWinterSeasonId,
  type SeasonalSkyEngine,
  createSeasonalSkyEngine,
  drawSeasonalCardFrame,
} from "./seasonalEngines";
import { type SceneId, type WinterSceneId, isSceneForSeason } from "./sceneCatalog";
import {
  type MotionPreference,
  type SeasonId,
  getSeasonalScenerySnapshot,
  refreshAutoSeason,
  setSeasonalEnabled,
  subscribeSeasonalAction,
  subscribeSeasonalScenery,
} from "./seasonalStore";
import {
  FROST_DARK,
  FROST_LIGHT,
  type RidgeSpec,
  SNOW_DARK,
  SNOW_LIGHT,
  createSnowEngine,
  createTextRetreatField,
  drawCardFrost,
  frostGrowForLen,
} from "./winterSceneryEngine";
import {
  computeWinterVariationLayout,
  createWinterSceneInteraction,
  drawWinterVariation,
} from "./winterVariations";

const SKY_HEIGHT = 116;
const CANVAS_HEIGHT = 144;
const SIDE_PAD = 16;
const DEFAULT_CONTEXT_FRACTION = 0.52;

const COMPOSER_SELECTORS = [
  '[data-chat-composer-main-surface="true"]',
  '[data-composer-prompt-surface="true"]',
  '[data-slot="composer-shell"]',
  '[data-workspace-area="composer"] [data-slot="composer-shell"]',
  '[data-chat-composer-surface="true"]',
] as const;

function getDpr(): number {
  return Math.min(2, window.devicePixelRatio || 1);
}

function clearHiDpi(ctx: CanvasRenderingContext2D, dpr: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function sizeCanvasHiDpi(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number = getDpr(),
): CanvasRenderingContext2D | null {
  const cw = Math.max(0, w);
  const ch = Math.max(0, h);
  canvas.width = Math.max(1, Math.round(cw * dpr));
  canvas.height = Math.max(1, Math.round(ch * dpr));
  canvas.style.width = `${cw}px`;
  canvas.style.height = `${ch}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function parseRadius(
  style: CSSStyleDeclaration,
  prop:
    | "borderTopLeftRadius"
    | "borderTopRightRadius"
    | "borderBottomLeftRadius"
    | "borderBottomRightRadius",
  fallback = 16,
): number {
  const v = Number.parseFloat(style[prop]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function detectIsDark(): boolean {
  const attr = document.documentElement.dataset.theme;
  if (attr === "dark") return true;
  if (attr === "light") return false;
  if (document.documentElement.classList.contains("dark")) return true;
  if (document.documentElement.classList.contains("light")) return false;
  if (document.body?.classList.contains("light")) return false;
  if (document.body?.classList.contains("dark")) return true;
  try {
    const bg = getComputedStyle(document.body).backgroundColor;
    const nums = (bg.match(/[\d.]+/g) || []).map(Number);
    if (nums.length >= 3) {
      const scale = bg.startsWith("color(") ? 1 : 255;
      const lum =
        0.2126 * ((nums[0] ?? 0) / scale) +
        0.7152 * ((nums[1] ?? 0) / scale) +
        0.0722 * ((nums[2] ?? 0) / scale);
      return lum < 0.5;
    }
  } catch {
    // Default to dark palette if computed color cannot be parsed.
  }
  return true;
}

function winterSceneOf(scene: SceneId): WinterSceneId {
  return isSceneForSeason("winter", scene) ? scene : "cottage";
}

function findComposerCard(): HTMLElement | null {
  for (const sel of COMPOSER_SELECTORS) {
    const list = document.querySelectorAll<HTMLElement>(sel);
    for (const el of list) {
      const r = el.getBoundingClientRect();
      if (r.width >= 160 && r.height >= 40) return el;
    }
  }
  return null;
}

function findEditorForCard(card: HTMLElement | null): HTMLElement | null {
  if (!card) return null;
  return (
    card.querySelector<HTMLElement>('[data-testid="composer-editor"]') ||
    card.querySelector<HTMLElement>('[contenteditable="true"]') ||
    card.querySelector<HTMLElement>("textarea") ||
    null
  );
}

function readEditorLen(el: HTMLElement | null): number {
  if (!el) return 0;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return (el.value || "").length;
  }
  return (el.innerText || el.textContent || "").replace(/\n$/, "").length;
}

function isOccludedByModal(cardRect: DOMRect): boolean {
  const dialogs = document.querySelectorAll<HTMLElement>(
    '[role="dialog"], [data-slot="dialog-popup"], [data-slot="command-dialog-popup"], [data-slot="alert-dialog-popup"]',
  );
  for (const d of dialogs) {
    const dr = d.getBoundingClientRect();
    if (
      dr.width > 0 &&
      dr.height > 0 &&
      dr.right > cardRect.left &&
      dr.left < cardRect.right &&
      dr.bottom > cardRect.top - SKY_HEIGHT &&
      dr.top < cardRect.bottom
    ) {
      return true;
    }
  }
  return false;
}

/**
 * React lifecycle host for Seasonal Scenery v2 (Winter variations + Spring/Summer/Fall).
 *
 * Mounts purely visual non-blocking frame and sky canvases against the active
 * composer surface without altering routing, desktop bridge hooks, or network traffic.
 */
export function WinterSceneryHost() {
  const gt = useGT();
  const enabled = useSyncExternalStore(
    subscribeSeasonalScenery,
    () => getSeasonalScenerySnapshot().enabled,
    () => true,
  );
  const labelBuildSnowman = gt`Build a Snowman`;
  const labelResetSnow = gt`Reset Snow & Snowmen`;
  const labelHideSeasonal = gt`Hide Seasonal Touches`;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- manages optional Canvas 2D seasonal overlay lifecycle and DOM observers against the active composer surface
  useEffect(() => {
    if (!enabled) return;

    const initialSnap = getSeasonalScenerySnapshot();
    let activeSeason: SeasonId = initialSnap.resolvedSeason;
    let activeScene: SceneId = initialSnap.activeScene;
    let motionPref: MotionPreference = initialSnap.motion;
    const winterInteraction = createWinterSceneInteraction();
    let seasonalEngine: SeasonalSkyEngine | null = null;
    let currentRidge: RidgeSpec = { x: SIDE_PAD, y: SKY_HEIGHT, w: 0, cornerRadiusPx: 16 };

    const snowEngine = createSnowEngine();
    snowEngine.setContextFraction(DEFAULT_CONTEXT_FRACTION, { snap: true });
    const textRetreatField = createTextRetreatField();

    const ensureSeasonalEngine = (season: NonWinterSeasonId): SeasonalSkyEngine => {
      if (seasonalEngine && seasonalEngine.season === season) return seasonalEngine;
      if (seasonalEngine) {
        seasonalEngine.clearPuffs();
        seasonalEngine.resetPointerTracking();
      }
      seasonalEngine = createSeasonalSkyEngine(season, activeScene);
      if (currentRidge.w > 0) {
        seasonalEngine.resize(currentRidge.w + SIDE_PAD * 2, CANVAS_HEIGHT, currentRidge);
      }
      return seasonalEngine;
    };

    const syncWinterReservedSpans = (): void => {
      if (currentRidge.w <= 0) {
        snowEngine.setReservedSpans([]);
        return;
      }
      const layout = computeWinterVariationLayout(winterSceneOf(activeScene), currentRidge);
      snowEngine.setReservedSpans(layout.reservedSpans);
    };

    const updateSeasonDatasetAttrs = (): void => {
      const varAttr = activeSeason === "winter" ? activeScene : "none";
      for (const el of [frostRoot, snowLayer]) {
        if (!el) continue;
        el.dataset.season = activeSeason;
        el.dataset.scene = activeScene;
        el.dataset.winterVariation = varAttr;
      }
    };

    let isDark = detectIsDark();
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
    let reducedMotion = motionPref === "reduced" || (mq?.matches ?? false);
    let activeCard: HTMLElement | null = null;
    let activeCardPrevPosition: string | null = null;
    let activeEditor: HTMLElement | null = null;
    let editorCleanup: (() => void) | null = null;
    let cardEventsCleanup: (() => void) | null = null;
    let cardMutationObserver: MutationObserver | null = null;
    let stopResizeObserve: (() => void) | null = null;
    let observedFooter: HTMLElement | null = null;
    let observedBody: HTMLElement | null = null;
    let stopFooterResizeObserve: (() => void) | null = null;
    let stopBodyResizeObserve: (() => void) | null = null;
    let safeZones: SafeZoneRect[] = [];
    let safeZonesKey = "";
    let hadInitializedTextField = false;
    let pileVersion = 0;
    let lastFrostSig = "";
    let safeZoneRaf = 0;
    let frostRoot: HTMLDivElement | null = null;
    let frostCanvas: HTMLCanvasElement | null = null;
    let frostCtx: CanvasRenderingContext2D | null = null;
    let frostGrowCur = reducedMotion ? 1 : 0;
    let frostGrowTarget = 1;
    let frostW = 0;
    let frostH = 0;
    let frostDpr = getDpr();
    let frostRTL = 16;
    let frostRTR = 16;
    let frostRBL = 16;
    let frostRBR = 16;
    let frostRaf = 0;
    let frostLastTs = 0;
    let lastFrostPileRefresh = 0;

    let snowLayer: HTMLDivElement | null = null;
    let snowCanvas: HTMLCanvasElement | null = null;
    let snowCtx: CanvasRenderingContext2D | null = null;
    let snowDpr = getDpr();
    let snowRaf = 0;
    let snowLastTs = 0;
    let snowWidth = 0;
    let snowDismissBtn: HTMLButtonElement | null = null;
    let snowHitStrip: HTMLDivElement | null = null;
    let snowMenuEl: HTMLDivElement | null = null;
    let menuDismissCleanup: (() => void) | null = null;
    let lastTextLen = 0;
    let lastPuffAt = 0;
    let syncRaf = 0;
    let lastPointerX: number | null = null;
    let lastPointerY: number | null = null;
    let disposed = false;

    const closeMenu = (): void => {
      if (menuDismissCleanup) {
        menuDismissCleanup();
        menuDismissCleanup = null;
      }
      if (snowMenuEl) {
        snowMenuEl.remove();
        snowMenuEl = null;
      }
    };

    const updateDismissStyle = (): void => {
      if (!snowDismissBtn) return;
      if (isDark) {
        snowDismissBtn.style.border = "1px solid rgba(255,255,255,0.16)";
        snowDismissBtn.style.background = "rgba(20,22,28,0.88)";
        snowDismissBtn.style.color = "rgba(220,225,235,0.85)";
      } else {
        snowDismissBtn.style.border = "1px solid rgba(0,0,0,0.14)";
        snowDismissBtn.style.background = "rgba(255,255,255,0.92)";
        snowDismissBtn.style.color = "rgba(40,48,60,0.85)";
      }
    };

    const recomputeSafeZones = (): boolean => {
      if (!activeCard || !activeCard.isConnected) {
        const had = safeZonesKey !== "" || textRetreatField.getSignature() !== "";
        safeZones = [];
        safeZonesKey = "";
        hadInitializedTextField = false;
        textRetreatField.reset();
        return had;
      }
      if (activeSeason === "winter") {
        const layout = measureComposerFrostLayout(activeCard);
        const nextKey = serializeSafeZones(layout.structuralZones);
        const structuralChanged = nextKey !== safeZonesKey;
        if (structuralChanged) {
          safeZones = layout.structuralZones;
          safeZonesKey = nextKey;
        }
        const prevTextSig = textRetreatField.getSignature();
        const activeTextZones =
          layout.typedTextZones.length > 0 ? layout.typedTextZones : layout.placeholderZones;
        const activeCaret = layout.typedTextZones.length > 0 ? layout.caretZone : null;
        textRetreatField.setTargets(activeTextZones, activeCaret, {
          snap: !hadInitializedTextField,
        });
        hadInitializedTextField = true;
        const textAnimating = textRetreatField.isAnimating();
        const textSigChanged = textRetreatField.getSignature() !== prevTextSig;
        if (textAnimating) kickFrost();
        return structuralChanged || textSigChanged;
      }
      hadInitializedTextField = false;
      textRetreatField.reset();
      const next = measureComposerSafeZones(activeCard);
      const nextKey = serializeSafeZones(next);
      if (nextKey === safeZonesKey) return false;
      safeZones = next;
      safeZonesKey = nextKey;
      return true;
    };

    const drawFrostFrame = (force = false): void => {
      if (!frostCtx || !frostCanvas || frostW <= 0 || frostH <= 0) return;
      const dpr = getDpr();
      if (dpr !== frostDpr) {
        frostDpr = dpr;
        frostCtx = sizeCanvasHiDpi(frostCanvas, frostW, frostH, frostDpr);
        if (!frostCtx) return;
        force = true;
      }
      const grow = reducedMotion ? 1 : frostGrowCur;
      const textSig = activeSeason === "winter" ? textRetreatField.getSignature() : "";
      const sig = `${activeSeason}|${activeScene}|${frostW}x${frostH}@${frostDpr}|${grow.toFixed(3)}|${isDark ? 1 : 0}|${frostRTL},${frostRTR},${frostRBL},${frostRBR}|${activeSeason === "winter" ? pileVersion : 0}|${safeZonesKey}|${textSig}`;
      if (!force && sig === lastFrostSig) return;
      lastFrostSig = sig;
      clearHiDpi(frostCtx, frostDpr);
      if (activeSeason === "winter") {
        drawCardFrost({
          ctx: frostCtx,
          width: frostW,
          height: frostH,
          grow,
          topLeftRadius: frostRTL,
          topRightRadius: frostRTR,
          bottomLeftRadius: frostRBL,
          bottomRightRadius: frostRBR,
          palette: isDark ? FROST_DARK : FROST_LIGHT,
          pileHeights: snowEngine.getPileHeights(),
          safeZones,
          textRetreatZones: textRetreatField.getActiveZones(),
        });
      } else {
        drawSeasonalCardFrame(activeSeason, {
          ctx: frostCtx,
          width: frostW,
          height: frostH,
          grow,
          topLeftRadius: frostRTL,
          topRightRadius: frostRTR,
          bottomLeftRadius: frostRBL,
          bottomRightRadius: frostRBR,
          isDark,
          safeZones,
          sceneId: activeScene,
        });
      }
    };

    const scheduleSafeZoneRefresh = (): void => {
      if (safeZoneRaf || disposed || !activeCard) return;
      safeZoneRaf = window.requestAnimationFrame(() => {
        safeZoneRaf = 0;
        if (disposed || !activeCard || !activeCard.isConnected) return;
        if (recomputeSafeZones()) {
          drawFrostFrame();
        }
      });
    };

    const drawSkyFrame = (ctx: CanvasRenderingContext2D, nowSec: number, dt: number): void => {
      clearHiDpi(ctx, snowDpr);
      if (activeSeason === "winter") {
        const variation = winterSceneOf(activeScene);
        snowEngine.stepAndDraw(
          ctx,
          nowSec,
          dt,
          isDark ? SNOW_DARK : SNOW_LIGHT,
          (c, ridge, heightCur, cornerDrop, t, pal) => {
            drawWinterVariation(
              c,
              variation,
              ridge,
              heightCur,
              cornerDrop,
              t,
              isDark,
              reducedMotion,
              pal,
              winterInteraction,
            );
          },
        );
      } else {
        ensureSeasonalEngine(activeSeason).stepAndDraw(ctx, nowSec, dt, isDark);
      }
    };

    const drawSnowStatic = (): void => {
      if (!snowCtx || !snowCanvas || !activeCard) return;
      const dpr = getDpr();
      if (dpr !== snowDpr) {
        snowDpr = dpr;
        snowCtx = sizeCanvasHiDpi(snowCanvas, snowWidth + SIDE_PAD * 2, CANVAS_HEIGHT, snowDpr);
      }
      if (!snowCtx) return;
      drawSkyFrame(snowCtx, performance.now() / 1000, 0);
    };

    const stepFrost = (ts: number): void => {
      frostRaf = 0;
      if (disposed || document.hidden || !activeCard) {
        frostLastTs = 0;
        return;
      }
      const dt = frostLastTs > 0 ? Math.min(0.05, (ts - frostLastTs) / 1000) : 0.016;
      frostLastTs = ts;
      const diff = frostGrowTarget - frostGrowCur;
      let keepGoing = false;
      if (Math.abs(diff) > 0.003) {
        frostGrowCur += diff * Math.min(1, dt * (diff > 0 ? 1.1 : 3.4));
        keepGoing = true;
      } else if (frostGrowCur !== frostGrowTarget) {
        frostGrowCur = frostGrowTarget;
      }
      const textStepped = activeSeason === "winter" && textRetreatField.step(dt);
      if (textStepped) keepGoing = true;
      drawFrostFrame();
      if (keepGoing) {
        frostRaf = window.requestAnimationFrame(stepFrost);
      } else {
        frostLastTs = 0;
      }
    };

    const kickFrost = (): void => {
      if (disposed || !activeCard || !frostCanvas) return;
      if (reducedMotion) {
        frostCanvas.style.transition = "opacity 220ms ease";
        frostCanvas.style.opacity = frostGrowTarget.toFixed(3);
        if (activeSeason === "winter") {
          textRetreatField.step(0.05);
        }
        drawFrostFrame();
        return;
      }
      frostCanvas.style.transition = "";
      frostCanvas.style.opacity = "1";
      const needsTextStep = activeSeason === "winter" && textRetreatField.isAnimating();
      if (
        !frostRaf &&
        !document.hidden &&
        (Math.abs(frostGrowTarget - frostGrowCur) > 0.003 || needsTextStep)
      ) {
        frostLastTs = 0;
        frostRaf = window.requestAnimationFrame(stepFrost);
      }
    };

    const stepSnow = (ts: number): void => {
      snowRaf = 0;
      if (
        disposed ||
        reducedMotion ||
        document.hidden ||
        !activeCard ||
        !snowLayer ||
        snowLayer.style.display === "none"
      ) {
        snowLastTs = 0;
        return;
      }
      const dt = snowLastTs > 0 ? Math.min(0.05, (ts - snowLastTs) / 1000) : 0.016;
      snowLastTs = ts;
      const dpr = getDpr();
      if (dpr !== snowDpr && snowCanvas) {
        snowDpr = dpr;
        snowCtx = sizeCanvasHiDpi(snowCanvas, snowWidth + SIDE_PAD * 2, CANVAS_HEIGHT, snowDpr);
      }
      if (snowCtx) {
        drawSkyFrame(snowCtx, ts / 1000, dt);
      }
      snowRaf = window.requestAnimationFrame(stepSnow);
    };

    const kickSnow = (): void => {
      if (disposed || !activeCard) return;
      if (reducedMotion) {
        drawSnowStatic();
        return;
      }
      if (!snowRaf && !document.hidden) {
        snowLastTs = 0;
        snowRaf = window.requestAnimationFrame(stepSnow);
      }
    };

    const stopLoops = (): void => {
      if (frostRaf) {
        window.cancelAnimationFrame(frostRaf);
        frostRaf = 0;
      }
      if (snowRaf) {
        window.cancelAnimationFrame(snowRaf);
        snowRaf = 0;
      }
      frostLastTs = 0;
      snowLastTs = 0;
    };

    snowEngine.setOnPileChanged(() => {
      pileVersion++;
      if (activeSeason !== "winter") return;
      const now = performance.now();
      if (now - lastFrostPileRefresh > 140) {
        lastFrostPileRefresh = now;
        drawFrostFrame();
      }
    });

    const showHideMenu = (x: number, y: number): void => {
      closeMenu();
      const menu = document.createElement("div");
      menu.setAttribute("role", "menu");
      menu.style.cssText =
        "position:fixed;z-index:999999;min-width:190px;padding:4px;border-radius:8px;" +
        'font:12.5px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
        "box-shadow:0 8px 28px rgba(0,0,0,0.38);border:1px solid " +
        (isDark
          ? "rgba(255,255,255,0.14);background:#181a1f;color:#f1f3f5;"
          : "rgba(0,0,0,0.12);background:#ffffff;color:#181a1f;");
      menu.style.left = `${Math.min(window.innerWidth - 204, Math.max(8, x))}px`;
      menu.style.top = `${Math.min(window.innerHeight - 110, Math.max(8, y))}px`;

      const makeItem = (label: string, onClick: () => void): HTMLButtonElement => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "menuitem");
        btn.textContent = label;
        btn.style.cssText =
          "width:100%;text-align:left;border:0;background:transparent;color:inherit;padding:7px 10px;" +
          "border-radius:5px;cursor:pointer;font:inherit;display:block;";
        btn.addEventListener("pointerenter", () => {
          btn.style.background = isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)";
        });
        btn.addEventListener("pointerleave", () => {
          btn.style.background = "transparent";
        });
        btn.addEventListener("click", () => {
          closeMenu();
          onClick();
        });
        return btn;
      };

      if (activeSeason === "winter") {
        menu.appendChild(
          makeItem(labelBuildSnowman, () => {
            snowEngine.pileAndBuildSnowman(0.28 + Math.random() * 0.44);
            drawFrostFrame(true);
            drawSnowStatic();
            kickSnow();
          }),
        );
        menu.appendChild(
          makeItem(labelResetSnow, () => {
            snowEngine.resetSnow();
            drawFrostFrame(true);
            drawSnowStatic();
            kickSnow();
          }),
        );
      }
      menu.appendChild(
        makeItem(labelHideSeasonal, () => {
          setSeasonalEnabled(false);
        }),
      );
      document.body.appendChild(menu);
      snowMenuEl = menu;

      const onDismiss = (e: PointerEvent): void => {
        if (snowMenuEl && e.target instanceof Node && !snowMenuEl.contains(e.target)) {
          closeMenu();
        }
      };
      const onKey = (e: KeyboardEvent): void => {
        if (e.key === "Escape") closeMenu();
      };
      const timerId = window.setTimeout(() => {
        if (!disposed) {
          document.addEventListener("pointerdown", onDismiss, true);
          document.addEventListener("keydown", onKey, true);
        }
      }, 0);
      menuDismissCleanup = () => {
        window.clearTimeout(timerId);
        document.removeEventListener("pointerdown", onDismiss, true);
        document.removeEventListener("keydown", onKey, true);
      };
    };

    const ensureFrostMounted = (card: HTMLElement): void => {
      if (!frostRoot || !frostCanvas) {
        frostRoot = document.createElement("div");
        frostRoot.setAttribute("aria-hidden", "true");
        frostRoot.dataset.testid = "holiday-frost-overlay";
        frostRoot.style.cssText =
          "pointer-events:none;position:absolute;inset:0;z-index:1;overflow:hidden;border-radius:inherit;";
        frostCanvas = document.createElement("canvas");
        frostCanvas.style.cssText =
          "position:absolute;left:0;top:0;display:block;pointer-events:none;";
        frostRoot.appendChild(frostCanvas);
      }
      const cs = getComputedStyle(card);
      if (cs.position === "static") {
        activeCardPrevPosition = card.style.position;
        card.style.position = "relative";
      }
      if (frostRoot.parentElement !== card) {
        card.insertBefore(frostRoot, card.firstChild);
      }
    };

    const ensureSnowLayer = (): void => {
      if (snowLayer && snowLayer.isConnected) return;
      snowLayer = document.createElement("div");
      snowLayer.dataset.testid = "holiday-snow-overlay";
      snowLayer.style.cssText =
        "pointer-events:none;position:fixed;z-index:35;contain:layout;display:none;";
      snowCanvas = document.createElement("canvas");
      snowCanvas.setAttribute("aria-hidden", "true");
      snowCanvas.style.cssText =
        "pointer-events:none;position:absolute;left:0;top:0;display:block;";
      snowLayer.appendChild(snowCanvas);

      // Narrow 12px ridge hit strip above the composer for right-click controls.
      snowHitStrip = document.createElement("div");
      snowHitStrip.dataset.testid = "holiday-snow-ridge-hit";
      snowHitStrip.style.cssText =
        "pointer-events:auto;position:absolute;left:16px;right:16px;height:12px;background:transparent;";
      snowHitStrip.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        showHideMenu(e.clientX, e.clientY);
      });
      snowLayer.appendChild(snowHitStrip);

      // Hover-to-reveal circular dismiss button (no native title tooltip).
      snowDismissBtn = document.createElement("button");
      snowDismissBtn.type = "button";
      snowDismissBtn.dataset.testid = "holiday-frost-dismiss-button";
      snowDismissBtn.setAttribute("aria-label", labelHideSeasonal);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "12");
      svg.setAttribute("height", "12");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.8");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M4 4l8 8M12 4l-8 8");
      svg.appendChild(path);
      snowDismissBtn.appendChild(svg);
      snowDismissBtn.style.cssText =
        "position:absolute;top:4px;right:4px;width:20px;height:20px;border-radius:999px;padding:0;" +
        "display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:0;" +
        "pointer-events:none;transition:opacity 150ms ease, background-color 150ms ease;z-index:2;";
      snowDismissBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setSeasonalEnabled(false);
      });
      snowLayer.appendChild(snowDismissBtn);
      document.body.appendChild(snowLayer);
      updateDismissStyle();
    };

    const syncGeometry = (): void => {
      if (disposed || !activeCard || !activeCard.isConnected) {
        if (snowLayer) snowLayer.style.display = "none";
        return;
      }
      const r = activeCard.getBoundingClientRect();
      if (
        r.width <= 0 ||
        r.height <= 0 ||
        r.bottom < 0 ||
        r.top > window.innerHeight ||
        isOccludedByModal(r)
      ) {
        if (snowLayer) snowLayer.style.display = "none";
        return;
      }

      ensureFrostMounted(activeCard);
      ensureSnowLayer();
      if (!snowLayer || !snowCanvas || !frostCanvas) return;
      updateSeasonDatasetAttrs();

      const cs = getComputedStyle(activeCard);
      frostRTL = parseRadius(cs, "borderTopLeftRadius", 16);
      frostRTR = parseRadius(cs, "borderTopRightRadius", 16);
      frostRBL = parseRadius(cs, "borderBottomLeftRadius", 16);
      frostRBR = parseRadius(cs, "borderBottomRightRadius", 16);

      const roundedW = Math.round(r.width);
      const roundedH = Math.round(r.height);
      const totalW = roundedW + SIDE_PAD * 2;
      snowLayer.style.display = "block";
      snowLayer.style.left = `${Math.round(r.left - SIDE_PAD)}px`;
      snowLayer.style.top = `${Math.round(r.top - SKY_HEIGHT)}px`;
      snowLayer.style.width = `${totalW}px`;
      snowLayer.style.height = `${CANVAS_HEIGHT}px`;
      if (snowHitStrip) snowHitStrip.style.top = `${SKY_HEIGHT - 10}px`;

      const dpr = getDpr();
      if (roundedW !== snowWidth || dpr !== snowDpr || !snowCtx) {
        snowWidth = roundedW;
        snowDpr = dpr;
        snowCtx = sizeCanvasHiDpi(snowCanvas, totalW, CANVAS_HEIGHT, snowDpr);
        currentRidge = {
          x: SIDE_PAD,
          y: SKY_HEIGHT,
          w: snowWidth,
          cornerRadiusPx: frostRTL,
        };
        snowEngine.resize(totalW, CANVAS_HEIGHT, currentRidge);
        syncWinterReservedSpans();
        if (seasonalEngine) {
          seasonalEngine.resize(totalW, CANVAS_HEIGHT, currentRidge);
        }
        drawSnowStatic();
      }

      const syncSubtreeResizeObservers = (): void => {
        if (!activeCard) return;
        const footer = activeCard.querySelector<HTMLElement>('[data-chat-composer-footer="true"]');
        if (footer !== observedFooter) {
          if (stopFooterResizeObserve) {
            stopFooterResizeObserve();
            stopFooterResizeObserve = null;
          }
          observedFooter = footer;
          if (footer) {
            stopFooterResizeObserve = observeResize(footer, () => scheduleSafeZoneRefresh());
          }
        }
        const body = activeCard.querySelector<HTMLElement>('[data-chat-composer-body="true"]');
        if (body !== observedBody) {
          if (stopBodyResizeObserve) {
            stopBodyResizeObserve();
            stopBodyResizeObserve = null;
          }
          observedBody = body;
          if (body) {
            stopBodyResizeObserve = observeResize(body, () => scheduleSafeZoneRefresh());
          }
        }
      };

      syncSubtreeResizeObservers();
      const zonesChanged = recomputeSafeZones();

      if (roundedW !== frostW || roundedH !== frostH || dpr !== frostDpr || !frostCtx) {
        frostW = roundedW;
        frostH = roundedH;
        frostDpr = dpr;
        frostCtx = sizeCanvasHiDpi(frostCanvas, frostW, frostH, frostDpr);
        drawFrostFrame(true);
      } else if (zonesChanged) {
        drawFrostFrame();
      }
      kickSnow();
      kickFrost();
    };

    const onEditorInput = (): void => {
      if (disposed) return;
      const len = readEditorLen(activeEditor);
      const prev = lastTextLen;
      lastTextLen = len;
      frostGrowTarget = activeSeason === "winter" ? 1 : frostGrowForLen(len);
      if (recomputeSafeZones()) {
        drawFrostFrame();
      }
      kickFrost();
      if (!reducedMotion && !document.hidden) {
        const now = performance.now();
        const activeEngine =
          activeSeason === "winter" ? snowEngine : ensureSeasonalEngine(activeSeason);
        if (len === 0 && prev >= 2) {
          activeEngine.puff(22, 0.04);
          kickSnow();
        } else if (len > 0 && now - lastPuffAt > 90) {
          lastPuffAt = now;
          activeEngine.puff(5, 0.74);
          kickSnow();
        }
      }
    };

    let enterTimers: number[] = [];
    const clearEnterTimers = (): void => {
      for (const id of enterTimers) window.clearTimeout(id);
      enterTimers = [];
    };

    const bindEditor = (card: HTMLElement): void => {
      const ed = findEditorForCard(card);
      if (ed === activeEditor) return;
      clearEnterTimers();
      if (editorCleanup) {
        editorCleanup();
        editorCleanup = null;
      }
      activeEditor = ed;
      if (!ed) return;
      lastTextLen = readEditorLen(ed);
      frostGrowTarget = activeSeason === "winter" ? 1 : frostGrowForLen(lastTextLen);
      const handler = (): void => onEditorInput();
      const keyHandler = (e: KeyboardEvent): void => {
        if (e.key === "Enter" && !e.shiftKey) {
          enterTimers.push(window.setTimeout(() => onEditorInput(), 30));
          enterTimers.push(window.setTimeout(() => onEditorInput(), 160));
        }
      };
      ed.addEventListener("input", handler, { passive: true });
      ed.addEventListener("keyup", handler, { passive: true });
      ed.addEventListener("keydown", keyHandler, { passive: true });
      editorCleanup = () => {
        ed.removeEventListener("input", handler);
        ed.removeEventListener("keyup", handler);
        ed.removeEventListener("keydown", keyHandler);
      };
    };

    const detachOverlays = (): void => {
      stopLoops();
      closeMenu();
      clearEnterTimers();
      if (safeZoneRaf) {
        window.cancelAnimationFrame(safeZoneRaf);
        safeZoneRaf = 0;
      }
      if (editorCleanup) {
        editorCleanup();
        editorCleanup = null;
      }
      activeEditor = null;
      if (cardEventsCleanup) {
        cardEventsCleanup();
        cardEventsCleanup = null;
      }
      if (cardMutationObserver) {
        cardMutationObserver.disconnect();
        cardMutationObserver = null;
      }
      if (stopResizeObserve) {
        stopResizeObserve();
        stopResizeObserve = null;
      }
      if (stopFooterResizeObserve) {
        stopFooterResizeObserve();
        stopFooterResizeObserve = null;
      }
      observedFooter = null;
      if (stopBodyResizeObserve) {
        stopBodyResizeObserve();
        stopBodyResizeObserve = null;
      }
      observedBody = null;
      safeZones = [];
      safeZonesKey = "";
      hadInitializedTextField = false;
      textRetreatField.reset();
      lastFrostSig = "";
      if (frostRoot) {
        frostRoot.remove();
        frostCtx = null;
      }
      if (activeCard && activeCardPrevPosition !== null) {
        activeCard.style.position = activeCardPrevPosition;
      }
      activeCardPrevPosition = null;
      if (snowLayer) {
        snowLayer.style.display = "none";
      }
      activeCard = null;
      frostW = 0;
      frostH = 0;
      snowWidth = 0;
    };

    const scheduleSync = (): void => {
      if (syncRaf || disposed) return;
      syncRaf = window.requestAnimationFrame(() => {
        syncRaf = 0;
        syncGeometry();
      });
    };

    const bindCardObservers = (card: HTMLElement): void => {
      stopResizeObserve = observeResize(card, () => scheduleSync());

      const onFocusChange = (): void => {
        scheduleSafeZoneRefresh();
      };
      card.addEventListener("focusin", onFocusChange, true);
      card.addEventListener("focusout", onFocusChange, true);
      cardEventsCleanup = () => {
        card.removeEventListener("focusin", onFocusChange, true);
        card.removeEventListener("focusout", onFocusChange, true);
      };

      cardMutationObserver = new MutationObserver((records) => {
        let relevant = false;
        for (const rec of records) {
          if (frostRoot && (rec.target === frostRoot || frostRoot.contains(rec.target))) {
            continue;
          }
          relevant = true;
          break;
        }
        if (relevant) scheduleSafeZoneRefresh();
      });
      cardMutationObserver.observe(card, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["disabled", "aria-hidden", "class", "style", "data-placeholder", "inert"],
      });
    };

    const scanAndAttach = (): void => {
      if (disposed) return;
      const card = findComposerCard();
      if (card !== activeCard) {
        if (activeCard) detachOverlays();
        activeCard = card;
        if (card) {
          bindCardObservers(card);
          bindEditor(card);
          syncGeometry();
        }
      } else if (card) {
        bindEditor(card);
        scheduleSync();
      }
    };

    const refreshTheme = (): void => {
      isDark = detectIsDark();
      updateDismissStyle();
      if (activeCard) {
        drawFrostFrame(true);
        drawSnowStatic();
      }
    };

    const resetPointerState = (): void => {
      lastPointerX = null;
      lastPointerY = null;
      snowEngine.resetPointerTracking();
      seasonalEngine?.resetPointerTracking();
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (disposed || !activeCard || document.hidden) return;
      const r = activeCard.getBoundingClientRect();
      const topY = r.top - SKY_HEIGHT;
      const overSky =
        e.clientX >= r.left - SIDE_PAD &&
        e.clientX <= r.right + SIDE_PAD &&
        e.clientY >= topY &&
        e.clientY <= r.top + 12;

      if (snowDismissBtn) {
        const showBtn = e.buttons === 0 && overSky;
        snowDismissBtn.style.opacity = showBtn ? "1" : "0";
        snowDismissBtn.style.pointerEvents = showBtn ? "auto" : "none";
      }

      const dx = lastPointerX === null ? 0 : e.clientX - lastPointerX;
      const dy = lastPointerY === null ? 0 : e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;

      if (overSky && (dx !== 0 || dy !== 0)) {
        const localX = e.clientX - (r.left - SIDE_PAD);
        const localY = e.clientY - topY;
        const nowSec = performance.now() / 1000;
        const activeEngine =
          activeSeason === "winter" ? snowEngine : ensureSeasonalEngine(activeSeason);
        let touched = activeEngine.handlePointerMove(
          localX,
          localY,
          dx,
          dy,
          e.buttons !== 0,
          nowSec,
        );
        if (activeSeason === "winter") {
          const sceneTouched = winterInteraction.handlePointerMove(
            winterSceneOf(activeScene),
            currentRidge,
            localX,
            localY,
            dx,
            dy,
            nowSec,
          );
          touched = sceneTouched || touched;
        }
        if (touched) kickSnow();
      }
    };

    const onPointerLeave = (): void => {
      resetPointerState();
      if (snowDismissBtn) {
        snowDismissBtn.style.opacity = "0";
        snowDismissBtn.style.pointerEvents = "none";
      }
    };

    const onVisibilityChange = (): void => {
      if (document.hidden) {
        stopLoops();
      } else {
        refreshAutoSeason();
        syncGeometry();
        kickSnow();
        kickFrost();
      }
    };

    const unsubscribeStore = subscribeSeasonalScenery(() => {
      if (disposed) return;
      const snap = getSeasonalScenerySnapshot();
      if (snap.motion !== motionPref) {
        motionPref = snap.motion;
        applyReducedMotion();
      }
      const seasonChanged = snap.resolvedSeason !== activeSeason;
      const sceneChanged = snap.activeScene !== activeScene;
      if (!seasonChanged && !sceneChanged) return;

      activeSeason = snap.resolvedSeason;
      activeScene = snap.activeScene;
      winterInteraction.reset();
      if (seasonChanged) {
        closeMenu();
        resetPointerState();
        snowEngine.clearPuffs();
        hadInitializedTextField = false;
        textRetreatField.reset();
        if (seasonalEngine) {
          seasonalEngine.clearPuffs();
          seasonalEngine.resetPointerTracking();
        }
      }
      if (activeSeason === "winter") {
        syncWinterReservedSpans();
        frostGrowTarget = 1;
      } else {
        ensureSeasonalEngine(activeSeason).setScene(activeScene);
        frostGrowTarget = frostGrowForLen(lastTextLen);
      }
      updateSeasonDatasetAttrs();
      frostGrowCur = frostGrowTarget;
      if (activeCard) {
        recomputeSafeZones();
        drawFrostFrame(true);
        drawSnowStatic();
        kickSnow();
        kickFrost();
      }
    });

    const unsubscribeActions = subscribeSeasonalAction((action) => {
      if (disposed || !activeCard) return;
      if (action === "build-snowman" && activeSeason === "winter") {
        snowEngine.pileAndBuildSnowman(0.28 + Math.random() * 0.44);
        drawFrostFrame(true);
        drawSnowStatic();
        kickSnow();
      } else if (action === "reset-snow") {
        if (activeSeason === "winter") {
          snowEngine.resetSnow();
          winterInteraction.reset();
        } else {
          ensureSeasonalEngine(activeSeason).reset();
        }
        drawFrostFrame(true);
        drawSnowStatic();
        kickSnow();
      }
    });

    scanAndAttach();

    const mountObserver = new MutationObserver(() => {
      scanAndAttach();
    });
    mountObserver.observe(document.body, { childList: true, subtree: true });

    const themeObserver = new MutationObserver(() => refreshTheme());
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-theme-id"],
    });

    const onSelectionChange = (): void => {
      if (disposed || activeSeason !== "winter" || !activeEditor) return;
      const sel = window.getSelection?.();
      if (!sel || !sel.anchorNode || !activeEditor.contains(sel.anchorNode)) return;
      scheduleSafeZoneRefresh();
    };

    window.addEventListener("resize", scheduleSync, { passive: true });
    document.addEventListener("scroll", scheduleSync, { capture: true, passive: true });
    document.addEventListener("selectionchange", onSelectionChange, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", resetPointerState, { passive: true });
    window.addEventListener("pointerup", resetPointerState, { passive: true });
    window.addEventListener("pointercancel", resetPointerState, { passive: true });
    window.addEventListener("blur", onPointerLeave);
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibilityChange);

    const applyReducedMotion = (): void => {
      const next = motionPref === "reduced" || (mq?.matches ?? false);
      if (next === reducedMotion) return;
      reducedMotion = next;
      if (reducedMotion) {
        stopLoops();
        drawFrostFrame(true);
        drawSnowStatic();
      } else {
        kickSnow();
        kickFrost();
      }
    };
    const onMotionChange = (): void => applyReducedMotion();
    mq?.addEventListener?.("change", onMotionChange);

    return () => {
      disposed = true;
      if (syncRaf) {
        window.cancelAnimationFrame(syncRaf);
        syncRaf = 0;
      }
      if (safeZoneRaf) {
        window.cancelAnimationFrame(safeZoneRaf);
        safeZoneRaf = 0;
      }
      mountObserver.disconnect();
      themeObserver.disconnect();
      unsubscribeStore();
      unsubscribeActions();
      window.removeEventListener("resize", scheduleSync);
      document.removeEventListener("scroll", scheduleSync, { capture: true });
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", resetPointerState);
      window.removeEventListener("pointerup", resetPointerState);
      window.removeEventListener("pointercancel", resetPointerState);
      window.removeEventListener("blur", onPointerLeave);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      mq?.removeEventListener?.("change", onMotionChange);
      detachOverlays();
      snowEngine.clearPuffs();
      snowEngine.setOnPileChanged(null);
      seasonalEngine?.clearPuffs();
      seasonalEngine = null;
      if (snowLayer) {
        snowLayer.remove();
        snowLayer = null;
      }
      frostRoot = null;
      frostCanvas = null;
      snowCanvas = null;
      snowDismissBtn = null;
      snowHitStrip = null;
    };
  }, [enabled, labelBuildSnowman, labelResetSnow, labelHideSeasonal]);

  return null;
}
