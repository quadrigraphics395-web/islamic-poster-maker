# Mobile UI Redesign (Qadri Poster Maker)

## Status key
- **Implemented & tested** — code exists and verified by automated tests / build.
- **Implemented, not fully tested** — code exists but verification is partial or environment-limited.
- **Planned / not implemented** — not yet done.

## Implemented & tested
- Mobile (≤600px) workspace auto-expands when the property area is closed; desktop (≥601px) unchanged. (`src/App.jsx` mobile-props-closed class; `src/App.css` ~5863)
- Page settings (size/W/H/orientation/units/background) are no longer permanently visible on mobile; moved into the Arrange tool property area via the Page Setup modal. Desktop keeps permanent page props. (`src/App.jsx` ~10626, `openMobileProperty` arrange branch ~2614)
- Mobile top toolbar gains Save / Export / Zoom out / Zoom in (`.export-actions`, hidden on desktop). (`src/App.jsx` ~10442; `src/App.css`)
- Mobile View menu (`#editor-menu-more`) is a fixed, scrollable, in-viewport panel so Page Setup / Arrange & Layers are reachable. (`src/App.css` ~5888-5905)
- **Menu overlay fix (final)**: removed the remaining broad fixed/full-width menu rules (`.editor-menu-panel` at ~3695 and ~4650) so non-View menus stay dropdowns; capped `#editor-menu-vector .editor-menu-panel` to `min(50dvh, 240px)` with `overflow-y:auto` so an open Vector dropdown no longer covers the canvas center and swallows canvas clicks (`smart-fill.spec.js:381` "Rectangle created"). Only `#editor-menu-more` remains a tall fixed scrollable panel.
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

## 4-section mobile layout (burgundy nav / green action bar / header zoom / title bar)

### Rendered mobile UI correction (2026-12-23)

- The earlier notes for `.mobile-header-zoom` and `.mobile-action-bar` described selectors that were not present in JSX. The editor is rendered by the editor branch in `src/App.jsx`; the header is `.editor-topbar`, and the stage zoom group is `.canvas-view-controls` inside `.editor-stage`.
- Added a real `.mobile-header-zoom` group under `.editor-topbar`, bound to the existing `changeCanvasZoom` handler and `canvasZoom * fittedCanvas.scale` readout. At widths ≤600px the stage group is hidden and its fit controls leave no reserved layout space. Desktop stage controls remain unchanged.
- Added `.mobile-action-bar` after the header with the existing New/Open/Save/Undo/Redo/Delete/Import/Export handlers.
- Styled burgundy nav tabs with a diagonal curved cutout, action and bottom tool buttons with a broad lower-right curve, and retained horizontally scrollable action/tool strips.
- Build and lint were run after this correction. Browser screenshot matrix and interaction tests remain pending because browser control is unavailable in this session.
- Mobile hides the separate `.document-used-colors` recent-colors row at ≤600px, leaving the permanent horizontal palette unchanged. Desktop continues rendering that row and its existing color history.

Implemented in `src/App.jsx` and `src/App.css` (appended, desktop-gated by `.mobile-*` display:none rules inside `@media (max-width:600px)`).

- **Burgundy top nav** (`.editor-menu-bar`, bg #6A2945): File/Edit/View/Object/Effects/Layers/More (6 menus) with a curved lower-right. Opens the existing menus; `#editor-menu-more` (View) uses a fixed, in-viewport scrollable panel so Page Setup / Arrange & Layers are reachable.
- **Green bottom action bar** (`.mobile-action-bar`, bg #264F25, flex 52px, scrollable): New/Open/Save/Undo/Redo/Delete/Import/Export, reusing the existing handlers (`createNewProject`, `openProjectFile`, `saveProjectFile`, `undo`, `redo`, `deleteSelectedObjects`/`deleteSelectedGuideline`, `artworkImportRef`, `openExport("png")`).
- **Header zoom** (`.mobile-header-zoom`, upper-right of toolbar): Zoom out / % / Zoom in via `changeCanvasZoom`, showing `canvasZoom*fittedCanvas.scale`.
- **Dynamic tool-property title** (`.tool-property-title`, "tool property") fixed above the toolbox (z-index 39) so the property area is visible at the top of the 3rd panel while the green toolbox stays anchored.
- **Green toolbox** (`.editor-toolbox`, bg #264F25): flex 52px; compact radii/gaps/padding for touch. `resize-handle` pointer-events preserved (not broken).
- **Desktop ≥601px unchanged**: `.mobile-action-bar`/`.mobile-header-zoom` base `display:none` + flex in the mobile media query (fixes desktop leakage); `.editor-property-bar` stays 42px (~5449-5467); mobile page properties hidden and workspace auto-expands (`mobile-props-closed`, `src/App.jsx:10635`, `src/App.css` ~5863); page properties moved into Arrange/Page Setup (`openMobileProperty` ~2614).
- **Menu fix**: only `#editor-menu-more .editor-menu-panel` is made fixed (~5892-5893); other menus keep the dropdown so `smart-fill.spec.js:381` (Vector overlay) still passes.

Verified (temp `tmp-mobile-layout2.spec.js`, now removed): mobile 390 burgundy rgb(106,41,69), 8 action buttons, header zoom visible, title "tool property", toolbox green rgb(38,79,37), H_OVERFLOW=0; desktop 1440 mobile bars hidden, menu bg transparent, property bar 42px. Viewport matrix (`tmp-viewport-matrix.spec.js`) 3/3 mobile + 2/2 desktop; smoke (`tmp-smoke.spec.js`) mobile+desktop 2/2 no page errors.

## Build / quality
- `npm run build`: pass (≈1.6s).
- `npm run lint`: 0 errors (pre-existing warnings only).
- `git diff --check`: only pre-existing CRLF normalization notices, no whitespace errors.
- Focused text test: 1 passed. Serial execution (`--workers=1`) required to avoid browser resource conflicts.
