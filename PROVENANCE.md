# Provenance, Licensing & Audit Summary

## Source Lineage

- **Upstream base:** `https://github.com/pingdotgg/t3code.git`
  - Tag: `v0.1.17-nightly.20261218.6431`
  - Commit: `6da2eccc26c15a661ef1247c0630867f341a4308`
  - License: MIT (`Copyright (c) 2026 T3 Tools Inc.`) — exact copy in [UPSTREAM-LICENSE-T3.txt](UPSTREAM-LICENSE-T3.txt).
- **Scenery v2.2.2 smooth multi-line frost side envelopes:**
  - Updates only 3 winter files (`safeZoneGeometry.ts`, `winterSceneryEngine.ts`, `winterSceneryEngine.test.ts`; full 16-file patch diff `+13542 / -6` against `6da2eccc26c15a661ef1247c0630867f341a4308`, previous 13 files identical to `v2.2.1`).
  - Groups contiguous multi-line blocks into smooth outer side envelopes (left and right smoothed independently), bridges inter-line gaps without cutting into any line, decomposes fading/wrapped rows into continuous super-level envelopes, traces Minkowski-dilated `10 px` C1-feathered contours, and measures leading-space/tab indentation accurately.
  - `git apply --check patches/t3code-seasonal-scenery-v2.2.2.patch` passed with exit code `0` against a clean detached checkout of `6da2eccc26c15a661ef1247c0630867f341a4308`.
  - Unit tests (`vp test run --project unit` on the exact sanitized `winterSceneryEngine.test.ts` and `seasonalStore.test.ts`): **34 / 34 passed** (`17` + `17`).
- **Scenery v2.2.1 winter regression fix:**
  - Updates only 4 winter files (`WinterSceneryHost.tsx`, `safeZoneGeometry.ts`, `winterSceneryEngine.ts`, `winterSceneryEngine.test.ts`; full 16-file patch diff `+12608 / -6` against `6da2eccc26c15a661ef1247c0630867f341a4308`, previous 12 files identical to `v2.2.0`).
  - Fixes formed snowman vertical grounding/levelness (`groundHeight` locked, `lean: 0`, unified `getSnowmanBaseY(sm)`, capped snowfall landing height near standing snowmen) and decouples ice-crack generation from input state/text length/placeholder/focus (`measureComposerFrostLayout`, isolated per-branch RNG seeds, smooth `createTextRetreatField` + anisotropic `textRetreatVisibility` retreat and gradual return).
  - `git apply --check patches/t3code-seasonal-scenery-v2.2.1.patch` passed with exit code `0` against a clean detached checkout of `6da2eccc26c15a661ef1247c0630867f341a4308`.
  - Unit tests (`vp test run --project unit` on the exact sanitized `winterSceneryEngine.test.ts` and `seasonalStore.test.ts`): **32 / 32 passed** (`15` + `17`).
- **Scenery v2.2 public release scope:**
  - Includes **only** the sanitized Seasonal Scenery v2.2 overlay (`apps/web/src/components/winter/`) and the 6 minimal upstream layout/mount integration diffs (`16` files, `+11385 / -6`).
  - v2.2 updates `seasonalEngines.ts` and `seasonalStore.test.ts` so Summer sand shoulders wipe cleanly with zero cliff blocks, Spring sprouts pastel daisies alongside falling cherry blossom petals (both wipeable and regrowing), and Fall maintains a continuous full-width accumulating maple/oak leaf layer with raking and scattering.
  - Excludes all unrelated features, docked panels, loopback dashboard links, legacy injected scripts, auth/account data, logs, and personal paths.
  - Top-right controls component (`SeasonalSceneryControls.tsx`) provides only the seasonal on/off toggle and compact seasonal options menu, with header width reservations matched (`w-44` / `w-40` / `pr-44` / `pr-40`).
- **Build & verification:**
  - `git apply --check patches/t3code-seasonal-scenery-v2.2.patch` passed with exit code `0` against a clean detached checkout of `6da2eccc26c15a661ef1247c0630867f341a4308`.
  - Unit tests (`vp test run --project unit src/components/winter/seasonalStore.test.ts src/components/winter/winterSceneryEngine.test.ts`): **28 / 28 passed**.
  - Production build (`vp build` in `apps/web`): succeeded cleanly (`index.html` SHA-256 `722ED88BAC74A350ADE9E42CF7086077C434AB9BDBF7F94AAEB7BA693C9428F2`, `third-party-licenses.json` emitted at `1,753,328` bytes).

## Demo Capture Notes

All screenshots and the MP4 in `media/` were captured directly from the pure Scenery-only v2.2 production build running on an isolated synthetic workspace (`alpine-notes`, environment label `demo-local`) with zero private data, zero notifications, and zero extra header buttons.

### Video Metadata (`media/t3-scenery-v2.2-demo.mp4`)

