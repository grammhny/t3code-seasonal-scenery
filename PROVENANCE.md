# Provenance, Licensing & Audit Summary

## Source Lineage

- **Upstream base:** `https://github.com/pingdotgg/t3code.git`
  - Tag: `v0.1.17-nightly.20261218.6431`
  - Commit: `6da2eccc26c15a661ef1247c0630867f341a4308`
  - License: MIT (`Copyright (c) 2026 T3 Tools Inc.`) — exact copy in [UPSTREAM-LICENSE-T3.txt](UPSTREAM-LICENSE-T3.txt).
- **Scenery v2.1 public release scope:**
  - Includes **only** the sanitized Seasonal Scenery v2.1 overlay (`apps/web/src/components/winter/` excluding any unrelated tooling) and the 6 minimal upstream layout/mount integration diffs.
  - Excludes all unrelated features, docked panels, loopback dashboard links, legacy injected scripts, auth/account data, logs, and personal paths.
  - Top-right controls component was cleanly decoupled and renamed to `SeasonalSceneryControls.tsx` (providing only the seasonal on/off toggle and compact seasonal options menu).
  - Upstream header width reservations were matched cleanly to the two seasonal controls (`w-44` / `w-40` / `pr-44` / `pr-40`).
- **Patch verification:**
  - `git apply --check patches/t3code-seasonal-scenery-v2.1.patch` passed with exit code `0` against a clean detached checkout of `6da2eccc26c15a661ef1247c0630867f341a4308`.

## Demo Capture Distinction

The screenshots and MP4 in `media/` were recorded against the verified Seasonal Scenery v2.1 frontend build running on an isolated synthetic workspace (`alpine-notes`, environment label `demo-local`) with fake/empty thread data, zero desktop notifications, and zero private content. The public source patch and `src/` files in this repository are strictly Scenery-only (without the optional docked dashboard toggle visible at the far right of the top bar in the captured build).

### Video Metadata (`media/t3-scenery-v2.1-demo.mp4`)

- Resolution: `1280×800`
- Codec / Pixel format: H.264 (High Profile, Level 4.0), `yuv420p` (limited range, BT.709), `progressive`, `+faststart`
- Frame rate: `30 fps` (encoded from `1,004` real-time CDP screencast frames captured over `17.87s`, `~56.2 fps` source cadence)
- Duration: `17.97s`
- Full decode check: `ffmpeg -v error -i t3-scenery-v2.1-demo.mp4 -f null -` exited `0` with empty stderr.

## SHA-256 Checksums

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `patches/t3code-seasonal-scenery-v2.1.patch` | 374,388 | `461EDE8601281E403FC19BC0DFFCE977B7E54736AD5FB5B46DD481C76F6B8CEA` |
| `UPSTREAM-LICENSE-T3.txt` | 1,070 | `935D8F2AF0C703F9C39517EE57CC4930B19D02D533BE930B63F0E82F93614B43` |
| `media/t3-scenery-v2.1-demo.mp4` | 466,385 | `A814D66DAC5A5ABC6BFF1C92CB4AABD208089AB9EE0C973F98C1F4CFD7299AF5` |
| `media/t3-scenery-v2.1-winter.png` | 321,915 | `D2B166D8738E6BC108F45C6E57B35973FC0EE23ABB693D8BCBB578B98E60A349` |
| `media/t3-scenery-v2.1-spring.png` | 296,562 | `085C9101FBDB9F5261A5DCEA69DAE929C58D26CC36002EDCE9FB0029C017E3BF` |
| `media/t3-scenery-v2.1-summer.png` | 294,645 | `7917E979304DD52F82D283FE3B1560F44EEF6F10C4AE94292FA54DDE9B6198F7` |
| `media/t3-scenery-v2.1-fall.png` | 297,041 | `A42F6E7FC2712556EE88EF1FD29DBA04507DE7E87C775438AF9AEE9B59806760` |
| `src/apps/web/src/components/winter/SeasonalSceneryControls.tsx` | 7,581 | `689DFF20966357A2D5FB657E6C89401105DCB3FB686F56081AE0CADBD91F857C` |
| `src/apps/web/src/components/winter/WinterSceneryHost.tsx` | 38,650 | `7154ADABA1AC8B0082B286841E680FD7F2B4FA9FBC28DF6EAC0989747A6041D8` |
| `src/apps/web/src/components/winter/safeZoneGeometry.ts` | 30,371 | `85138E619343D32624195EC2032D625565D70B970C561D8416FC3267095FDBAA` |
| `src/apps/web/src/components/winter/seasonalEngines.ts` | 113,804 | `EBCA2364E76CD35AB857B0565EAE21CD9DA1BB632895F3F8007E8386B4310726` |
| `src/apps/web/src/components/winter/seasonalStore.ts` | 11,829 | `AC071C164A18A8FBB0ABB7BAC8A32D3EB621C5D880BF0CE4CF70BFBDBB92F6C9` |
| `src/apps/web/src/components/winter/seasonalStore.test.ts` | 27,527 | `3C100FE2AD31E0414FB63A51089442094A824F6893B04981343D83C12021D962` |
| `src/apps/web/src/components/winter/winterSceneryEngine.ts` | 81,096 | `1330A0B41E545F49D883BB91F0C7DDB0E99E326FCD5E1F15501B7582F42C7739` |
| `src/apps/web/src/components/winter/winterSceneryEngine.test.ts` | 23,585 | `A660A80729A229616C3646E4B09EB430FC00F1308982EB1180859FF74F61EF36` |
| `src/apps/web/src/components/winter/winterSceneryStore.ts` | 2,163 | `D9C6EC490B80F818B644D74A5BF846394C1C8E12C530F78ABD86DD244120CBBE` |
| `src/apps/web/src/components/winter/winterVariations.ts` | 17,268 | `BC8F168907B6F307410775FF7134271ED9164BDB6CD4BC2F333F3C94F931ABF9` |

## Privacy & Static Audit Notes

- All text files in this package and inside the release archive were scanned for personal identifiers, local hostnames, machine paths, credentials, loopback dashboard URLs, and unrelated project terms with zero leaks.
- The only occurrence of the word `secret` in source code is the DOM safe-zone selector `[data-testid*="secret"]` in `safeZoneGeometry.ts` (and its accompanying comment), used solely so ice cracks deflect cleanly around T3 UI secret-chip badges.
- The only `http://` string in source code is the standard W3C SVG namespace URI (`http://www.w3.org/2000/svg`) inside `WinterSceneryHost.tsx`.
- No `.git` directory, logs, auth state, desktop binaries, or local configuration files are included in the release archive.
