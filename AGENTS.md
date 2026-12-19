# AGENTS.md — Safe Agent Guide for T3 Seasonal Scenery v2.1

Follow every step below when building, testing, auditing, or upgrading this Scenery-only custom frontend patch for T3 Code Desktop (`pingdotgg/t3code`).

## Hard Safety Rules

1. **Isolated checkout only.** Never modify the user's live `~/.t3` data directory, installed desktop application files, or unrelated repositories.
2. **Never tamper with desktop integrity.** Never unpack/repack `app.asar`, disable application signature/integrity checks, or inject scripts into the running app.
3. **Never automate the trust dialog.** T3 Code's **Trust and Use** confirmation belongs strictly to the human user. Stop after building `apps/web/dist`, report the exact path and SHA-256 of `index.html`, and let the human decide whether to click **Trust and Use**.
4. **No unsolicited network or credential access.** Do not read user credentials, accounts, or chat history. This patch performs zero network calls and uses only local `localStorage` / `sessionStorage` keys under `t3code:winter-scenery:*` and `t3code:seasonal-scenery:*`.
5. **No unrequested publishing.** Do not push branches, create public repositories, or post media externally unless explicitly instructed by the user.

## Step-by-Step Build & Verification Procedure

1. **Verify pinned upstream commit:**

   ```sh
   git clone https://github.com/pingdotgg/t3code.git t3code-scenery-build
   cd t3code-scenery-build
   git fetch origin tag v0.1.17-nightly.20261218.6431
   git checkout --detach v0.1.17-nightly.20261218.6431
   git rev-parse HEAD
   ```

   Expected SHA: `6da2eccc26c15a661ef1247c0630867f341a4308`. Stop and ask the user if their **About T3 Code** version differs.

2. **Audit the patch before applying:**
   - Verify `patches/t3code-seasonal-scenery-v2.1.patch` SHA-256 matches `PROVENANCE.md` (`461EDE8601281E403FC19BC0DFFCE977B7E54736AD5FB5B46DD481C76F6B8CEA`).
   - Confirm only these 6 upstream files are modified:
     - `apps/web/src/AppRoot.tsx`
     - `apps/web/src/components/ChatView.tsx`
     - `apps/web/src/components/NoActiveThreadState.tsx`
     - `apps/web/src/components/RightPanelTabs.tsx`
     - `apps/web/src/components/chat/ChatHeader.tsx`
     - `apps/web/src/components/chat/PanelLayoutControls.tsx`
   - Confirm all 10 added files reside inside `apps/web/src/components/winter/`.
   - Confirm there are no external HTTP URLs (other than the standard SVG XML namespace URI `http://www.w3.org/2000/svg`), no `fetch`/`WebSocket`/`XMLHttpRequest` calls, and no `desktopBridge` mutations.

3. **Dry-run and apply patch:**

   ```sh
   git apply --check /path/to/patches/t3code-seasonal-scenery-v2.1.patch
   git apply /path/to/patches/t3code-seasonal-scenery-v2.1.patch
   ```

4. **Install, test, and build (isolated checkout):**

   ```sh
   vp i
   cd apps/web
   vp test run --project unit src/components/winter/seasonalStore.test.ts src/components/winter/winterSceneryEngine.test.ts
   vp build
   ```

   Verify `apps/web/dist/index.html` and `apps/web/dist/third-party-licenses.json` exist. Do not set `VITE_HTTP_URL` or `VITE_WS_URL` when building for T3 Desktop.

5. **Hand off for manual human loading:**
   Report the absolute path to `apps/web/dist`, the SHA-256 of `apps/web/dist/index.html`, test results, and instruct the user:
   - Save any unsent drafts in T3 Code.
   - Open **View → Use Custom Frontend…** (tap **Alt** on Windows/Linux to show the menu bar).
   - Select `apps/web/dist` (the folder containing `index.html`).
   - Review and click **Trust and Use** manually.

## Rollback

Instruct the user to open **View → Restore Bundled Frontend** (or click **Use bundled frontend** on any load/crash fallback screen). This clears the saved custom-frontend choice without affecting app data, projects, or servers.

## Upgrading to a Newer T3 Code Release

Follow the "Keep your fork up to date" section in upstream `docs/user/custom-frontends.md`: fetch the exact release tag matching **About T3 Code**, re-apply the patch, resolve any header-width or layout conflicts carefully without removing composer safe-zone clearance, run `vp i`, `vp run check`, the Scenery unit tests, and `vp build`.
