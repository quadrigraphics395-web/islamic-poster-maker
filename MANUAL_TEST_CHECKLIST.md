# Qadri Poster Maker — Manual Test Checklist (Effects Phase 4C)

## Setup
1. Run `npm run dev` and open `http://127.0.0.1:4173`
2. Create a new project

## Test Objects
Create these objects on the canvas:
- Rectangle (shape tool)
- Ellipse (shape tool)
- Polygon (shape tool, 6 sides)
- Custom vector (import an SVG or draw with pen tool)
- Text (text tool, type "Test")
- Image (import any image)

## Effects Stroke Tests (A-F)

### Test A: Native Outline ON + Effect Stroke ON
1. Select Rectangle
2. Open Docker (right panel) -> Properties tab -> expand Shape
3. Enable "Stroke enabled" (Native Outline) -> set color red, width 3
4. Enable "Effects stroke enabled" -> set color blue, width 5, opacity 100%
5. Expected: Both red and blue strokes visible on rectangle
6. Failure: Only one stroke visible, or colors wrong

### Test B: Native Outline OFF + Effect Stroke ON
1. Select Ellipse
2. Open Docker -> Properties tab -> expand Shape
3. Disable "Stroke enabled" (Native Outline)
4. Enable "Effects stroke enabled" -> set color green, width 4
4. Expected: Only green effect stroke visible, no native outline
5. Failure: No stroke visible, or native outline still shows

### Test C: Native Outline ON + Effect Stroke OFF
1. Select Polygon
2. Enable "Stroke enabled" -> set color orange, width 2
3. Disable "Effects stroke enabled"
4. Expected: Only orange native outline visible
5. Failure: Effect stroke still visible, or no outline

### Test D: Change Native -> Effect unchanged
1. Select any shape with both strokes enabled
2. Change Native Outline color to purple, width to 6
3. Expected: Effect Stroke color and width remain unchanged
4. Failure: Effect Stroke properties change

### Test E: Change Effect -> Native unchanged
1. Select any shape with both strokes enabled
2. Change Effect Stroke color to yellow, width to 8
3. Expected: Native Outline color and width remain unchanged
4. Failure: Native Outline properties change

### Test F: Both OFF
1. Select any shape
2. Disable both Native Outline and Effect Stroke
3. Expected: Shape fill and geometry remain intact, no strokes
4. Failure: Shape disappears or has unexpected stroke

## Export Tests

### PNG Export
1. Create document with all test objects.
2. Click "Export poster" in the command bar.
3. Select PNG, JPG, or PDF in the Export poster dialog and click the matching Download button.
4. Expected: PNG file downloads, non-empty, opens correctly
5. Check: Rectangle has both red/blue strokes, ellipse has green stroke, text has shadow/glow/stroke

### JPG Export
1. Same as PNG but select JPG
2. Expected: JPG file downloads, non-empty
3. Check: Effects visible (may have JPEG compression artifacts)

### PDF Export
1. Same as PNG but select PDF
2. Expected: PDF file downloads, non-empty, opens in PDF viewer
3. Check: Effects visible in rendered page

### SVG Export (Custom Vectors Only)
1. Select a custom vector shape.
2. Open the Vector menu and use "Export selected vector as editable SVG".
3. Expected: SVG file downloads with separate path elements for native and effect strokes
4. Limitation: Only custom vectors exported, not full poster

## Persistence Tests

### Undo/Redo
1. Enable Effect Stroke, change color to red
2. Press Ctrl+Z (undo)
3. Expected: Effect Stroke disabled (or previous state restored)
4. Press Ctrl+Y (redo)
5. Expected: Effect Stroke re-enabled with red color

### QPM Save/Open
1. Create shape with Native Outline (blue, width 3) + Effect Stroke (green, width 5)
2. Save project (Ctrl+S or Save Project)
3. Close and reopen the project
4. Expected: Both strokes preserved with correct colors/widths

### Copy/Paste
1. Select shape with Effect Stroke enabled
2. Ctrl+C, Ctrl+V
3. Expected: Pasted shape has same Effect Stroke settings

### Duplicate
1. Select shape with Effect Stroke enabled
2. Click Duplicate button
3. Expected: Duplicate has same Effect Stroke settings

### Older QPM Compatibility
1. Open a QPM file created before Effect Stroke feature
2. Expected: File opens without errors, Effect Stroke defaults to disabled

## Docker Tests

### Docker Hide/Show
1. Press Ctrl+Shift+D
2. Expected: Docker panel hides, canvas expands
3. Press Ctrl+Shift+D again
4. Expected: Docker panel reappears
5. Click x button on Docker header
6. Expected: Docker hides
7. Click show button
8. Expected: Docker reappears

### Docker Tabs
1. Click each tab (Properties, Text, Contour, Envelope, Blend, Effects, Fill, Outline, Image, Layers)
2. Expected: Each tab shows relevant controls
3. Effects contains Outer Shadow, Inner Shadow, and Glow controls. Shape Native Outline and Effect Stroke controls are in Properties -> Shape.

## What to Report
For each test, report:
- PASS or FAIL
- Screenshot if possible
- Any unexpected behavior
- Browser and OS version

## Confirmed Browser Results (2026-12-08)

- PASS: Rectangle Native Outline and Effect Stroke were enabled together, edited independently, disabled independently, and both disabled without losing the fill or geometry.
- PASS: Ellipse displayed separate Native Outline and Effect Stroke SVG elements.
- PASS: Polygon displayed separate Native Outline and Effect Stroke SVG elements. Imported custom vector paths kept a separate Effect Stroke path.
- PASS: Text outline, Outer Shadow, and Glow were controlled through the Text, Outline, and Effects Docker sections. Image Effects used the Effects Docker tab with an image selected.
- PASS: PNG, JPG, and PDF downloads used the Export poster dialog and were checked for valid signatures and dimensions. PNG pixels contained both configured stroke colors.
- PASS: Custom vector SVG download was parsed and checked for a separate `fill="none"` Effect Stroke element and the original Native Outline path.
- PASS: Effects toggle, color, width, and opacity were undone and redone through the UI. QPM save/open, copy/paste, and duplicate preserved Native Outline and Effect Stroke independently.
- PASS: All ten Docker tabs rendered; hide/restore, close/show, canvas resizing, and Ctrl+Shift+D were exercised.
- CODE VERIFIED: Older-project fallbacks default Effect Stroke off and supply safe colors, widths, and opacity when fields are absent.
- NOT TESTED: Older QPM compatibility; no older QPM fixture exists in the repository.

## Feature Locations and Limits