- Resolution: `1280×800`
- Codec / Pixel format: H.264 (High Profile, Level 4.0), `yuv420p` (limited range, BT.709), `progressive`, `+faststart`
- Frame rate: `30 fps` (encoded from `1,002` real-time CDP screencast frames captured over `17.37s`, `~57.7 fps` source cadence)
- Duration: `17.53s`
- Full decode check: `ffmpeg -v error -i t3-scenery-v2.2-demo.mp4 -f null -` exited `0` with empty stderr.

## SHA-256 Checksums

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `patches/t3code-seasonal-scenery-v2.2.2.patch` | 468,786 | `071B3D9B018CFAC25BD379FAAE731529C076195962CA8C757420D57977A52AE8` |
| `patches/t3code-seasonal-scenery-v2.2.1.patch` | 435,726 | `A7D73DD11ED6EAFC0D8472BB7AF4F407487663D2A044FF1D59AC9DF518A3943E` |
| `patches/t3code-seasonal-scenery-v2.2.patch` | 396,758 | `31F4DF12BE1453A89B73B5D647B4C0B2E751A1C490FB02DE18C4E952D5A1068A` |
| `UPSTREAM-LICENSE-T3.txt` | 1,070 | `935D8F2AF0C703F9C39517EE57CC4930B19D02D533BE930B63F0E82F93614B43` |
| `media/t3-scenery-v2.2-demo.mp4` | 430,370 | `AD7318997C4F5E198586B0F2BC3C1E735450FFDFB14903A6A544AED22CDDBB13` |
| `media/t3-scenery-v2.2-winter.png` | 314,937 | `8DAE65F512437AD0B090D456161A6DB4FA6B667D35D5ACE18BD49C2EC083D1EE` |
| `media/t3-scenery-v2.2-spring.png` | 297,922 | `C9B0378062361419AFC6481BF7026BA7E6359A41753E34394B1EFDDB1D3E29CB` |
| `media/t3-scenery-v2.2-summer.png` | 288,055 | `677F52BA2DDC3C89C9A0A96895C4D33483E5AF095422B42C5262F031D323BCA2` |
| `media/t3-scenery-v2.2-fall.png` | 299,315 | `77BDB1A037FBBCF9BA204DF90C849A2481700FD1E43EF4F9F0C00F7A25FD2A01` |
| `src/apps/web/src/components/winter/SeasonalSceneryControls.tsx` | 7,581 | `689DFF20966357A2D5FB657E6C89401105DCB3FB686F56081AE0CADBD91F857C` |
| `src/apps/web/src/components/winter/WinterSceneryHost.tsx` | 41,460 | `1306209362E7D6BBEE3E17174D24F34D5B1872CDBA62D38B41B68ADDFFC96809` |
| `src/apps/web/src/components/winter/safeZoneGeometry.ts` | 42,284 | `0EDC42443463B67C7E46B3F4E920AF1B3F369A313F0BEFDBE3BE0625E959DBFB` |
| `src/apps/web/src/components/winter/seasonalEngines.ts` | 131,650 | `9FF451D1DF5ED93E6B6670EE80F3DD28DC83325DBF89E18C8F4B251C85EB50AE` |
| `src/apps/web/src/components/winter/seasonalStore.ts` | 11,829 | `AC071C164A18A8FBB0ABB7BAC8A32D3EB621C5D880BF0CE4CF70BFBDBB92F6C9` |
| `src/apps/web/src/components/winter/seasonalStore.test.ts` | 31,476 | `1CB7FCED35C7CCE81618EF04C577C4EE3F556D8269AEEFC13346BF00425DEF9A` |
| `src/apps/web/src/components/winter/winterSceneryEngine.ts` | 114,645 | `9E5FC521B09880A8BFEA7B9B755FDD8FB1A8FE33AC87E29F70AE61B4F01D2AF0` |
| `src/apps/web/src/components/winter/winterSceneryEngine.test.ts` | 45,182 | `42EDF97F3B229473F595657722C9EDE9B293BA5BBE8711E1EC2DD992CC6FB757` |
| `src/apps/web/src/components/winter/winterSceneryStore.ts` | 2,163 | `D9C6EC490B80F818B644D74A5BF846394C1C8E12C530F78ABD86DD244120CBBE` |
| `src/apps/web/src/components/winter/winterVariations.ts` | 17,268 | `BC8F168907B6F307410775FF7134271ED9164BDB6CD4BC2F333F3C94F931ABF9` |

## Privacy & Static Audit Notes

- All text files in this package and inside the release archive were scanned for personal identifiers, local hostnames, machine paths, credentials, loopback dashboard URLs, and unrelated project terms with zero leaks.
- The only occurrence of the word `secret` in source code is the DOM safe-zone selector `[data-testid*="secret"]` in `safeZoneGeometry.ts` (and its accompanying comment), used solely so ice cracks deflect cleanly around T3 UI secret-chip badges.
- The only `http://` string in source code is the standard W3C SVG namespace URI (`http://www.w3.org/2000/svg`) inside `WinterSceneryHost.tsx`.
- No `.git` directory, logs, auth state, desktop binaries, or local configuration files are included in the release archive.
