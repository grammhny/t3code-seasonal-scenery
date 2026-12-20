# Provenance, Licensing & Audit Summary

## Source Lineage

- **Upstream base:** `https://github.com/pingdotgg/t3code.git`
  - Tag: `v0.1.17-nightly.20261218.6431`
  - Commit: `6da2eccc26c15a661ef1247c0630867f341a4308`
  - License: MIT (`Copyright (c) 2026 T3 Tools Inc.`) — exact copy in [UPSTREAM-LICENSE-T3.txt](UPSTREAM-LICENSE-T3.txt).
- **Scenery v2.3.0 named scenes, launch rotation, and holiday specials:**
  - Full 27-file patch diff `+21456 / -6` against `6da2eccc26c15a661ef1247c0630867f341a4308`: the same 6 upstream integration files as v2.2.x plus 21 files inside `apps/web/src/components/winter/` (new: `sceneCatalog.ts`, `seasonalShared.ts`, `fallSeason.ts`, `springSeason.ts`, `summerSeason.ts` and their tests, `winterVariations.test.ts`, `SeasonalSceneryControls.browser.test.tsx`).
  - Adds per-season named scenes and date-windowed holiday specials, per-launch rotation pinned per session without immediate repeats, a `Reduce motion` option, and tactile leaf/petal/shell interactions. Winter snow physics, snowman ground lock and multi-line frost files (`winterSceneryEngine.ts`, `safeZoneGeometry.ts`) are byte-identical to v2.2.2.
  - Still excludes all unrelated features, docked panels, loopback dashboard links, auth/account data, logs, and personal paths. No audio, no network, no geolocation.
  - `git apply --check` and `git apply` of `patches/t3code-seasonal-scenery-v2.3.0.patch` passed with exit code `0` against a clean detached checkout of `6da2eccc26c15a661ef1247c0630867f341a4308`.
  - In that checkout: `vp test run --project unit src/components/winter` **84 / 84 passed** (8 files), `SeasonalSceneryControls.browser.test.tsx` **2 / 2 passed**, `vp run check` clean on all 27 patched files, and `vp build` succeeded (`index.html` SHA-256 `75E749682B3EC511B300AB95AE8415D5BCDECF0BB8C93A3D87522C92624E728E`, `third-party-licenses.json` emitted at `1,753,328` bytes).
  - Built-frontend verification against an isolated T3 server and synthetic workspace: genuine-relaunch rotation suite (20/20 plus hidden-scenery case), every scene rendered, `0` changed pixels over Attach / Model picker / Dictate / Send, no click interception, reduced motion stops the animation loop, per-frame cost on par with v2.2.2, clean teardown.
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

The `t3-scenery-v2.3-*.png` screenshots were captured directly from the Scenery-only v2.3.0 production build, and the `t3-scenery-v2.2-*` screenshots and MP4 from the Scenery-only v2.2 production build, all running on an isolated synthetic workspace (`alpine-notes`, environment label `demo-local`) with zero private data, zero notifications, and zero extra header buttons.

### Video Metadata (`media/t3-scenery-v2.2-demo.mp4`)

- Resolution: `1280×800`
- Codec / Pixel format: H.264 (High Profile, Level 4.0), `yuv420p` (limited range, BT.709), `progressive`, `+faststart`
- Frame rate: `30 fps` (encoded from `1,002` real-time CDP screencast frames captured over `17.37s`, `~57.7 fps` source cadence)
- Duration: `17.53s`
- Full decode check: `ffmpeg -v error -i t3-scenery-v2.2-demo.mp4 -f null -` exited `0` with empty stderr.