- Shape Native Outline and Effect Stroke: Properties Docker -> Shape.
- Text outline: Outline Docker tab -> Outline section.
- Text Shadow and Glow: Effects Docker tab -> Outer Shadow and Glow sections.
- Image outline and shadows: select the image, then use its Image Effects section under the Effects Docker tab.
- Poster export: PNG, JPG, and PDF are in the Export poster dialog.
- SVG export: Vector menu -> Export selected vector as editable SVG. This exports selected custom vectors; it does not export the complete poster document.
- QPM project save/open keeps poster object fields editable.
- Verified shortcut: Ctrl+Shift+D toggles the Docker. Ctrl+Z / Ctrl+Shift+Z are documented Undo/Redo shortcuts; the Effects UI Undo/Redo controls were exercised directly.
- Docker tabs: Properties, Text, Contour, Envelope, Blend, Effects, Fill, Outline, Image, Layers.
CHECKLIST
Write-Host "Checklist created"

## Rotation Mode Verification

### Implemented
- Select an object and click it again to enter Rotation Mode.
- Four curved corner arrows rotate the selected object around the Center of Rotation.
- Drag the crosshair to move the pivot inside or outside the object. The pivot remains the rotation center.
- Existing documents without pivot values use the center by default.
- No rotation shortcut was added; second-click activation is retained.

### Manually verified by the user
- Object rotation works.
- The custom pivot can be moved.
- The object rotates around the moved pivot.

### Browser test status
- `tests/browser/rotation.spec.js`: latest desktop run had 6 passes and 1 failure in the known multi-selection test. The runner was interrupted during shutdown after all results printed.
- The previous full run had 7 mobile-emulation failures/timeouts. Mobile rotation tests are not reported as passing.

### Not separately verified
- Zoom/pan and negative workspace coordinates.
- Pivot and rotation Undo/Redo, QPM Save/Open, and Copy/Paste.
- Custom-pivot export behavior across PNG, JPG, PDF, and SVG.

## Professional Color System — Phase 1 Data Architecture

### Implemented
- Project snapshots add versioned `colorData` metadata (`schemaVersion: 1`, `representation: "hex-rgb"`). Existing object `color`, `strokeColor`, image outline, and opacity properties remain authoritative and independent.
- Missing legacy metadata receives the descriptor on capture. Unknown metadata is preserved and not interpreted.
- Drawing Fill/Outline defaults remain transient because their document-versus-application ownership is unresolved.

### Automated tested
- `src/utils/colorDataModel.test.js`: schema creation/inspection, HEX normalization compatibility, unknown metadata preservation, and legacy/versioned QPM round-trips with separate fill, outline, and opacity values.

### Browser/manual status
- Browser tested: Existing `phase3-task4-ui.spec.js` desktop palette test passed for shape Fill/Outline, text Fill/Outline, image Outline, and undo/redo. The five-test file run reported a failure in the unrelated zoom test; the runner was interrupted before a final report, so its cause and remaining completion status are unknown.
- Phase 1 browser verification: incomplete. An additional workflow attempt reached the Fill/Outline/custom HEX steps, then its opacity assertion did not observe a changed SVG opacity value. No conclusion about the app's opacity behavior or `.qpm` round-trip was drawn from that incomplete run. Legacy/new metadata round-trip currently has automated coverage only.
- Manually verified: No.
- Not yet implemented: palette redesign, recents/custom palettes, shade flyout, document color modes, ICC management, and CMYK PDF output.
- Not yet verified: visible artwork equivalence in browser and across exports. No UI or export behavior was intentionally changed.

### Palette layout verification update (2026-12-10)
- PASS in desktop Edge browser: current app served from `http://127.0.0.1:4173/`, with `/src/App.jsx` and `/src/App.css` loaded and no service-worker controller.
- PASS: desktop color rail measures 54px; palette swatches and shade buttons measure 38×38px.
- PASS: shade flyout opens to the left of the rail and displays 30 unique shades in a 5-column × 6-row grid, ordered light to dark for red, blue, green, and yellow.
- PASS: exact 32 base palette HEX values were asserted; quick click applies the base fill, long press opens shades without applying the base fill, right click sets outline, shade selection applies, Escape closes, and an outside click closes.
- PASS: Page Size controls display the multiplication sign (`×`).
- Screenshots: `palette-family-5x6.png`, `palette-rail.png`, `palette-rail-38px.png`, and `page-size-controls.png` are in `%TEMP%\qadri-playwright-phase2-task3`.
- Note: earlier Phase 1 entries above describe a different, incomplete color-data workflow. They are not evidence of this palette layout verification.

## Professional Color System — Phase 3 CMYK Soft Proof (2026-12-11)

### Implemented
- `lcms-wasm@1.0.4` proof worker (`src/utils/cmykProof.worker.js`): WASM init, CMYK profile load/validation, proofing transform with bounded LRU cache (max 4 transforms), stale-response protection via request IDs, worker termination on mode/profile change.
- Proof client (`src/utils/cmykProofClient.js`) and IndexedDB ICC store (`src/utils/iccProfileStore.js`): SHA-256 profile IDs, 128 B–32 MB size check, ICC `acsp` signature and `CMYK` color-space validation at import.
- Document color settings (`src/utils/colorDataModel.js`): RGB default; CMYK mode stores profile reference, rendering/proofing intent, and black-point compensation. Invalid modes/intents normalize to RGB/relative defaults; unknown fields are preserved.
- Page Setup → "Color & Soft Proof": RGB/CMYK mode switch (with confirmation), CMYK profile picker, ICC import, rendering intent, proofing intent, black point compensation, and a live status line (including proof time/cache size).
- Editor preview only: canvas objects are proofed at the render boundary (`renderCanvasObject`) without mutating source objects; page background/gradient and palette swatches (base, shade flyout, current color) display proofed values; color inputs and HEX fields keep showing source values.
- Persistence: `colorSettings` is saved in QPM snapshots and restored on open; New/Reset returns to RGB. ICC profile bytes stay in the browser IndexedDB only (not embedded in `.qpm`); opening a CMYK document elsewhere prompts to import the profile again.
- Original HEX artwork values and the PDF export pipeline are unchanged. This is an editor soft proof only — no CMYK PDF/PDF-X output is produced.

### Bugs found and fixed while completing Phase 3
- `ensureDocumentColorSettings` returned invalid modes such as `"bad"` (normalize-then-spread bug); now validated.
- Worker proof call passed `payload.rgb.length / 3` where `rgb` is a transferred `ArrayBuffer` (`.length` is `undefined` → size `NaN` → "offset is out of bounds" in `cmsDoTransform`); now uses the key count.
- `src/App.jsx` had been re-saved in Windows-1252 (invalid UTF-8; Arabic/Urdu text replaced by `?`), breaking the build. Repaired from `HEAD` with only the Phase 3 changes re-applied; verified valid UTF-8, identical Arabic character count, and a clean diff. Keep the file saved as UTF-8.

