# Qadri Poster Maker — CorelDRAW-Style Editing Upgrade Report

Date: 2026-12-15
Branch: `main` (HEAD `2f4cb6f` — no new commits; all work is uncommitted in the working tree)
Production: https://qadri-poster-maker.vercel.app (unchanged — nothing deployed)

## 1. Root causes of hanging and sluggishness

1. **Full-tree React re-render per pointer move (dev mode).** CDP CPU profile during a
   20-rectangle drag: ~87% of sampled time in `jsxDEV` element creation. The editor is a
   monolith component; every `setObjects` during a drag re-creates the entire JSX tree
   (all panels, layers, canvas). Against the production build the same drag measures
   ~145 fps (headless rAF), versus ~8–16 fps under the Vite dev server with its
   instrumented JSX runtime. This is a dev-mode measurement artifact amplified by the
   monolith size, not an object-rendering defect.
2. **Project snapshot JSON per render.** `projectSnapshot` was a `useMemo` depending on
   `objects`, so every drag move re-stringified the whole project (including any embedded
   image data). Moved to a debounced effect (350 ms) — no stringify on the move path;
   recovery autosave already debounces a further 850 ms on top.
3. **Uncoalesced pointer-move handling.** Every mousemove (60–125 Hz) ran a full
   handler + render even when a previous render was still pending. Drag/node-edit moves
   are now rAF-coalesced (latest point wins; flushed synchronously on pointer-up).
4. **Zoom drift (correctness, perceived as jank).** The wheel handler captured
   `canvasZoom` in its effect closure and re-subscribed per zoom change; rapid wheel
   events reused a stale zoom for the anchor math, accumulating drift. Zoom is now
   tracked in a ref updated synchronously (`applyCanvasZoom`) by every zoom setter.

No timeouts were increased, no visual quality was reduced, and no workers were added
for interaction paths (the existing trace worker is unchanged).

## 2. Performance measurements (before → after)

| Scenario | Before | After |
|---|---|---|
| Drag, 20 rectangles, Vite dev server (`npm run dev`) | ~5.1 fps (parallel run) / 15.9 fps (isolated) | ~7.7 fps (parallel) — dev-mode bound; rAF coalescing keeps input latency at one frame instead of queueing renders |
| Drag, 20 rectangles, production preview (`npm run preview`) | not measured separately | ~145 fps |
| Rapid wheel zoom anchor drift (6 × −120, no waits) | accumulated drift from stale zoom (tens of px at high zoom) | 2.14 px X / 1.82 px Y at ~3.7× zoom (browser wheel-coordinate quantization) |
| Project snapshot during drag | JSON.stringify every move | debounced 350 ms after last change |

## 3. Features implemented

- **Phase 1 — Ctrl+Q Convert to Curves.** Shapes already converted; text now converts:
  the shaped text is rendered at adaptive resolution (≤2400 px, ≤3 Mpx) honoring font,
  weight, style, letter-spacing, alignment, direction, and text stroke, then traced with
  the existing potrace engine into native custom-vector paths (`fillRule: evenodd`).
  Because the browser performs the shaping, Urdu Nastaliq/Arabic joining, RTL order,
  ligatures, and counters are preserved exactly as displayed. Fill color/opacity,
  rotation, flip, pivot are carried over; the result is selected and node-editable, and
  the operation is one undo step. Also exposed in text/shape right-click menus.
- **Phase 2 — Advanced Shape Tool.** New pure utilities in `vectorGeometry.js`:
  `cubicPointAt`, `pathSegmentControlPoints`, `insertNodeAtT` (exact De Casteljau
  subdivision, unit-tested to <1e-9 against the original cubic), and
  `findNearestPathSegment` (coarse sample + ternary refinement). Double-clicking any
  outline point with the Shape/Node tool inserts a node at that exact location
  (rotation/pivot/flip aware). Pre-existing node move/delete/group-select, handle
  editing, smooth/symmetrical/cusp types, line↔curve toggle, and midpoint Add Node are
  unchanged and now complemented by exact-point insertion.
- **Phase 3 — Ctrl+K Break Apart.** Dispatcher preserves all existing behaviors in
  order: live Contour break, live Blend break, compound-vector break. Text handling:
  level 1 splits lines into independent text objects at original positions (÷ fitted
  canvas line-height); level 2 on a single Latin line splits grapheme clusters into
  independent text objects positioned by measured advances; level 2 on Arabic/Urdu
  (RTL-script) lines converts to curves and breaks into connected glyph components —
  never isolated unjoined letterforms. Menu entries added for text and compound shapes.
- **Phase 4 — Context menus.** `handleObjectContextMenu` now preserves an existing
  multi-selection when the clicked object is part of it, selects an unclicked object
  first (group children map to their group outside group-edit), and clamps the menu to
  the viewport. Outside pointer-down and Escape close it. Items are type- and
  count-aware (text/shape/image/group/multi, incl. 6 align ops and conditional Paste).
  Group containers are `pointer-events: none` by design, so group menus open from its
  children (mapped to the group) — verified in tests.
- **Phase 5 — Clipboard.** Existing Ctrl+C/X/V retained; added Ctrl+D Duplicate and
  plain Ctrl+U Ungroup. Menu actions call the same functions. PowerClip remapping on
  paste/duplicate is the pre-existing tested behavior.
- **Phase 6 — Cursor-anchored zoom.** `applyCanvasZoom` + ref-based wheel handler
  (see §1.4). `zoomOffsetAtPoint` math was already correct (and unit-tested); pinch
  already used a ref.