## SHA-256 Checksums

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `patches/t3code-seasonal-scenery-v2.3.0.patch` | 719,272 | `CD39485E9BACD9F8578C0E5F8B92E4D7A80EA52801B59F6BDA80E6CD03E093E1` |
| `patches/t3code-seasonal-scenery-v2.2.2.patch` | 468,786 | `071B3D9B018CFAC25BD379FAAE731529C076195962CA8C757420D57977A52AE8` |
| `patches/t3code-seasonal-scenery-v2.2.1.patch` | 435,726 | `A7D73DD11ED6EAFC0D8472BB7AF4F407487663D2A044FF1D59AC9DF518A3943E` |
| `patches/t3code-seasonal-scenery-v2.2.patch` | 396,758 | `31F4DF12BE1453A89B73B5D647B4C0B2E751A1C490FB02DE18C4E952D5A1068A` |
| `UPSTREAM-LICENSE-T3.txt` | 1,070 | `935D8F2AF0C703F9C39517EE57CC4930B19D02D533BE930B63F0E82F93614B43` |
| `media/t3-scenery-v2.2-demo.mp4` | 430,370 | `AD7318997C4F5E198586B0F2BC3C1E735450FFDFB14903A6A544AED22CDDBB13` |
| `media/t3-scenery-v2.2-fall.png` | 299,315 | `77BDB1A037FBBCF9BA204DF90C849A2481700FD1E43EF4F9F0C00F7A25FD2A01` |
| `media/t3-scenery-v2.2-spring.png` | 297,922 | `C9B0378062361419AFC6481BF7026BA7E6359A41753E34394B1EFDDB1D3E29CB` |
| `media/t3-scenery-v2.2-summer.png` | 288,055 | `677F52BA2DDC3C89C9A0A96895C4D33483E5AF095422B42C5262F031D323BCA2` |
| `media/t3-scenery-v2.2-winter.png` | 314,937 | `8DAE65F512437AD0B090D456161A6DB4FA6B667D35D5ACE18BD49C2EC083D1EE` |
| `media/t3-scenery-v2.3-contact-sheet.png` | 92,668 | `F20F97A4589D97EC957D2014BEE5E6DB6B8E00878079E8833B50A70CC1B09069` |
| `media/t3-scenery-v2.3-fall.png` | 300,089 | `B9BD96540981EC26E0611CEA9E90CD3A1A1B87F41F5D58D78DABF02504225E7B` |
| `media/t3-scenery-v2.3-menu.png` | 355,895 | `7D598FB18BD770A56C44F06E8B944665A793451813D1190E6DD6EA2AB9A25A83` |
| `media/t3-scenery-v2.3-spring.png` | 298,433 | `FFB7E3B61EF743623BDB4065CB3BBADBF7E86E49DA41319F646E95E93018DBC3` |
| `media/t3-scenery-v2.3-summer.png` | 290,251 | `75358CCF3B9566B351700C17C44EBC7EC4EFAAD81D2DDC6D47B516A695F4B870` |
| `media/t3-scenery-v2.3-winter.png` | 320,032 | `E3D57DD60D2ABF90AF2C982133D33BD0CA159874B7AE932623B1513A29814A25` |
| `media/t3-scenery-v2.3-winter-detail.png` | 91,400 | `0E26D6CDF4121C22831EEB4C1C0A85CBFBFE9A68B74705B9832ED5712408411A` |
| `src/apps/web/src/components/winter/fallSeason.test.ts` | 11,420 | `1FDB97FC527BD71F37D6E64FB8BF8A3A68ED672AB9D042E658DC0D3A2EAFA5C7` |
| `src/apps/web/src/components/winter/fallSeason.ts` | 61,256 | `97B00266294ECD4870D022B901A0D4B8A2576ECBEDC2D6EC9FEB9C706CEA6CF3` |
| `src/apps/web/src/components/winter/safeZoneGeometry.ts` | 42,284 | `0EDC42443463B67C7E46B3F4E920AF1B3F369A313F0BEFDBE3BE0625E959DBFB` |
| `src/apps/web/src/components/winter/sceneCatalog.test.ts` | 2,959 | `0C9E3C038CBB3AE4CA18D9EB8F869B482B5540245E0896E0AA8033AE07410366` |
| `src/apps/web/src/components/winter/sceneCatalog.ts` | 6,812 | `05D7CF58E5F884C67962CDED8BF63FD9EDCB611A7C73232DEFD520C73E0B7E8A` |
| `src/apps/web/src/components/winter/seasonalEngines.ts` | 6,513 | `BF998A28592EC8592CC203940B75EE3816314FF482DCF86D12D64BF7CB091435` |
| `src/apps/web/src/components/winter/SeasonalSceneryControls.browser.test.tsx` | 2,708 | `90E249493B9153BCBD6EA0292C3F9D97FC24E2476AA537FC76F1510A9EAE05F3` |
| `src/apps/web/src/components/winter/SeasonalSceneryControls.tsx` | 10,851 | `FE2BD59077DCE606630F6665C4C27958197E7704C8B65AD45690823DF1DC3985` |
| `src/apps/web/src/components/winter/seasonalShared.ts` | 44,779 | `28238DF4AB8182A4A68907C34FAE0EA02B35E28932C6FC795B6D73FA647963D4` |
| `src/apps/web/src/components/winter/seasonalStore.test.ts` | 44,387 | `1A03E52D2D3B3F508B0A20909F5720E8CD2576CBCDDCCA7894F7BD7C3AF89A47` |
| `src/apps/web/src/components/winter/seasonalStore.ts` | 16,011 | `C3F47C0D2E23AB6879517E20E612E1B60E2CC6FBC53E8E6B389165894D4C32B9` |
| `src/apps/web/src/components/winter/springSeason.test.ts` | 10,343 | `B1B897EE61E4E843F7371360BBC4E192A84CF0ADEC3CC66581531CFC7596EA1B` |
| `src/apps/web/src/components/winter/springSeason.ts` | 78,289 | `7B5CED3D78DE82AAA14956DDC8783EF376A6DE217C0EE4E19C2BD70A199E4102` |
| `src/apps/web/src/components/winter/summerSeason.test.ts` | 10,927 | `0644A350179F20BAA7B92CBD074A09496D5F85DB8DF31A150B585315DC9065AE` |
| `src/apps/web/src/components/winter/summerSeason.ts` | 69,577 | `FF05799106F2175DC3F8B0E96B75ACC6F196A22F672BFCC80707FF2C2E640F57` |
| `src/apps/web/src/components/winter/winterSceneryEngine.test.ts` | 45,182 | `42EDF97F3B229473F595657722C9EDE9B293BA5BBE8711E1EC2DD992CC6FB757` |
| `src/apps/web/src/components/winter/winterSceneryEngine.ts` | 114,645 | `9E5FC521B09880A8BFEA7B9B755FDD8FB1A8FE33AC87E29F70AE61B4F01D2AF0` |
| `src/apps/web/src/components/winter/WinterSceneryHost.tsx` | 42,373 | `4974071BC09D3B38841A139C8C4BBA71175AEB3B20327E05F481FAF14CDEE83E` |
| `src/apps/web/src/components/winter/winterSceneryStore.ts` | 2,163 | `D9C6EC490B80F818B644D74A5BF846394C1C8E12C530F78ABD86DD244120CBBE` |
| `src/apps/web/src/components/winter/winterVariations.test.ts` | 6,694 | `CAEB84C90681CBC26EE9BF5BF89017324632D9E14F6C4691789F407DBCD789A2` |
| `src/apps/web/src/components/winter/winterVariations.ts` | 55,138 | `BEBF1482EDE318FBBA05A1396D4D9DDB3FE3CF098597B16C2E92D7DFFB5E5907` |

## Privacy & Static Audit Notes

- All text files in this package and inside the release archive were scanned for personal identifiers, local hostnames, machine paths, credentials, loopback dashboard URLs, and unrelated project terms with zero leaks.
- The only occurrence of the word `secret` in source code is the DOM safe-zone selector `[data-testid*="secret"]` in `safeZoneGeometry.ts` (and its accompanying comment), used solely so ice cracks deflect cleanly around T3 UI secret-chip badges.
- The only `http://` string in source code is the standard W3C SVG namespace URI (`http://www.w3.org/2000/svg`) inside `WinterSceneryHost.tsx`.
- No `.git` directory, logs, auth state, desktop binaries, or local configuration files are included in the release archive.