### Automated tested
- `npm run test:colordata` (`src/utils/colorDataModel.test.js`): 9/9 pass, including document-mode normalization and proof sampling without source mutation.
- `tests/browser/cmyk-softproof-phase3.spec.js`: 3 tests × desktop/mobile = 6/6 pass. The real-profile test requires `QPM_TEST_CMYK_PROFILE` pointing at a local CMYK `.icc`/`.icm` (verified with Windows `RSWOP.icm`) and skips when the variable is unset.
- Regression: `tests/browser/color-palette-5x6.spec.js` desktop 8/8 pass; `npm run test:projects` 4/4 pass. (That palette spec's mobile-project failures are pre-existing desktop-only assertions; unchanged by Phase 3.)
- `npm run build` passes (proof worker chunk + `lcms.wasm` emitted); `npm run lint` reports warnings only (pre-existing pattern, no errors).

### Browser verified
- Page Setup shows `RGB preview`; switching to CMYK without a profile shows "Choose a CMYK ICC profile to start proofing." and palette swatches keep source HEX.
- Importing a non-ICC/invalid file shows "ICC profile import failed" and stores nothing.
- Importing `RSWOP.icm` reaches "ICC soft proof ready · Agfa : Swop Standard" (~1 s including worker init); the Red palette swatch displays a proofed value different from source `#e53935`; changing rendering intent re-proofs; switching back to RGB restores the exact source swatch color.

### Not tested / not implemented
- Not browser-verified: `.qpm` save → reopen round-trip with CMYK settings (unit-tested at model level; capture/restore wired in app), visual equivalence of proofed canvas objects/text (render boundary is unit-tested; palette swatch is browser-verified), and PNG/PDF export while CMYK preview is active (export code intentionally unchanged — visually check before relying on it).
- Not implemented: CMYK PDF output or PDF/X-4. Profiles are per-browser (IndexedDB), not portable inside project files.
- By design, native color-picker inputs, HEX fields, and gradient preset previews show source colors (not proofed) in CMYK mode.
- Manually verified by the user: No.

## Professional Color System — Phase 4 Native CMYK (design, 2026-12-11)

### Data model (backward compatible, additive)
- Existing per-object HEX fields (`color`, `strokeColor`, `effectStrokeColor`, `gradientColor1/2/3`, shadow/glow/image paint fields) remain unchanged and authoritative for RGB colors. Legacy QPM files without the new field open exactly as before.
- New optional per-object parallel metadata, keyed by the existing paint field name:
  `object.colorSpaces = { color: { mode: "cmyk", cmyk: { c, m, y, k }, profileId: "sha256:…" | null } }`
  with C/M/Y/K stored as numbers in the 0–100 range (validated/clamped centrally in `colorDataModel.js`).
- Absent entry, `mode: "rgb"`, or an invalid entry ⇒ legacy RGB behavior (HEX authoritative, Phase 3 soft proof applies). Invalid entries are ignored at render/collect time and preserved in the file, never silently deleted.
- Entry with `mode: "cmyk"` ⇒ the CMYK tuple is the native source of truth. The sibling HEX field is kept as a derived screen/export RGB equivalent (naive conversion at edit time; accurate ICC conversion overrides it in CMYK preview).
- History, copy/paste, duplicate, and QPM save/open are JSON-based and carry the field automatically; no QPM format version change. ICC bytes stay in IndexedDB; only the profile ID reference is stored on the color.
- Conversions stay centralized: naive CMYK↔HEX helpers in `colorDataModel.js` for assignment/sync; accurate display conversion in the LittleCMS worker (`cmyk-to-rgb` by associated profile, bounded caches). RGB proofing never re-converts native CMYK colors (no double conversion, no mutation of native values).
- Direct HEX/palette edits to a field clear that field's native entry (RGB becomes authoritative again); switching document preview modes never alters stored native values.
- No new keyboard shortcut is added for numeric CMYK fields (existing Ctrl+Z/Ctrl+Shift+Z/Ctrl+C/V/D flows cover undo/copy; numeric inputs are guarded by the existing editable-target check).

### Supported object paints (target)
- Shape fill (`color`) and stroke (`strokeColor`); text solid fill (`color`), text gradient stops (`gradientColor1/2/3`), and text outline (`strokeColor`) — all through the existing render boundary. Shadow/glow/effect/image paints remain RGB-only in Phase 4.

### Implemented (2026-12-11)
- `colorDataModel.js`: native entry validation/clamping (`normalizeNativeColorSpace`, `normalizeCmykValues`), per-field get/set/clear helpers, `collectNativeCmykColors`, RGB collection/proofing now skips native fields, `applyProofColors` accepts a CMYK display map, and centralized naive CMYK↔HEX helpers for assignment sync.
- Worker: new `cmyk-to-rgb` request converting native CMYK values with each color's associated ICC profile (bounded native-profile cache of 3, shared bounded transform cache). Proofing profile/intent changes re-derive display values without mutating native tuples.
- App UI (CMYK documents only, inside existing sections): Shape color/stroke, Text solid color, text Gradient colors 1–3, and text Outline color each show current space (`RGB HEX …` with an "Assign CMYK values" button, or `Native CMYK · <profile>` with C/M/Y/K numeric inputs, HEX preview, and "Use RGB HEX"). Palette layout and flyout behavior unchanged.
- Direct HEX edits and palette applies clear the field's native entry centrally (`updateObjectById` + palette tree update), so RGB edits never fight stale CMYK data. History, copy/paste, duplicate, and QPM round-trip carry `colorSpaces` via the existing JSON paths; no QPM version change.
- Shortcut check: no new shortcut added (none is appropriate for numeric fields; existing undo/copy shortcuts are unaffected and cover native colors).

### Automated tested
- `npm run test:colordata`: 14/14 pass — legacy RGB compatibility, native validation/clamping, naive conversion round-trips, native collection/dedup, proof display without source mutation, per-field set/clear, gradient fields, and QPM serialize/parse preservation (including JSON clone used by history/clipboard).
- Regressions: Phase 3 soft-proof spec 6/6 (desktop + mobile), palette 5×6 spec desktop 8/8, `npm run build` passes, `npm run lint` warnings only, `git diff --check` clean, `src/App.jsx` verified valid UTF-8 with all 263 Arabic/Urdu characters intact.

### Browser tested
- `tests/browser/cmyk-native-phase4.spec.js` (desktop; mobile project skips by design), with local Windows `RSWOP.icm` via `QPM_TEST_CMYK_PROFILE` (never bundled): 3/3 pass.
  - RGB documents show no native CMYK fields.
  - Shape fill: assign CMYK → edit C0/M100/Y0/K0 → HEX preview `#ff00ff` while the canvas rect fill becomes the ICC-displayed value (≠ naive HEX); Ctrl+Z returns to RGB (Assign button), Ctrl+Shift+Z restores C0/M100/Y0/K0; page reload (recovery + IndexedDB profile) preserves the native values.
  - Text solid fill (K100 → `#000000` preview) and text outline (C100 → `#00ffff` preview) assignment/editing work in the Fill/Outline docker sections.

### Manual steps (for human verification)
1. Page Setup → Color mode: CMYK soft proof → confirm prompt → Import CMYK ICC profile → status shows "ICC soft proof ready".
2. Add a rectangle, enable Fill, open Shape section → "Assign CMYK values" → set C/M/Y/K (e.g. 0/100/0/0) → HEX preview `#ff00ff`; canvas shows the profile-displayed magenta.
3. Add text → Fill tab → Text color → Assign CMYK → set K=100. Outline tab → Enable outline → Assign CMYK for Outline color → edit values.
4. Change the proofing profile/intent in Page Setup → previews update; re-open sections and confirm C/M/Y/K values are unchanged.
5. Switch Color mode back to RGB (confirm) → native fields disappear, colors show stored HEX; switch back to CMYK soft proof → values and ICC display return.
6. Ctrl+Z / Ctrl+Shift+Z across an assignment; copy/paste and Duplicate the shape; confirm native values follow.
7. Save `.qpm`, reopen it (same browser) → document mode, profile association, and all C/M/Y/K values intact. Open an old RGB-only `.qpm` → opens unchanged in RGB.

### Not tested / limitations
- Not browser-verified: `.qpm` file save→open round-trip in the UI (unit-tested via serialize/parse and recovery reload), copy/paste/duplicate in browser (JSON-clone path unit-tested), gradient-stop native editing in the browser UI (fields wired; unit-tested at model level), multi-selection bulk native assignment (not implemented — native editing applies to the primary selection, like existing color inputs; palette applies to all selected and clears native entries).
- Native display conversion runs in CMYK document mode; in RGB mode native objects display their stored HEX equivalent (values preserved, no double conversion on return).
- Missing/unavailable profile for a native color: display falls back to the stored HEX equivalent and the section shows "profile missing"; the CMYK tuple is kept.
- Exports still use stored HEX (screen RGB). No CMYK PDF/PDF-X output (separate Phase 5), no Ghostscript, no bundled ICC profiles.
- Manually verified by the user: No.

## Large Image Performance — Phase A Blob Asset Store (2026-12-12)

### Implemented
- New `src/utils/imageAssetStore.js`: session Blob store with stable asset IDs (`asset:<id>` refs), one `URL.createObjectURL` per asset, and a resolver that returns the blob URL for refs and passes data URLs / public paths through unchanged (missing refs resolve to a 1×1 transparent placeholder instead of breaking layout). Includes data-URL ↔ Blob conversion, project walking helpers (objects, group children, pages, background, text image fills), store stats, and a keep-set prune that revokes URLs only at project-open boundaries.
- Editor state, history snapshots, redo stack, and the internal clipboard now carry `asset:` refs instead of duplicated Base64. Migrated import paths: normal image insert/replace, background upload, text image fill upload, crop (non-destructive, unchanged), Background Remover output (now passes the edited PNG `Blob` directly instead of a data URL), SVG-import embedded raster images, drag-drop (uses insert), and QPM/template/project opens (data URLs are materialized into assets on open, deduplicated by content within a project). Original files are stored untouched — no re-encode, no dimension or quality change.
- History is capped at 50 entries (`pushHistoryEntry` in `src/utils/objectHistory.js`); the vector-operation selection-snapshot map is pruned at 100 keys. Undo/redo snapshots remain JSON strings, now tiny because they hold refs.
- Serialization: the render-path `JSON.stringify(captureProject())` fingerprint now only ever contains refs + small fields. Base64 embedding happens only at save boundaries (QPM save, named library save/update, templates, JSON backup) via `projectForStorage()`, which also dedupes the current page inside `pages` (top-level `objects` carries it; open falls back to top-level when the current page entry is empty, so both new deduped files and legacy duplicated files open correctly). Automatic recovery writes are skipped (with a status message) when referenced images exceed ~3.5 MB instead of stringifying megabytes on every edit; small-image recovery is unchanged. No QPM format/version change; saved files still embed data URLs and open in this build exactly as before.
- Phase 3/4 color work, palette, toolbar, and mobile UI untouched. Backup before edits: `C:\Users\quadr\AppData\Local\Temp\kilo-backup-phaseA-20261212-093444`.

### Automated tested
- `npm run test:imageassets` (`src/utils/imageAssetStore.test.js`, new): 9/9 pass — registration/resolution, placeholder for missing refs, data-URL round-trips, embed-on-save across background/objects/groups/text fills/pages, missing-asset error, open-time materialization with dedupe, keep-set pruning.
- Existing suites still pass: `test:colordata` 14/14, `test:projects` 4/4, `test:templates` 5/5, `test:objects` 5/5, `test:images` 3/3. `npm run build` passes; `npm run lint` warnings only (pre-existing exhaustive-deps pattern); all edited files verified valid UTF-8.

### Browser tested (desktop Edge; benchmark spec run once, then removed — numbers recorded here)
- `tests/browser/image-assets-phasea.spec.js` (kept): 6/6 pass — insert renders from `blob:` URL; copy/delete/paste restores the asset; background upload renders from `blob:`; crop dialog opens the asset and applies; Background Remover "Apply Changes" stores the edited PNG as a blob asset; named-library save → delete → reopen restores the image; QPM save embeds `data:image/` URLs with the current page deduped in `pages`, and reopening restores `blob:` rendering for the image, the background, a legacy duplicated-pages file, and a text image fill.
- Benchmarks (fresh editor, time from file-input set to img `naturalWidth` reached; heap = `performance.memory.usedJSHeapSize`):
  - 0.5 MP BMP (800×600, 1.4 MB): 645 ms, heap 23.9 → 22.6 MB.
  - 5 MP BMP (2600×2000, 14.9 MB): 958 ms, heap 23.2 → 22.1 MB.
  - 24 MP BMP (6000×4000, 68.7 MB): 652 ms, heap 23.1 → 18.9 MB. One ~485 ms frame during full decode (see limitations).
  - 70 MP BMP (10000×7000, 200.3 MB): 649 ms, heap 23.2 → 18.9 MB, editor responsive afterwards — the insert that previously crashed with `RangeError: Invalid array length` now completes.
  - 48 MP PNG (8000×6000, 0.64 MB): 637 ms, heap 23.4 → 22.0 MB (25.6 MB settled after 2 s).
  - 24 MP BMP + 20 consecutive X-position edits: heap 25.3 → 32.2 MB (+6.9 MB, target was < 50 MB); undo/redo restored the edited X value; separate insert → undo removes the image → redo restores it at full `naturalWidth`.
  - No uncaught page errors in any run.
- Regressions: `editor.spec.js` + `color-palette-5x6.spec.js` desktop 19 passed / 1 skipped (mobile-only test); `cmyk-softproof-phase3.spec.js` + `cmyk-native-phase4.spec.js` + `qpm-export-verification.spec.js` desktop 12/12 (with local `RSWOP.icm` via `QPM_TEST_CMYK_PROFILE`, never bundled), including the previously pending Phase 4 text-outline workflow.

### Manual steps (for human verification)
1. Insert a 20 MB+ photo: editor stays responsive immediately; drag/rotate/resize it; Ctrl+Z / Ctrl+Shift+Z across the insert and edits.
2. Set a large image as page background and as a text fill; confirm quality is pixel-identical (no downscale was introduced).
3. Copy/paste and duplicate the large image; delete and undo.
4. Save to `.qpm`, reopen it, and also open a `.qpm` saved before Phase A — both should show identical artwork.
5. Open Background Remover on a large image and apply; confirm the edited image replaces it at full quality.
6. Confirm the status line explains that automatic recovery is skipped for very large images, and that Save still works.

### Not tested / limitations
- Assets live in session memory only; URLs are revoked only when a new project is opened (keep-set = new project + clipboard). Reloading the tab relies on the embedded storage forms (recovery/library/QPM), so posters whose images exceed the ~3.5 MB recovery limit have no automatic crash recovery until saved to a file/library — durable asset storage is Phase C. There is no OS-clipboard paste handler (none existed); the internal clipboard is covered.
- Stored forms (`.qpm`, library, recovery, templates) still embed Base64 data URLs — one embedding pass at save time, never during render/edit/history. Saving a poster with a ~200 MB image to `.qpm` still builds one large string and may fail with a message on extreme sizes; insert/edit/undo no longer pay that cost. New `.qpm` files dedupe the current page in `pages`: this build opens them via the top-level objects fallback, but the currently deployed old build would show an empty current page for such a file (legacy duplicated files still open correctly everywhere). Revisit with the Phase C format change.
- Full-resolution decode is unchanged: a 24 MP BMP caused one ~485 ms frame while decoding (subsequent frames fine; the 70 MP BMP insert measured a 14 ms frame after `naturalWidth`). Display proxies/tiling are Phase B.
- Text-fill upload through the Fill panel UI was not browser-driven (same registration path as the browser-tested background upload; text-fill materialization + rendering were browser-tested via QPM injection). Online (shared) template save/open and SVG export of image posters were not re-run in this phase; local template validation still requires the embedded storage form, which the save boundary now produces.
- Manually verified by the user: No.

### Phase B next steps (from docs/LARGE_IMAGE_PERFORMANCE_AUDIT.md §7)
1. Close Phase A items in the audit doc; re-run the dirty-check measurements (§8) to confirm they now pass.
2. Add the working-copy proxy + thumbnail assets (≤5 MP working, 0.25 MP thumb, tiles ≤4096 px, ~256 MB LRU cache, evict hidden pages first) alongside the original Blob; object state records which asset is displayed; export always renders from the original full-res Blob.
3. Decode-on-open via `createImageBitmap(blob, { colorSpaceConversion: "none" })` with the SVG special case (no bitmap dimensions — keep path/inline), non-blocking decode + `decoding="async"`, capture real dimensions at import.
4. Regression list (§8): CMYK soft proof, installed/recent fonts, palette/families, selection/multi, shape constraints, rotation, Contour/Blend, shortcuts, desktop toolbar/menus, mobile UI.
5. Re-run both BMP suites (audit §5/§9 style) before starting Phase C (IndexedDB asset store + embed-on-save streaming).

## Large Image Performance — Phase B Display Proxies (2026-12-12)

### Pre-implementation checks (§8 dirty checks, run before editing)
- Branch `main`, HEAD `1438fa0`; Phase A changes intact (asset store, Blob-form history, migrated ingestion/save boundaries, kept functional spec). No pre-existing diagnostic spec remained.
- Outstanding unit dirty checks run and passing: `test:fonts` 8/8, `test:geometry` 6/6, `test:vector` 31/31, `test:background` 6/6, `test:hadith` 6/6 (in addition to Phase A suites). `GLUE_SUBDIVIDE` has no match anywhere under `src/` (no symbol by that name in the current tree); blend code was not touched.
- Backup before edits: `C:\Users\quadr\AppData\Local\Temp\kilo-backup-phaseB-20261212-160224` (Phase A backup untouched).

### Implemented
- Display derivatives in `src/utils/imageAssetStore.js`, integrated with the Phase A store (same asset IDs; prune/clear now also revoke derivative URLs):
  - **Working proxy** ≤ 5 MP and **thumbnail** ≤ 0.25 MP per raster asset, generated lazily on first display, deduplicated while in flight, encoded as WebP (PNG fallback). Generation decodes the original once via `createImageBitmap(blob, { colorSpaceConversion: "none", imageOrientation: "from-image" })` (plain-call retry, then `<img>` decode fallback), draws both tiers from that single decode, closes the `ImageBitmap` immediately after drawing (no retained bitmaps), and publishes thumb first, then proxy. Assets ≤ 5 MP, SVG, GIF, and animated WebP never get derivatives — the original URL is used directly.
  - **LRU cache budget 256 MB** (estimated decoded bytes = px × 4): publishing over budget evicts least-recently-used other assets' derivatives (URLs revoked, back to idle so they regenerate on demand if displayed again). `getDerivativeStats()` reports counts/bytes.
  - **Dimension capture at import**: a header probe (PNG/JPEG/GIF/BMP/WebP parsers, SVG attribute/viewBox parse, `<img>` decode fallback) fills asset width/height + animated flag without a full decode in the common cases; editor insert/replace also patches `naturalWidth/naturalHeight` onto the object (guarded by asset ref) so crop/export estimates use original dimensions independent of proxies.
  - **Display resolver** `resolveDisplayImageSource(ref, estimatedDisplayPx)`: proxy preferred; thumbnail only when the estimated on-screen size fits within ~1.25× the thumbnail (never upscaled beyond that when the proxy is ready); original when zoomed beyond 2× the proxy width, while derivatives are pending and size doesn't fit the thumbnail, or for non-raster/small assets. Derivative-ready notifications re-render the editor (`subscribeImageDerivatives`).
- Rendering integration in `src/App.jsx`: canvas image layers (both art/control via the shared renderer) and the editor page-background image use the display resolver with `decoding="async"` and zoom/DPR-aware size estimates; text image-fill preview likewise. **Original-only paths verified unchanged**: PNG/JPG/PDF export, QPM/library/recovery/template embedding, crop editor, Background Remover, and template asset verification all still resolve the original Blob URL. No tiling (proxy+thumb tiers were sufficient; no ≤4096px tile store), no UI/layout/shortcut changes, no new dependencies, no QPM format change.

### Automated tested
- `npm run test:imageassets`: 18/18 pass (9 Phase A + 9 Phase B: derivative sizing/plan math, type classification, PNG/GIF/BMP/JPEG/WebP header parsing incl. animated-WebP flag, SVG dimension parsing, header probe, display-resolver passthrough/policy, no-Canvas no-op generation, cache stats/budget).
- `test:colordata` 14/14, `test:projects` 4/4 still pass. `npm run build` passes; `npm run lint` warnings only; edited files verified valid UTF-8; `git diff --check` clean.

### Browser tested (desktop Edge)
- Kept spec `tests/browser/image-assets-phasea.spec.js`: **8/8 pass**, including new tests — a 5.2 MP BMP switches the editor `<img>` from original (2600px) to the 5 MP proxy (2549px) after zoom-in, while the saved `.qpm` still embeds the byte-identical original (same length, 2600×2000 header); an SVG inserts and renders at its vector intrinsic size (640px) with no proxy swap.
- Benchmarks (temporary spec, run then removed; same BMP methodology as Phase A; "first render" = file set → img `naturalWidth` > 0, "derivative" = thumbnail/proxy on screen, "proxy" = 5 MP tier on screen after zoom-in):
  - 0.5 MP BMP (1.4 MB): first render 1161 ms, no derivative (≤5 MP), heap 23.5 → 20.6 MB.
  - 5 MP BMP (2600×2000, 14.9 MB): first render 1302 ms, derivative 1672 ms, proxy 11521 ms (incl. 12 zoom clicks), heap 23.4 → 23.5 MB.
  - 24 MP BMP (68.7 MB): first render 2640 ms, derivative 2840 ms, proxy 12731 ms, heap 23.2 → 35.6 MB.
  - 70 MP BMP (10000×7000, 200.3 MB): first render 1202 ms, derivative 5771 ms, proxy 16014 ms, heap 23.2 → 21.6 MB. No crash.
  - 24 MP deep dive (vs Phase A): 20 X-position edits after proxy ready took 10906 ms of Playwright automation time (mostly driver latency) with heap **+9.7 MB** (Phase A: +6.9 MB, target <50 MB); mouse drag moved the object (4363 ms incl. automation waits); **frame times max 8 ms / avg 7 ms** after proxy ready (Phase A recorded a one-off 485 ms full-decode frame); PNG export 1256 ms → 2481×3509, 235 KB (full poster size from original pixels); loading a blank `.qpm` afterwards pruned the asset (heap 49.2 → 36.2 MB sampled after settle).
  - Note: first render is somewhat slower than Phase A on the largest BMPs because original decode and proxy decode run concurrently on insert; the win is in sustained interaction (frames, zoom, repeated renders) and bounded decoded memory.
- Regressions (desktop): `editor.spec.js`, `color-palette-5x6.spec.js`, `cmyk-softproof-phase3.spec.js`, `cmyk-native-phase4.spec.js`, `qpm-export-verification.spec.js` — all desktop tests pass (42 passed overall in the combined run; the mobile-emulated project shows 10 failures that are pre-existing desktop-only assertions — 7 palette + 3 editor `toBeVisible` on desktop chrome — unchanged by Phase B, which touched no layout/CSS; the mobile-only editor test passes under the mobile project).

### Manual steps (for human verification)
1. Insert a 20 MB+ photo: it appears, then visibly settles to full editor quality; drag, rotate, resize and zoom to 200–400%: image stays sharp (proxy/original tiers), no blurry thumbnail upscale.
2. Use a phone photo with EXIF rotation: confirm editor display orientation matches the original (proxy path requests `imageOrientation: "from-image"`).
3. Set a large image as background and as text fill; confirm quality and that export still renders full quality.
4. Insert an animated GIF/WebP and an SVG: confirm GIF still animates and SVG stays crisp at any zoom.
5. Export PNG/JPG/PDF from a poster using a 24 MP+ image and compare against the same export made before Phase B (pixel-identical expected; export paths were not changed).
6. Open several large-image posters in sequence (QPM/library): confirm no accumulated slowdown/leaks; memory should settle after each switch.

### Not tested / limitations
- No tile store: a single ≤5 MP proxy covers editor placements; extreme zoom (>2× proxy width) falls back to decoding the original on demand. Animated AVIF/WebP detection is header-based (WebP ANIM flag); exotic animated formats display their first frame through the proxy path only if misclassified — GIF is always excluded, SVG always excluded.
- Header-probe dimensions are raw sensor dimensions for EXIF JPEGs; the proxy decode itself applies `from-image` orientation, and crop re-decodes dimensions when opened, so orientation-related aspect estimates pre-crop may differ for rotated photos until the crop dialog sets decoded dims.
- Proxy generation and the browser's own `<img>` decode of the original can run concurrently on first insert (one extra transient decode; native raster memory, not JS heap). Derivative eviction is LRU by last display/publish; a working set larger than the 256 MB budget will re-generate on demand rather than degrade quality.
- 48 MP PNG was not re-benchmarked in Phase B (BMP suite covers the size ladder; Phase A 48 MP PNG insert was 637 ms / heap 23→26 MB with no proxy needed at ≤5 MP-equivalent display... it is >5 MP so it will proxy-generate like the BMPs). Online template save/open and SVG-file export were not re-run (paths unchanged; SVG display covered above).
- Manually verified by the user: No.

### Phase C recommendations (from docs/LARGE_IMAGE_PERFORMANCE_AUDIT.md §7/§9)
1. Durable IndexedDB asset store: persist original Blobs keyed by asset ID (content hash) so reload/recovery keep refs without embedding Base64; keep this phase's derivative cache session-only (regenerate from the stored original).
2. Embed-on-save streaming for QPM (replace whole-string `serializeProjectFile` + pretty-print) and re-decide the `pages` current-page dedupe against the old-build compatibility limitation recorded in Phase A.
3. Move recovery + named library off localStorage quota limits (IndexedDB), reusing `projectForStorage()` boundaries; retire the ~3.5 MB recovery skip once assets persist.
4. Re-run both BMP suites (audit §5) plus the 48 MP PNG after the storage change; keep the §8 dirty-check list (CMYK, fonts, palette, selection, shapes, rotation, Contour/Blend, shortcuts, mobile) as the regression gate. Tiles (≤4096 px) only if proxy measurements at extreme zoom justify them.

## Large Image Performance — Phase C Persistent IndexedDB Assets (2026-12-12)

### Pre-implementation checks
- Branch `main`, HEAD `1438fa0`; Phase A/B and Phase 3/4 changes present and uncommitted. Backup before edits: `C:\Users\quadr\AppData\Local\Temp\kilo-backup-phaseC-20261212-172245`. No commit, push, deploy, or reset performed.

### Implemented
- **IndexedDB asset store** in `src/utils/imageAssetStore.js`: database `qadri-image-assets` v1 with `assets` (keyPath `id`, `by-hash` index on `hash`), `aliases` (`{id, canonicalId}`), and `recovery` (key `current`) stores in one owned schema to avoid multi-module upgrade races. `persistImageAsset(s)` stores original Blobs after hashing; `loadImageAsset` / `ensureProjectAssetsLoaded` lazily restore only referenced assets (never all stored images at startup). Identical content dedupes to one canonical Blob plus an alias record. Hashing is full SHA-256 (`sha256:<hex>`) up to 64 MB and sampled SHA-256 over first/middle/last 1 MB (`sample:<size>:<hex>`) above that; without WebCrypto, assets store by ID without hash dedupe. Quota/unavailable/blocked errors throw user-actionable messages. `navigator.storage.estimate()` / `persist()` helpers are exposed and `persist()` is requested (fire-and-forget) after successful saves without assuming it is granted. Session pruning never deletes stored assets; deletion of library/template records never deletes shared IDB assets (no reference-blind cleanup).
- **Recovery** (`src/utils/projectRecovery.js`, now async): writes the deduped ref-form project JSON (Blobs stored separately) only after referenced assets persist, serializes overlapping writes through a queue, memoizes concurrent reads, verifies the written record by reading it back, and returns honest `{saved: false, error}` on failure (quota gets a specific message). Timestamp normalized as `savedAt` + `updatedAt` (same value). Legacy `qadri-poster-maker.recovery.v1` localStorage records migrate on first read: embedded images materialize/persist, the IDB record is written and verified, and only then is the legacy key removed; any failure leaves the legacy record intact for retry and still returns it for the current session. The Phase A ~3.5 MB recovery skip and limit constant are removed, so large-image posters autosave locally.
- **QPM streaming** (`src/utils/projectFileManager.js`): `dedupeCurrentPageInProject`, `writeProjectFileWithAssets(project, writeChunk)` streaming compact JSON with `asset:` refs encoded as `data:<type>;base64,` in 3 MiB slices (no whole-project string, no whole-Blob read), `writeProjectFileWithAssetsToHandle` (closes on success, aborts on failure), `collectProjectFileBlob` download fallback, `collectProjectJsonBlob` for the JSON backup download, and `openProjectFileWritable`/`downloadProjectBlob` factored from the existing helpers. Format unchanged (`qadri-poster-maker-project` v1, `.qpm`). Compatibility decision kept: deduped current page + compact streaming JSON; an older build opening a new deduped QPM may show an empty current page (known limitation from Phase A) — current builds open both new and legacy duplicated-page/embedded files.
- **Library & templates**: `persistProject`/`updateProject` and local template replace now persist assets first, then store ref-form projects (localStorage library payloads no longer embed Base64; oversized posters no longer hit the ~5 MB localStorage quota on save). Template validator accepts `asset:` refs and embedded `data:image/`, still rejects `blob:` and other non-persistent sources. Online templates still send embedded projects. Legacy embedded library projects migrate lazily when the projects dialog opens; legacy embedded local templates migrate in the background after load; failed migrations leave records unchanged for retry. `applyProject` loads referenced IDB assets and throws a clear missing-asset error instead of silently rendering placeholders; it also normalizes the deduped current page in memory (see bug fix below).
- **Bug fixes found during Phase C verification**:
  1. Recovery restore after reload rendered a blank poster and the next autosave overwrote the good recovery copy: `applyProject` stored the deduped empty current page into `pages` state, and the page-sync effect then wiped `objects` when recovery became ready. Fixed by normalizing the active page's objects in memory on load (dedupe stays a storage-boundary concern only).
  2. StrictMode dev double-mount left `projectRecoveryReady` stuck false (handled-flag + stale `active` closure), silently disabling autosave in dev; the check now uses a generation guard so the live mount always completes and sets ready. Concurrent recovery reads are also memoized, preventing duplicate legacy migrations.
  3. `captureProject()` now writes `colorData: ensureColorDataMetadata(...)` (was imported but never called, including at HEAD), so `color-data-phase1.spec.js` passes; unknown/future metadata versions are still preserved by the model helpers.

### Automated tested
- `npm run test:imageassets`: 24/24 (Phase A/B 18 + full/sampled hashing, ID-with-preserved registration, honest no-IndexedDB persistence failure, embedded-image detection, storage estimate/persist helpers).
- `npm run test:projects`: 31/31 (project storage 4 + project-file streaming/dedupe/handle tests 18 incl. restored pre-existing HEAD QPM tests + recovery async persistence/queue/migration/failure tests 9 incl. adapted HEAD recovery semantics).
- `npm run test:templates` 6/6 (incl. asset-ref acceptance, empty `asset:`/remote rejection), `test:colordata` 14/14, `test:fonts` 8/8, `test:geometry` 6/6, `test:vector` 31/31, `test:background` 6/6, `test:objects` 5/5, `test:images` 3/3, `test:hadith` 6/6.
- `npm run build` passes; `npm run lint` exit 0 (warnings only, incl. two pre-existing-style immutability warnings for the new migration helper refs); strict UTF-8 verified for all edited files; `git diff --check` clean.

### Browser tested (desktop Edge)
- Kept spec `tests/browser/image-persistence-phasec.spec.js`: **4/4 pass** — (1) 5.2 MP BMP automatic recovery persists to IndexedDB (exact original byte size, ref-form recovery JSON, no legacy localStorage key) and restores after reload; (2) library save stores ref-form records in localStorage, duplicate identical uploads (image + background) dedupe to 1 canonical asset + 1 alias in IndexedDB, and the project reopens after reload with the recovery prompt declined; (3) a legacy localStorage recovery record migrates to IndexedDB (legacy key removed, ref-form record verified) and restores after reload; (4) streaming QPM via the download fallback embeds the original bytes with deduped current page and reopens after reload, and a legacy duplicated-page pretty-printed QPM also opens.
- Phase A spec `tests/browser/image-assets-phasea.spec.js`: **8/8 pass** (incl. >5 MP proxy display with original bytes in QPM, crop, Background Remover, SVG no-proxy).
- Regressions (desktop): `editor.spec.js` (non-mobile tests), `color-palette-5x6.spec.js`, `copy-paste-regression.spec.js`, `qpm-export-verification.spec.js` — 29 passed / 1 skipped. `cmyk-softproof-phase3.spec.js`, `cmyk-native-phase4.spec.js` (incl. shape/text fill+outline native CMYK, undo/redo, reload persistence), `color-data-phase1.spec.js` — all pass. `docker-tabs`, `rotation` (except one pre-existing failure below), `phase3-next-task` (except pre-existing failures below) run.
- Benchmarks (temporary spec `image-perf-phasec.spec.js`, run then removed; BMPs generated on disk; insert = file set → rendered, persisted = insert start → IDB asset + ref-form recovery present, reload = reload → restored image rendered):
  - 5 MP BMP (2600×2000, 15,600,054 B, full SHA-256): insert 5046 ms, persisted 6179 ms, reload restore 2639 ms (width 2600 after reload), JS heap 246.5 → 254.5 MB across reload.
  - 24 MP BMP (6000×4000, 72,000,054 B, sampled hash): insert 4199 ms, persisted 4218 ms, reload restore 2484 ms (width 6000), heap 35.4 → 35.8 MB; streaming QPM download-fallback save 6806 ms → 96,001,091 B file that parses and embeds the BMP original.
  - 48 MP BMP (8000×6000, 144,000,054 B, sampled hash): insert 1672 ms, persisted 6568 ms, reload restore 2338 ms (width 8000), heap 34.7 → 25.4 MB. No page errors in any run.
  - `navigator.storage.estimate()` reported quota 10,742,960,128 B in all runs; its usage figure (5,541,888 B) did not grow with the stored Blobs in headless Edge, so IDB byte counts above are from the stored records themselves.
- Pre-existing browser failures (unchanged by Phase C; no CSS/layout code touched): mobile-emulated `editor.spec.js` 3 failures (mobile overlay intercepts canvas clicks; desktop equivalents pass); `phase3-next-task.spec.js` 2 failures (expects `210 × 297 mm`, app renders `210.08 × 297.13 mm`); `rotation.spec.js` multi-selection failure (overlapping test shapes intercept the click).

### Manual steps (for human verification)
1. Insert a 20 MB+ photo, wait for the recovery status, close/reopen the tab: confirm the recovery prompt restores the poster with the photo (accept), and that declining then opening it from My Projects also works.
2. Save a large-image poster to the browser library, reload, and reopen it; confirm full-resolution export (PNG/JPG/PDF) matches an export made from the pre-reload session.
3. Upload the same large file twice (image + background): confirm both display, save succeeds, and storage does not grow by the full file size twice (dedupe).
4. Save As to a real file (native picker), reopen the `.qpm` in a fresh browser profile: confirm images restore from the embedded data; also open a pre-Phase-C `.qpm` (duplicated pages) and confirm it still opens.
5. With an existing pre-Phase-C browser profile (legacy localStorage recovery and/or embedded library projects): confirm the first launch still offers recovery, and library/template images still open; check the legacy recovery key is gone afterwards.
6. Fill the browser profile storage (or use a very large image on a nearly-full profile): confirm save failures show a clear storage-full message and the project file Save As path still works.
7. Create/replace a local template containing a large image, reload, and open it from the gallery; confirm the image renders at full quality.

### Not tested / limitations
- Local template replace/open was covered by unit validator tests and code path review (persist-then-ref-form save, asset-load enforcement on open), not driven through the gallery UI in automation; online template save/open and SVG-file export were not re-run (paths unchanged: online sends embedded projects).
- Multiple large images in one poster were not benchmarked (single-image ladder + small duplicate-dedupe functional test only); 70 MP/200 MB and 48 MP PNG from earlier phases were not re-run in Phase C.
- Sampled hashing (>64 MB) can theoretically collide for different files sharing the same size and sampled regions; dedupe then aliases to the first stored copy. Cross-tab simultaneous first-saves of identical new content can also create two canonical copies (wasted space, not corruption); within one tab, recovery writes are serialized and concurrent recovery reads memoized.
- Stored IDB assets are never auto-deleted (by design, to avoid breaking other projects/templates/recovery that share them); orphaned assets from deleted projects remain until browser storage is cleared. `navigator.storage.persist()` is requested but not guaranteed — eviction by the browser would surface as a clear missing-asset error on open, with the QPM file as the portable fallback.
- Older builds opening new deduped QPMs may show an empty current page (Phase A limitation, kept deliberately); compact streaming JSON also removes the previous pretty-printing.
- Manually verified by the user: No.

## UI Follow-up — Multi-Page Tabs and Color Family Spacing (2026-12-12)

### UI correction follow-up
- Restored the original vertical palette, in `BASE_COLORS` order. The shade flyout keeps its five columns and 30 19 px shades, with 2 px grid gaps.
- Desktop page tabs now sit directly below the editor workspace. The mobile page selector remains in the Vector menu.
- Added a horizontal document-used-colors row below the desktop page tabs. It derives colors from every page and the document background; clicking applies the color using the current Fill/Outline target. Reopen a QPM to confirm the derived colors return from persisted page/object data.
- Manual verification still needed: confirm the used-color row updates after changing/deleting artwork and after QPM reopen, and confirm the footer does not crowd the workspace at common desktop sizes.

## UI Refinement — Page Creation, Properties Row, Shade Popup (2026-12-12)

### Implemented
- Desktop page creation is available from the `+` at the right of the bottom page-tab row. The upper command-bar control was removed, and the Add Page entry in the File menu remains mobile-only. Existing page IDs, switching, history, and QPM behavior are unchanged.
- The selected-object properties toolbar uses one non-wrapping desktop row. It scrolls horizontally when its controls exceed the available width. Numeric controls and accessible names remain available; long Fill, Outline, Image, Crop, Remove Background, Delete, and Convert to Curves actions use labeled icons.
- The shade popup now fits its five columns and six rows: 113 × 134 px including border and 4 px outer padding. Its 30 swatches remain 19 px with 2 px gaps.

### Automated verification
- Desktop Edge Playwright: 11/11 focused palette and multi-page checks passed. Coverage includes the persistent page `+`, activation on page creation, page switching, independent content, QPM save/open, one-row controls for rectangle, ellipse, text, and image selections, editable numeric position, popup dimensions and gaps, shade ordering, and palette interactions.
- `npm run test:projects`: 31/31 passed.
- `npm run test:imageassets`: 24/24 passed.
- `npm run test:colordata`: 14/14 passed.
- `npm run build`: passed. Existing Vite externalization and large-chunk warnings remain.
- Before/after desktop captures: `test-evidence/ui-refinement-before.png` and `test-evidence/ui-refinement-after.png`.

### Manual verification still needed
- On desktop, add enough pages to overflow the tab list and confirm the `+` remains visible and clickable at the right edge.
- On a narrow desktop window, scroll the properties row and confirm each control remains reachable and tooltips work by mouse hover and keyboard focus.
- Manually verify touch/mobile behavior; automated checks used desktop Edge.

### Implemented in this continuation
- Added page tabs and a plus button above the desktop color palette, plus a compact page selector above the mobile/vector palette. Tabs retain the existing document page IDs, labels, and settings; page switching writes the outgoing objects before showing the selected page.
- Kept Undo and Redo snapshots per page, cleared stale selection on page changes, and continued to use the existing QPM/recovery page data. Page names choose the next unused numeric sequence after deletions.
- Restored the existing `COLOR_FAMILIES` grouping in the palette renderer. Fill/Outline, custom colors, long-press shade generation/order, and click/context-menu application continue through the original handlers. Family swatches now use a 1 px row/column gap with no extra family margins.
- Reviewed the existing key handler (`src/App.jsx`); no new shortcut is needed for tabs because the page buttons and plus control are directly accessible.

### Automated and browser verified
- `tests/browser/multipage-color-families.spec.js` desktop Edge: both assertions passed. It checks tab placement and creation, independent page text, page-scoped Undo/Redo, QPM serialization and reopen on the active page, all 32 enabled button swatches, spacing, and clickability. Playwright then reported a 60-second plugin teardown timeout after the passes, so the browser runner did not exit cleanly.
- `npm run test:projects`: 31/31 passed.
- `npm run test:imageassets`: 24/24 passed; Phase A/B/C asset-store regression suite remains intact.
- `npm run build`: passed. Existing Vite warnings remain for the lcms-wasm module externalization and the large main chunk.
- `npm run lint`: exit 0 with existing warnings; `git diff --check`: clean.

### Still needs user manual verification
- On desktop and mobile, create three or more pages, switch quickly while editing, and confirm the active tab remains reachable when the tab strip scrolls.
- Confirm Fill and Outline application, custom color selection, long-press shades, and context-menu outline application from each family on actual touch and mouse devices.
- Verify recovery after reload with multiple pages and existing single-page QPM files in the user's browser. Browser automation covered QPM round-trip; full user manual verification remains outstanding.