- **Phase 7 — Performance.** rAF-coalesced drag moves, debounced project snapshot,
  profile-driven confirmation that remaining dev-mode cost is JSX creation for the
  whole tree (production is smooth). Large-image lazy loading, Blob/IndexedDB storage,
  thumbnails, and LRU caching are untouched.

## 4. Files modified and added

Modified:
- `src/App.jsx` — zoom ref/`applyCanvasZoom`, wheel handler, text-to-curves
  (`buildTextCurvesObject`, `convertTextObjectToCurves`), text break-apart, Ctrl+K
  dispatcher, `toggleSelectedLocked`, context-menu handler + render, double-click node
  insertion (`insertNodeAtPoint`), Ctrl+Q/U/D shortcuts, rAF-coalesced
  `updateCanvasInteraction` (`handleCanvasMove` + `flushPendingDragMove`), debounced
  `projectSnapshot`.
- `src/utils/vectorGeometry.js` — `cubicPointAt`, `pathSegmentControlPoints`,
  `insertNodeAtT`, `findNearestPathSegment`.
- `src/utils/vectorGeometry.test.js` — 3 new tests (subdivision exactness, straight
  segment, nearest-on-rectangle-edge).
- `package.json` — `test:textbreak` script.
- `MANUAL_TEST_CHECKLIST.md` — upgrade section.
- `tests/browser/corel-editing.spec.js` (new).

Added:
- `src/utils/textBreakApart.js` — RTL detection, grapheme splitting, line splitting,
  char offset layout, canvas font string.
- `src/utils/textBreakApart.test.js` — 5 unit tests.
- `tests/browser/corel-editing.spec.js` — 11 browser tests.
- `QADRI_COREL_EDITING_UPGRADE_REPORT.md` (this file).

(`src/App.css` was not needed for this upgrade; its earlier uncommitted changes remain.)

## 5. Backup locations

- `.backups/corel-upgrade-20261215-190309/` — `App.jsx` + `App.css` as of task start.

## 6. Shortcut conflicts and resolutions

| Shortcut | Before | After |
|---|---|---|
| Ctrl+Q | unassigned | Convert to Curves (text/shapes). No conflict. |
| Ctrl+K | Contour break only | Dispatcher: text → text break-apart; contour/blend/vector behavior unchanged. |
| Ctrl+G / Ctrl+Shift+G | Group / Ungroup | unchanged |
| Ctrl+U | unassigned | Ungroup (plain). No conflict. |
| Ctrl+D | unassigned (plain) | Duplicate. Shift+Ctrl+D still toggles the Docker (checked first, returns). |
| Ctrl+C/X/V, Ctrl+Z/Y, Delete | existing | unchanged |

## 7. Test results (exact)

Unit:
- `test:vector` 34/34 passed (31 existing + 3 new).
- `test:textbreak` 5/5 passed (new).
- `test:snapping` 13/13, `test:background` passed, bitmapTrace + colorPalette +
  objectGeometry passed. All exit 0.

Browser (desktop-edge unless noted):
- New `corel-editing.spec.js`: 11/11 passed (0 skipped).
- contour-live + blend-live + vector-tools + zoom-ruler-regression +
  snapping-alignment + phase6-text-rulers-guidelines: 72 passed, 2 skipped, 0 failed.
- powerclip + multipage-color-families + editor + copy-paste-regression +
  corel-toolbar-marquee + image-persistence-phasec + qpm-export-verification:
  48 passed, 2 skipped, 0 failed.
- bitmap-tracing + color-palette-5x6 + ui-refinement: 23 passed, 2 skipped, 0 failed.
- Mobile (mobile-edge-emulated) bitmap-tracing + multipage-color-families:
  3 passed, 14 skipped (desktop-only tests), 0 failed.
- `npm run build` exit 0; `npm run lint` exit 0 (pre-existing warnings only);
  `git diff --check` exit 0.

## 8. Remaining limitations

- **Text-to-curves method:** outlines are traced from browser-rendered glyphs rather
  than extracted from font files. Displayed shaping is preserved exactly, but:
  gradient/image text fills collapse to the base fill color; text shadow/glow/inner
  shadow are not baked into the curves; extremely small text traces at limited
  resolution.
- **Grouped text:** Convert to Curves / Break Apart on text inside a group prompts to
  ungroup first (positions are canvas-space in the new converters).
- **RTL Break Apart level 2** yields connected glyph-component vectors (a letter's
  dots can be separate components), i.e. curve objects, not editable text characters —
  intentional, to avoid breaking Nastaliq joining.
- **Node toolbar** (Add/Delete/Type) operates on `paths[0]` conventions for
  multi-path objects (pre-existing); double-click insertion works on any path.
- **Dev-mode drag performance** remains bounded by full-tree re-renders under the Vite
  dev server; production builds drag at display rate. A component-split refactor would
  be required to change dev-mode characteristics.
- PDF export still uses the existing rasterized pipeline; converted curves are vector
  in the editor, QPM, and SVG export ("Export selected vector as editable SVG").

## 9. Git status and uncommitted changes

No commit, push, or deployment was performed. `HEAD` remains
`2f4cb6fcf7dffcfa034f5e0a910e37bd5ac99db3` (`feat: refine desktop editor UI and finalize PowerClip`).
The working tree contains this upgrade's changes on top of the earlier uncommitted
snapping/tracing/sliders/typography work, plus untracked files (`.backups/`,
`src/utils/snapping.js`, `src/utils/bitmapTrace.js`, `src/components/ImageTraceDialog.jsx`,
`src/workers/`, new test specs, reports, evidence). A temporary debug spec and the
production preview server used for measurement were removed/stopped; no stray
processes or debug files remain in the tree (`.tmp-preview-pid.txt` deleted).
