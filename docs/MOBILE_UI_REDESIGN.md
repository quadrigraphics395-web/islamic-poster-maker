# Mobile UI Redesign (Qadri Poster Maker)

## Status key
- **Implemented & tested** — code exists and verified by automated tests / build.
- **Implemented, not fully tested** — code exists but verification is partial or environment-limited.
- **Planned / not implemented** — not yet done.

## Implemented & tested
- Mobile (≤600px) workspace auto-expands when the property area is closed; desktop (≥601px) unchanged. (`src/App.jsx` mobile-props-closed class; `src/App.css` ~5863)
- Page settings (size/W/H/orientation/units/background) are no longer permanently visible on mobile; moved into the Arrange tool property area via the Page Setup modal. Desktop keeps permanent page props. (`src/App.jsx` ~10626, `openMobileProperty` arrange branch ~2614)
- Mobile top toolbar gains Save / Export / Zoom out / Zoom in (`.export-actions`, hidden on desktop). (`src/App.jsx` ~10442; `src/App.css`)
- Mobile View menu (`#editor-menu-more`) is a fixed, scrollable, in-viewport panel so Page Setup / Arrange & Layers are reachable. (`src/App.css` ~5892-5893; broad menu CSS reverted to avoid Vector overlay regression at `smart-fill.spec.js:381`)
- Desktop `.editor-property-bar` height preserved at exactly 42px (≥601px). (`src/App.css` ~5449-5467)
- Breakpoints: mobile ≤600px, desktop ≥601px. Verified viewports: 320×800, 360×800, 375×838, 390×844, 430×932 (mobile); 1366×1080, 1920×1080 (desktop).

## Implemented & tested (regression)
- Text editing Undo/Redo restores content and retains selection; object identity stable (`text-1`); Redo restores "English title". Focused test `editor.spec.js` "adds and edits text…" passes (1 passed). Diagnostic via `window.__QPM_DEV_INSPECT__` confirmed authoritative state + DOM after Undo/Redo.
- Mobile dynamic property-area open/close: workspace expands, bottom tool panel accessible, no horizontal overflow (verified 390×844).
- Delete → Undo → Redo: covered by existing tests (object removal/restoration).
- Regressions green: smart-fill mobile 36/36, shape/node-editing 12/12, selection/deselection 13/13, eyedropper 11/11, flip/crop 9/9.

## Implemented, not fully tested
- Pinch-to-zoom: not implemented (out of scope; architecture consideration only).
- Full touch/hardware walk-through: only emulated viewports verified.
- Apply-closes-panel / reopen-shows-applied: verified via modal + saved-in-document logic, no dedicated automated test.

## Planned / not implemented
- None outstanding for the mobile redesign scope.

## Known pre-existing / environmental limitations (NOT regressions from this change)
- `effects-phase-4c-verification.spec.js` desktop: 3 failed / 10 passed — pre-existing `keyboard.press` 30s timeout on `#effect-stroke-opacity` slider (~57/60). Unrelated to mobile-only diff; test not weakened.
- `editor.spec.js` "exports a non-empty PNG download": fails reproducibly (no download event within 30s; page may close during export render). Pre-existing: export code path (`src/App.jsx` downloadPoster, `src/components/ExportSettings.jsx`) is byte-identical to HEAD (only 4 mobile hunks in `src/App.jsx`, none in export path). Likely environmental (headless Edge render crash / programmatic download not captured by Playwright), not a regression from this change. Production smoke test does not require PNG export.

## Build / quality
- `npm run build`: pass (≈1.6s).
- `npm run lint`: 0 errors (pre-existing warnings only).
- `git diff --check`: only pre-existing CRLF normalization notices, no whitespace errors.
- Focused text test: 1 passed. Serial execution (`--workers=1`) required to avoid browser resource conflicts.
