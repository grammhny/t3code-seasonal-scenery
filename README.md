# T3 Seasonal Scenery (v2.3.0)

Unofficial, sanitized Canvas 2D seasonal scenery patch and custom-frontend source package for **T3 Code Desktop** (`pingdotgg/t3code`).

> **Unofficial custom frontend.** This project is not affiliated with or endorsed by T3 Tools Inc. Custom frontends execute with T3 Code's desktop permissions — always audit the source/patch before building and make the **Trust and Use** decision manually.

## What's New in v2.3.0

- **Named scenes for every season, same simple menu:** The `Winter scene` pattern (`Rotate each launch`, then named scenes) now exists for every season. Pick a scene by name, or leave `Rotate each launch` on.
  - **Winter:** `Warm-lit house`, `Igloo`, `Quiet classic`, plus new `Pine grove` and `Frozen pond`.
  - **Spring:** `Blossoms & daisies`, `Tulip garden`, `Spring showers`.
  - **Summer:** `Sandy beach`, `Sandcastle`, `Tide pool`.
  - **Fall:** `Leaf carpet`, `Apple orchard`, `Woodland`.
- **Rotate each launch, not each chat:** A new eligible scene is chosen once per app launch for the season that is actually showing, kept for the whole session (thread switches and reloads don't re-roll), and never repeats the previous launch's scene when another is available. Each season keeps its own rotation; a manual pick always wins and persists.
- **Holiday specials, by local date:** Holiday lights (Dec 12–30), New Year's Eve (Dec 31–Jan 1), Lunar New Year, Valentine's Day (Feb 11–14), St. Patrick's Day (Mar 14–17), Easter (the week before Easter Sunday), Midsummer (Jun 19–24), Summer fireworks (Jul 1–5), Halloween (Oct 24–31) and Harvest (US Thanksgiving week).
  - The first launch inside a holiday's dates shows it once; after that it simply joins the rotation.
  - Holidays are listed with their dates under `Holiday specials` in the menu, can be picked any time, and can be left out of rotation with `Holiday specials in rotation`.
- **More to touch:** Slow cursor motion now gathers fall leaves into a heap under the cursor and a quick flick scatters them; spring petals sweep into little drifts; summer shells tumble and settle.
  - Scene props react too: the sandcastle crumbles a little and rebuilds, the tide-pool crab scuttles off and wanders back, the hedgehog tucks in, the Easter bunny ducks, pine boughs shed snow, and holiday bulbs ripple.
- **Reduce motion option:** A `Reduce motion` menu switch freezes the scenery into a still frame, in addition to honoring the system `prefers-reduced-motion` setting.
- **Winter unchanged where it matters:** Snow physics, the locked snowman ground height, smooth multi-line frost, composer controls and keyboard behavior are the same as v2.2.2. Existing winter scene choices carry over automatically.

## What's New in v2.2.2

- **Smooth contiguous multi-line frost side envelopes (left & right):** Grouped adjacent multi-line blocks (splitting cleanly at blank lines) and smoothed left and right outer silhouettes independently so neighboring lines bridge internal vertical gaps without pinching ice wedges or cutting into any line.
- **Outer-safe ragged/indented shaping:** Interior valleys bridge smoothly across moderate steps while deep indents stay cleanly decoupled, fading/wrapped rows decompose into continuous super-level envelopes, and `softClearEasedTextEnvelopes` traces a Minkowski-dilated `10 px` C1-feathered contour (`8` smoothstep steps). Lone-line local clearance, distant cracks, snowmen, controls, and non-winter seasons are unchanged. See [CHANGELOG.md](CHANGELOG.md).

## What's New in v2.2.1

- **Winter snowmen stay grounded & level:** Locked each formed snowman's `groundHeight` and `lean: 0`, unified `getSnowmanBaseY(sm)` across rendering/hit-testing/topple debris, and capped snowfall landing height near standing snowmen so they never bob up and down while preserving slow build, hover wave, fast-flick topple, and snow refill.
- **No ice-crack jumps on single keystrokes:** Separated fixed structural safe zones from focus expansion, placeholder text, typed lines, and caret position (`measureComposerFrostLayout`), decoupled crack generation from input state/text length, isolated per-branch RNG seeds, and added smooth incremental retreat/fade (`createTextRetreatField` + anisotropic `textRetreatVisibility`) near typed text and the caret (with gradual return on delete and draw-time placeholder clearance). See [CHANGELOG.md](CHANGELOG.md).

## What's New in v2.2

- **Summer:** Removed the two protected shoulder sand blocks — the entire sand berm (including both shoulders, shells, pebbles, and dune grass) now sculpts and wipes cleanly all the way down to bare glass with smooth slopes and gentle wind refill.
- **Spring:** Added sprouting pastel daisies (white, blush pink, lavender, buttercup yellow, and sky blue) along the full composer top edge. Daisies and fallen cherry blossom petals both wipe away cleanly into fluttering matching petals and regrow smoothly alongside continuously falling cherry blossoms.
- **Fall:** Upgraded from shoulder-only mounds to a full-width continuous autumn leaf carpet that visibly accumulates thicker as falling maple and oak leaves land, supports slow cursor raking into piles, and sweeps cleanly away into swirling gusts.
- **Pure Scenery-only media:** All screenshots and the demo video are now captured directly from the clean Scenery-only v2.2 production build (without any unrelated header buttons).

## Features

- **Four local-calendar seasons** resolved strictly from `Date.getMonth()` with zero network calls, zero geolocation, and zero identity collection:
  - **Winter (Dec–Feb):** Composer-safe frost & ice cracks, speed-based snow physics (slow cursor motion piles textured snow; medium/fast sweeps clear snow with spray puffs; steady snowfall replenishes cleared troughs), settled flickable snowmen, and five winter scenes (`Warm-lit house`, `Igloo`, `Quiet classic`, `Pine grove`, `Frozen pond`) plus four holiday specials.
  - **Spring (Mar–May):** Sprouting pastel daisies, blossom branches, sweepable petals, and three scenes (`Blossoms & daisies`, `Tulip garden`, `Spring showers`) plus St. Patrick's Day and Easter.
  - **Summer (Jun–Aug):** Sculptable golden sand berm with nudgeable shells and pebbles, and three scenes (`Sandy beach`, `Sandcastle`, `Tide pool`) plus Midsummer and Summer fireworks.
  - **Fall (Sep–Nov):** Accumulating maple and oak leaf carpet that gathers under a slow cursor and scatters on a flick, and three scenes (`Leaf carpet`, `Apple orchard`, `Woodland`) plus Halloween and Harvest.
- **Composer-safe geometry:** Art and frost cracks bend and clip around padded safe zones for Attach, Model Picker, Dictate, Send, prompt text, labels, and focus rings so every control stays visible and clickable. The scenery never intercepts clicks.
- **Compact top-right controls:** One-click seasonal toggle (dynamic season icon) and a compact options menu (`Season`, `<Season> scene` with `Rotate each launch`, `Holiday specials`, `Holiday specials in rotation`, `Reduce motion`, and per-season reset actions), persisted locally in `localStorage` / `sessionStorage`.
- **Accessibility & isolation:** Honors `prefers-reduced-motion` plus a `Reduce motion` menu switch, plays no sounds, performs zero network requests, adds no background services, and touches no desktop bridge APIs or backend routes.

## Visual Showcase

All v2.3 screenshots were captured from the Scenery-only v2.3.0 production build against an isolated synthetic workspace.

| Winter (Holiday lights) | Spring (Tulip garden) |
| --- | --- |
| ![Winter scenery](media/t3-scenery-v2.3-winter.png) | ![Spring scenery](media/t3-scenery-v2.3-spring.png) |

| Summer (Sandcastle) | Fall (Apple orchard) |
| --- | --- |
| ![Summer scenery](media/t3-scenery-v2.3-summer.png) | ![Fall scenery](media/t3-scenery-v2.3-fall.png) |

| Winter menu | More scenes (Igloo, Pine grove, Frozen pond, Spring showers, Tide pool, Woodland) |
| --- | --- |
| ![Seasonal scenery menu](media/t3-scenery-v2.3-menu.png) | ![More scenes](media/t3-scenery-v2.3-contact-sheet.png) |

Holiday lights close-up: [media/t3-scenery-v2.3-winter-detail.png](media/t3-scenery-v2.3-winter-detail.png). The v2.2 demo video is still available at [media/t3-scenery-v2.2-demo.mp4](media/t3-scenery-v2.2-demo.mp4).

## Audited Target Version

| Field | Value |
| --- | --- |
| Upstream repository | `https://github.com/pingdotgg/t3code.git` |
| Upstream tag | `v0.1.17-nightly.20261218.6431` |
| Upstream commit | `6da2eccc26c15a661ef1247c0630867f341a4308` |
| Patch file | `patches/t3code-seasonal-scenery-v2.3.0.patch` (27 files, `+21456 / -6`) |
| Patch SHA-256 | `CD39485E9BACD9F8578C0E5F8B92E4D7A80EA52801B59F6BDA80E6CD03E093E1` |
| Upstream official guide | [docs/user/custom-frontends.md](https://github.com/pingdotgg/t3code/blob/v0.1.17-nightly.20261218.6431/docs/user/custom-frontends.md) |

Other T3 Code versions are not verified. Check **About T3 Code** before loading a built frontend.

## Build from Source (Recommended)

This repository ships only the sanitized Scenery v2.3.0 source files and unified diff — never modified application binaries or repacked `app.asar` files.

1. **Check out the pinned upstream commit in a separate folder:**

   ```sh
   git clone https://github.com/pingdotgg/t3code.git t3code-scenery-build
   cd t3code-scenery-build
   git fetch origin tag v0.1.17-nightly.20261218.6431
   git checkout --detach v0.1.17-nightly.20261218.6431
   git rev-parse HEAD
   # Must equal: 6da2eccc26c15a661ef1247c0630867f341a4308
   ```

2. **Audit and apply the Scenery-only patch:**

   ```sh
   git apply --check /path/to/t3code-seasonal-scenery/patches/t3code-seasonal-scenery-v2.3.0.patch
   git apply /path/to/t3code-seasonal-scenery/patches/t3code-seasonal-scenery-v2.3.0.patch
   ```

3. **Install dependencies, run Scenery unit tests, and build `apps/web/dist` (using upstream Vite+ `vp`):**

   ```sh
   vp i
   cd apps/web
   vp test run --project unit src/components/winter
   vp build
   ```

4. **Verify generated notices:** Inspect `apps/web/dist/index.html` and `apps/web/dist/third-party-licenses.json` before loading.

## Install a Built Folder or Release ZIP

If you built `apps/web/dist` yourself (or downloaded a verified prebuilt Scenery-only release ZIP whose version matches **About T3 Code**):

1. Save any unsent drafts in T3 Code.
2. Confirm **About T3 Code** shows `0.1.17-nightly.20261218.6431`.
3. If using a ZIP, extract the entire archive to a permanent local folder you plan to keep (the folder containing `index.html`).
4. In T3 Code Desktop, open **View → Use Custom Frontend…** (on Windows and Linux, tap **Alt** to reveal the menu bar).
5. Select the folder containing `index.html` (for example, `t3code-scenery-build/apps/web/dist`).
6. **Manual trust decision:** Review the path carefully and click **Trust and Use** yourself only after verifying the source and build. Never delegate or automate clicking **Trust and Use**.

## Rollback

To return to the official bundled frontend at any time:

- Open **View → Restore Bundled Frontend** (works even if a custom frontend fails to load or renders blank).
- On load/crash screens, click **Use bundled frontend**.

See upstream's [Custom frontends on desktop](https://github.com/pingdotgg/t3code/blob/v0.1.17-nightly.20261218.6431/docs/user/custom-frontends.md) guide for full recovery details.

## Contents

- `patches/t3code-seasonal-scenery-v2.3.0.patch` — Current unified diff against `6da2eccc26c15a661ef1247c0630867f341a4308` (previous patches kept at `patches/t3code-seasonal-scenery-v2.2.2.patch`, `patches/t3code-seasonal-scenery-v2.2.1.patch` and `patches/t3code-seasonal-scenery-v2.2.patch`).
- `src/apps/web/src/components/winter/` — Sanitized Scenery v2.3.0 TypeScript source and test files for direct inspection.
- `media/` — v2.3 seasonal, menu and scene screenshots captured from the Scenery-only v2.3.0 build (plus the v2.2 screenshots and demo MP4), all in an isolated synthetic workspace.
- `PROVENANCE.md` — Source lineage, SHA-256 checksums, and privacy/license audit record.
- `AGENTS.md` — Step-by-step safety instructions for AI coding agents.
- `LICENSE` — MIT License for this Scenery patch/overlay.
- `UPSTREAM-LICENSE-T3.txt` — Upstream MIT License for `pingdotgg/t3code`.

## Licensing & Attribution

- Seasonal Scenery v2.3.0 patch, overlay components, and documentation are licensed under the [MIT License](LICENSE).
- T3 Code is developed by T3 Tools Inc. and licensed under the MIT License (`Copyright (c) 2026 T3 Tools Inc.`); see [UPSTREAM-LICENSE-T3.txt](UPSTREAM-LICENSE-T3.txt).
- When building `apps/web/dist` from the upstream monorepo, Vite+ emits `third-party-licenses.json` inside the build output. Retain that file alongside any redistributed build archive.
