# Changelog

All notable changes to T3 Seasonal Scenery are documented in this file.

## `v2.2.2` — 2026-12-19

### Fixed
- **Continuous multi-line frost clearance envelopes (left & right):**
  - Replaced independent per-line retreat pill cutouts with contiguous multi-line side envelopes (`buildTextRetreatEnvelopes` + `smoothOuterSideProfile` + `sampleTextEnvelopeAtY` + `textRetreatVisibilityForEnvelopes`) that smooth left and right profiles independently, bridge inter-line gaps without pinching ice wedges between neighboring lines, stay strictly outer-safe (`never cutting into any line`), and decompose fading/wrapped rows into continuous super-level envelopes.
  - Upgraded `softClearEasedTextEnvelopes` to trace a Minkowski-dilated `10px` C1-feathered contour (`8` smoothstep steps) around each grouped envelope while preserving lone-line local clearance, distant cracks, deep-indent separation, short trailing lines, snowman locking/flick, and controls.
  - Updated `collectTextNodeLineRects` and `measureTextareaWrappedLines` so leading-space/tab indentation produces accurate visual line-start X coordinates.

### Verified
- Sanitized Scenery unit tests (`winterSceneryEngine.test.ts` 17/17, `seasonalStore.test.ts` 17/17): 34/34 passed.
- Headless BEFORE (`v2.2.1`) vs AFTER comparison (1/2/4 lines, indented starts, ragged ends + short tail, backspace return, snowman idle/flick, controls): left & right inter-line gap alpha dropped to `0` (`0` nonzero pixels across all measured gaps), `leftContour` mean step dropped `0.358 → 0.123 px`, `topRightHero` & `bottomRightSend` diffs `0 px` on `empty → "a"`.
- `git apply --check` passed on a clean detached checkout of pinned base `6da2eccc26c15a661ef1247c0630867f341a4308`.

## `v2.2.1` — 2026-12-19

### Fixed
- **Winter snowmen vertical grounding & levelness:**
  - Locked each formed snowman's `groundHeight` (`9.5 * cornerTaper`) and set `lean: 0`, removing idle rocking wobble and animated pop-in base drift (`baseY + 5.2 * sm.scale` instead of animated `sc`).
  - Added `getSnowmanBaseY(sm)` across rendering (`drawSnowman`, `drawSnowmanFrontCollar`), hit testing, and topple debris origin so snowmen never bob up and down as snow lands or relaxes around them.
  - Capped snowfall landing height near standing snowmen and preserved each snowman's cradling mound floor during 45s+ idle settling, while preserving slow-motion build, hover wave, fast-flick toppling, and snow refill.
- **Winter ice-crack jumps on single keystrokes (e.g., empty → `"a"`):**
  - Added `measureComposerFrostLayout` in `safeZoneGeometry.ts`, separating fixed-padding structural safe zones (controls, attachments, badges) from transient focus expansion, placeholder text, typed lines, and caret position.
  - Decoupled winter frost crack generation (`buildCornerGeometry` / `buildCornerCracks`) from input state, text length, placeholder, and focus changes. Kept `frostGrowForLen` for non-winter seasons only.
  - Isolated per-branch RNG seeds inside `buildCornerCracks` and `buildCrackBranch` so clipping one branch never perturbs unrelated branches.
  - Added `createTextRetreatField` (with `snap` support for clean initial placeholder clearance) and anisotropic `textRetreatVisibility` (`rx = 36`, `ry = 11`) so only nearby tendrils retreat and fade smoothly in small increments as typed text or the caret approaches (including wrapped lines), returning gradually after backspace/delete. Placeholder text is kept clear strictly at draw time without entering structural safe zones or regenerating cracks.

### Verified
- Unit tests (`winterSceneryEngine.test.ts` 15/15, `seasonalStore.test.ts` 17/17): 32/32 passed.
- Headless composer verification (`empty → "a"`, end-of-line & wrap, delete return, rapid burst, snowman idle with overlays updating, fast flick, Attach/Send/Dictate controls).
- `git apply --check` passed on a clean detached checkout of pinned base `6da2eccc26c15a661ef1247c0630867f341a4308`.

## `v2.2.0` — 2026-12-19

### Changed
- **Summer:** Removed the two un-wipeable left/right shoulder sand anchor blocks so sand, dune grass, shells, pebbles, and shadows wipe cleanly across the full top edge and refill gently.
- **Spring:** Added sprouting pastel daisies (white, blush pink, lavender, buttercup yellow, sky blue) that wipe away into fluttering petals alongside falling cherry blossom petals; landing petals accelerate regrowth.
- **Fall:** Replaced static shoulder piles with a continuous, full-width dynamic maple/oak leaf carpet that accumulates as leaves land, rakes with slow cursor movement, and sweeps cleanly away.
- **Sweeping:** Lowered fast-sweep velocity threshold from `620 px/s` to `260 px/s`.

## `v2.1.0` — 2026-12-19

### Added
- Initial public Scenery-only custom frontend release for `pingdotgg/t3code` (`v0.1.17-nightly.20261218.6431`, commit `6da2eccc26c15a661ef1247c0630867f341a4308`).
- Winter variations (`cottage`, `igloo`, `classic`), interactive snow physics, settled snowmen, contour-molded composer-safe ice frost, and four-season local-date scenery (`winter`, `spring`, `summer`, `fall`).
