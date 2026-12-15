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

## PowerClip Image Clipping and Selection Outline Removal (2026-12-13)

### Implemented
- Removed only the two editor selection bounding-box outlines: `.canvas-control-object.is-selected` outline and `.group-selection-outline` border in `src/App.css`. Selection handles, drag, resize, rotation/pivot, object stroke/fill styling, other focus outlines, and all exports are unchanged.
- PowerClip data model: the content image stores `powerClipContainerId`; the container stores `powerClipImageId` (one content image per container). Plain ID fields, so undo/redo snapshots, QPM save/load, recovery, templates, and library round-trip them unchanged; dangling references are sanitized away on delete/cut/remove and ignored at render/export time.
- Placement: right-click a selected-candidate image and choose "PowerClip Inside" (context menu also offers Delete; for containers/images already clipped it offers Edit PowerClip / Remove PowerClip, and Delete). Placement mode then requires clicking an eligible vector-shape container (custom, primitive vector, or islamic shape) on the same page. Groups and non-vector shapes are rejected with a message and no clip is created; an occupied container blocks a second image with a message; clicking empty canvas or pressing Esc cancels. On placement the image moves immediately after its container in the layer order and edit mode starts with the image selected.
- Editing: double-click the container, use Edit PowerClip from the context menu (on either the container or the clipped image), drag/resize the image inside the clip (shown unclipped while editing). Esc, clicking outside, or clicking another object exits edit mode. Remove PowerClip (context menu) clears both ID fields and leaves both objects on the page.
- Container follow: moving, corner-resizing, rotating, aligning, or numerically editing (X/Y/W/H/rotation) a top-level container transforms its content image by the same page-space mapping, so the clipped result moves/scales/rotates with the container. If container and image are in the same group, the group transform keeps their relative placement automatically. Cross-parent pairs (container and image in different groups) do not follow; they still clip correctly in page space.
- Clone/copy/paste/duplicate remap both PowerClip IDs when both partners are in the cloned set (via an old-to-new ID map); a lone cloned partner loses its clip reference instead of pointing at the original. Deleting or cutting either partner clears the dangling reference on the survivor.
- Editor rendering: the clipped image is suppressed as a standalone art object and drawn as an SVG overlay inside the container with a `<clipPath>` built from the container geometry (rectangle, ellipse, polygon, custom path with even-odd rule, islamic filled elements with a full-box fallback for stroke-only definitions), positioned with the exact relative page transform between image and container. Cropped images, filters, opacity, and flips are honored.
- Raster export (PNG/JPG/WebP, and PDF which wraps the raster): the clipped image is skipped standalone and drawn into the container's layer with a canvas clip of the container path, so exports match the editor. The standalone SVG vector export contains only custom vector paths and never embedded images, so a clipped image is absent there (pre-existing limitation of that export mode, unchanged).
- SVG export recommendation (investigated, intentionally not implemented): `exportCustomVectorsSvg` in `src/utils/vectorSvgExport.js` is a synchronous, unit-tested, vectors-only exporter used for the selected-custom-vector download and round-tripped by SVG import via app-namespace attributes. Embedding the clipped raster there would require async image materialization (sources may be `asset:`/`blob:` refs), change a pure sync API, and blur the vectors-only contract. Safest path, if pursued later: leave that exporter byte-stable and add a separate whole-poster SVG export that materializes images as embedded `<image>` elements inside per-container `<clipPath>` definitions. Do not hack the vector exporter.
- Shortcut audit (full registry rechecked in `src/App.jsx` `onKeyDown`): Ctrl+P is deliberately NOT used, so browser printing is never overridden. Taken combos include Ctrl+Z/Y/C/X/V/A/G/K/B, Ctrl+Shift+S/C/P, Ctrl+Alt+C, Ctrl+Shift+F/A/D, Ctrl +/-/0/1, plain P/F5/H/T, and Delete. Added Ctrl/Cmd+Alt+P following the Ctrl+Alt+C convention for specialized operations: with an unclipped image selected it enters PowerClip placement; with a clipped image or its container selected it enters PowerClip edit mode; otherwise it shows an explanatory message. Esc cancels placement/exits editing as before. Context menu and double-click entry points remain unchanged.
- Timestamped pre-edit backup (outside the project): `C:\Users\quadr\AppData\Local\Temp\kilo-backup-powerclip-20261213-150415` (App.jsx, App.css, checklist, package.json, objectOperations.js, vectorSvgExport.js).

### Automated and browser verified (desktop Edge, `tests/browser/powerclip.spec.js`, 9 tests)
- Placement creates the overlay and suppresses the standalone image; selected control objects report `outline-style: none`.
- Moving the container moves the content image by the same delta and leaves the overlay's container-local matrix unchanged; double-click enters edit mode (clip removed while editing); Esc exits; Remove PowerClip restores the standalone image and deletes the overlay.
- Placing a second image into an occupied container is blocked with a message and the original clip remains.
- Ctrl+Alt+P enters placement for a selected unclipped image; Esc cancels with no clip created.
- Undo after placement removes the clip (image standalone again) and Redo restores it. QPM save stores mutually consistent `powerClipContainerId`/`powerClipImageId` with unique IDs, and reopening the QPM restores the clip with the standalone image suppressed.
- Deleting the container leaves the image standalone and its saved QPM has no dangling `powerClipContainerId`; deleting the clipped image leaves the container with no dangling `powerClipImageId`. All saved objects pass a referential-integrity check (every PowerClip ID exists and points back).
- Copy/paste of the container+image pair (Ctrl+A/C/V) creates a second independently clipped pair with remapped, unique IDs; duplicating the container alone adds an unclipped container and no extra overlay.
- PNG, JPG, and PDF exports preserve clipping geometry: PNG and JPG pixel sampling shows image color inside the container intersection and none in the overflow region; PDF is a valid `%PDF-` file wrapping the same clipped raster.
- Regressions: `editor.spec.js` and `image-assets-phasea.spec.js` (19 passed, 1 mobile-only skip), `image-persistence-phasec.spec.js` (4 passed), `color-data-phase1.spec.js` (2 passed). Unit suites `test:imageassets` (24), `test:projects` (31), `test:colordata` (14), `test:objects` (5), `test:templates` (6) passed. `npm run build` exit 0; `npm run lint` exit 0 (existing warnings only); `git diff --check` clean; changed files remain valid UTF-8 (pre-existing BOM preserved, not introduced).
- Known pre-existing failures, unrelated: `blend-live.spec.js` "Show Start selects the blend Source", "Show End selects the blend Target", and "resize and restore Source does not cause positional drift" fail identically with the pre-change baseline files restored; the full suite on the current tree is 36 passed / same 3 failed, i.e. no new failures. They were intentionally not fixed here.

### Step-by-step manual testing guide (not yet performed by a human unless ticked after execution)
Automated coverage is marked per scenario. Anything marked Manual still requires a person at a real browser; do not treat this guide as passed until each step is actually done.

1. Image inside rectangle — AUTOMATED (full flow) + MANUAL visual check.
   - Draw a rectangle, insert a photo larger than the rectangle, right-click the photo and choose PowerClip Inside (or select it and press Ctrl+Alt+P), then click the rectangle.
   - Expected: photo visible only inside the rectangle; no standalone photo outside; edit-mode banner shown.
   - Manual extra: check corners/edges at high zoom and with a rotated rectangle.
2. Image inside circle (ellipse) — AUTOMATED (normal-mode visibility, elliptical clipping, QPM round-trip) + MANUAL visual check.
   - Repeat step 1 with the Ellipse tool. Expected: photo clipped to the ellipse silhouette, nothing outside it; export PNG and confirm the ellipse mask in the file.
3. Image inside polygon — AUTOMATED (normal-mode visibility, polygon clipping, QPM round-trip) + MANUAL visual check.
   - Repeat step 1 with a Polygon (try 5 and 8 sides). Expected: straight-edge polygon clip in editor and in PNG/JPG/PDF exports.
4. Image inside custom shape — MANUAL.
   - Draw a freehand/custom blob shape (Vector menu custom/freehand tools), select a photo, PowerClip Inside, click the custom shape. Expected: photo follows the custom outline including curves; holes/counters are not specially handled (even-odd rule) — note any mismatch.
   - Also try an imported SVG custom shape if available.
5. Moving and resizing the clipped image (contents) — PARTLY AUTOMATED (container move automated) + MANUAL.
   - Double-click the container (or Ctrl+Alt+P with container/image selected, or context menu Edit PowerClip). Drag the photo so part of it overflows the container; resize it from a corner handle. Press Esc.
   - Expected: while editing, the full photo is visible and movable; after Esc, only the in-container part shows, at the new position/scale. Clicking empty canvas also exits editing.
6. Editing and removing PowerClip — AUTOMATED (double-click edit, Esc exit, context-menu Remove) + MANUAL.
   - Right-click the container and the clipped photo in turn: Edit PowerClip enters editing from both; Remove PowerClip from either clears the clip and leaves both objects on the page, unclipped and undamaged.
7. Container movement and resizing — AUTOMATED for move (content follows, container-local matrix unchanged) + MANUAL for resize/rotate.
   - Drag the container: clipped contents move with it. Corner-resize the container: contents scale proportionally with the frame. Rotate the container (numeric rotation or rotation handle) and resize again.
   - Expected: no drift, stretching only as a direct result of non-uniform container scaling; contents rotate with the container.
8. Undo/Redo — AUTOMATED (undo placement, redo restores).
   - Manual extra: undo/redo across remove-clip, container move, and content drag in edit mode; each step should restore the exact prior clip state.
9. QPM Save/Open — AUTOMATED (round-trip, integrity, reopen) + MANUAL.
   - Save via the Save command, reopen the .qpm from Open. Expected: clip, container, content position, and layer order restored.
   - Manual extra: browser library save/reopen, template save/apply, and page reload (automatic recovery) with a PowerClip pair; and opening a pre-PowerClip QPM (must load unchanged, no phantom clips).
10. Copy/Paste and Duplicate — AUTOMATED (pair paste remaps IDs; container-only duplicate unclipped) + MANUAL.
    - Select container+photo together (Ctrl+A on a two-object page, or Shift-click), Copy, Paste: two independent clipped pairs with distinct IDs (moving one pair must not move the other).
    - Duplicate the photo alone and the container alone: copies must be unclipped (no reference to the original partner).
    - Delete the original container or photo afterwards; the surviving copy pair must still work.
11. Selection handles without bounding-box outline — AUTOMATED (computed `outline-style: none` on the selected control object) + MANUAL visual.
    - Click single objects, Shift-click several objects, and select a group. Expected: resize/rotation handles visible, but NO rectangle outline around any selection (single or group). Drag, resize, and rotate must still work.
12. Deselect behaviour — PARTLY AUTOMATED (Esc cancels placement/exits editing) + MANUAL.
    - Click empty canvas: selection and handles clear, PowerClip edit mode exits, context menu closes. Press Esc with nothing pending: no state change or error.
    - Switch pages mid-placement or mid-edit: placement/edit mode must cancel silently and not leak into the other page.

### Not tested / limitations
- PowerClip content pivot offsets and skew are ignored in the clipped overlay/export (defaults are no-ops); image alpha-mask/transparency-mask and image outline/shadow effects on clipped content are not applied in the clipped render.
- Islamic stroke-only shapes (e.g. arch, frame line art) clip to the full shape box because their definitions have no filled silhouette; filled islamic shapes clip to their filled elements.
- Clicking the invisible (clipped-away) part of a clipped image's control rectangle can still select/drag it; accepted for this pass.
- Mobile/touch, CMYK softproof display of clipped content, and workspace-scope exports were not browser-verified; raster page-scope export and PDF (raster-wrapped) share the verified path.
- No commit, push, or deploy was performed for this work.

### Refinement — Automatic Center Alignment + Locked Content Selection (2026-12-13)
- Backup before refinement edits (outside project): `C:\Users\quadr\AppData\Local\Temp\kilo-backup-powerclip-refine-20261213-183359` (App.jsx, App.css, checklist, powerclip.spec.js). The on-disk App.jsx PowerClip implementation was verified intact (42 refs, 564,481 bytes) before editing; the previous accidental-overwrite incident did not recur during this work.
- Center alignment: on placement, the image center is moved to the container center in page coordinates using the flattened (group-transformed) centers of both objects and `positionAfterCanvasDelta` against the image's stored coordinates/parent group. Only X/Y change: width, height, aspect ratio, rotation, flips, crop, and quality are preserved; smaller images stay their size and are centered, larger images overflow clipped. Works for top-level and grouped images; container rotation does not affect centers.
- Locked selection: outside Edit PowerClip mode the clipped image renders no control-layer element at all (not CSS-hidden), so clicks/drags on the visible clipped photo hit the container instead. `selectObject`, layers-panel selection, marquee/multi-selection, move-drag selection restore, undo/redo selection restore, ungroup/vector-operation selection, paste/duplicate selection, and Ctrl+A all resolve a clipped-image ID to its container (deduped) unless that container is the active edit container (tracked synchronously in `powerClipEditContainerIdRef`). Ordinary standalone images are unaffected.
- Edit mode: entered via Edit PowerClip (context menu), double-clicking the container, or Ctrl+Alt+P on the container/clipped image; the image becomes selectable, movable, and resizable with the clip boundary unchanged (shown unclipped while editing, as before). Exiting via Esc/click-outside immediately relocks the image (no control element) and reselects the container if the image was selected; the edited position/size and the clip relationship are preserved. Deleting the contained image is possible only in edit mode (or via its context menu there); deleting the container in normal mode leaves the image standalone and unclipped.
- Ctrl+Alt+P preserved and re-verified; Ctrl+P (browser print) and Ctrl+Shift+P (background panel) untouched.

#### Automated and browser verified (desktop Edge, `tests/browser/powerclip.spec.js`, 16 tests)
- Centering: rectangle placement aligns centers with width/height/aspect unchanged; ellipse and polygon placements align; a 30-degree rotated rectangle placement aligns. (Custom freehand shapes could not be drawn reliably by synthetic pointer events, so custom-shape centering is manual-only below; the math is shape-agnostic via flattened centers.)
- Locked selection: after Esc, no image control element exists and the container is selected; dragging from the visible clipped photo moves the container with contents following (container-local matrix unchanged); Ctrl+A still yields only the container; double-click re-enters edit mode, the image is selectable and draggable (overlay matrix changes), Esc relocks and reselects the container; a subsequently inserted standalone image selects/drags normally.
- All 9 pre-refinement PowerClip tests pass (delete-image and copy/paste flows updated to enter edit mode first, which is now the only way to select the contents deliberately).
- Regressions: `editor.spec.js` + `image-assets-phasea.spec.js` 18 passed + 1 mobile skip in parallel run (the one parallel failure, long text-edit test, passes solo at 24s — load timeout, not a regression). `blend-live.spec.js` full run: 35 passed, 4 failed — the 3 documented baseline failures plus "New End replaces the endpoint", which fails identically solo against the pre-refinement backup App.jsx, so it is pre-existing/environmental and was not fixed here.

#### Still needs user manual verification
- Custom/freehand and islamic containers: place an image (auto-centered) and confirm editor + PNG/JPG/PDF clipping appearance, including a rotated custom shape if available.
- Grouped pairs: group container+image, move/resize the group; enter group edit vs PowerClip edit and confirm the image is only unlocked in PowerClip edit mode.
- Touch devices: locked hit areas, double-click equivalent for edit entry, and context-menu access.
- Visual check at high zoom that no handles/outline ever appear for the locked image in single, multi, marquee, or layers-panel selection.

### Fix — Ellipse/Polygon clipped images invisible in normal mode (2026-12-13)
- Symptom: Circle/Ellipse/Polygon (and other non-rectangle) PowerClip containers showed the clipped image only while editing; in normal mode the image vanished. Rectangle worked. Raster exports were unaffected (separate canvas clipping path).
- Root cause (isolated by in-page experiments in the editor browser): Chromium does not apply a `<clipPath>` whose content is an ellipse/polygon/path when the clipped `<g>` also carries the transform and its direct child is a nested `<svg>` viewport. Rectangle clip content still rendered, which masked the bug. Verified variants: same-`<g>` transform+clip with nested svg = invisible; clip on an outer `<g>` wrapping a transformed inner `<g>` = visible; direct `<image>` child = visible; clip via CSS style = invisible; basic-shape vs `<path>` clip content makes no difference.
- Fix in `buildPowerClipOverlay` (src/App.jsx): `clip-path` moved to an outer `<g>`; the inner `<g>` keeps the affine `transform` and `opacity`; the nested `<svg>`/`<image>` crop structure is unchanged. No data-model, placement, edit-mode, clone, or export changes.
- Backup before fix (outside the project): `C:\Users\quadr\AppData\Local\Temp\kilo-backup-powerclip-ellipsefix-20261213-194237` (App.jsx, App.css, MANUAL_TEST_CHECKLIST.md, powerclip.spec.js).
- Automated verification (desktop Edge, `tests/browser/powerclip.spec.js`, 16/16 passed): ellipse stays visible in normal mode with white outside the ellipse corner and survives QPM save/reopen; polygon stays visible with white outside its edge and survives QPM; rectangle normal-mode visibility regression passes; all placement/follow/edit/remove/occupied-container/Ctrl+Alt+P/undo-redo/delete-container/delete-image/clone-paste/centering (rectangle, ellipse/polygon, rotated 30°)/locked-selection/JPG/PDF export tests pass. The test spec's overlay-matrix locators were updated to `g[transform]` for the new two-group structure, and all temporary experiment diagnostics were removed from the spec.
- Regressions: `editor.spec.js`, `copy-paste-regression.spec.js`, `corel-toolbar-marquee.spec.js`, `image-persistence-phasec.spec.js` passed (23 passed, 2 skipped in the combined run). `vector-tools.spec.js` has 2 failures (Pen second node not added; curve second point not added) reproduced identically on clean HEAD `b8a5c55` in a detached worktree — pre-existing and unrelated to PowerClip; intentionally not fixed here. Unit suites `test:objects`, `test:projects`, `test:geometry`, `test:vector`, `test:images`, `test:imageassets` all exit 0. `npm run build` exit 0; `npm run lint` exit 0 (pre-existing warnings only); `git diff --check` clean; modified files are valid UTF-8 (the BOM in src/App.jsx/src/App.css is pre-existing in HEAD, not introduced).
- Still needs user manual verification: visual check of ellipse/polygon/custom/islamic containers in normal mode at high zoom, rotated ellipse/polygon containers, and grouped container+image pairs. No commit, push, or deploy was performed for this fix.

### Fix — PowerClip container outline stays in foreground (2026-12-13)
- Root cause: the container's original shape artwork (fill and stroke together) is rendered before `buildPowerClipOverlay` in the same artwork object. The overlay is painted afterward and can cover the stroke wherever the clipped image reaches the perimeter. Rectangle clipping had the same stacking order; its clipping behavior was unaffected, so earlier rectangle checks did not expose the outline issue.
- Correction: retained the existing PowerClip overlay and its outer clip-path / inner transform-and-opacity groups. For paired shape containers, the original artwork keeps its fill while its stroke is suppressed; a rendering-only foreground SVG then redraws the original stroke after the image using the container's native geometry and original stroke settings. Primitive rectangles/ellipses/polygons use their exact shape paths; custom paths retain their SVG transform, line caps, and joins; Islamic shape artwork is rendered stroke-only above the image. This layer is inside the container's existing transformed/flipped artwork, is non-interactive, and creates no document object. Edit mode also paints the outline after the editable image.
- Automated browser coverage added in `tests/browser/powerclip.spec.js`: rendered-pixel samples assert foreground strokes for rectangle, ellipse and polygon containers, including an edge midpoint derived from the actual polygon clip vertices; a pixel inside the ellipse is checked red to confirm image visibility. Existing edit, move, undo/redo, QPM round-trip, and transform follow tests remain intact.
- Remaining manual checks: inspect stroke color/opacity/width/style at high and low zoom; rotate and resize circle, ellipse, polygon, rectangle, custom, and Islamic containers with clipped images; confirm shape fill remains unchanged; repeat while editing PowerClip contents and after exit. No commit, push, or deploy was performed.

### UI refinement — Docker, page tabs, and compact desktop controls (2026-12-13)
- Docker sections: on desktop, object-property sections in the active Docker tab now render open by default. Clicking a heading no longer collapses it, sibling-section auto-collapse is disabled, and the plus/minus indicator is hidden. Existing fields, selection-dependent sections, Docker tabs, and vertical scroll remain. Narrow/compact layouts retain the existing accordion behavior.
- Page tabs: the Add Page button appears before the tab list on the left. The tab list remains horizontally scrollable and shrinks within the available width so the add button stays visible. Page switching and per-page artwork behavior are unchanged.
- Main toolbar: desktop command buttons use the existing `ToolIcon` artwork without persistent text labels. Each icon has an accessible name and delayed custom tooltip; command actions, IDs, and keyboard shortcuts are unchanged. Mobile keeps its existing text toolbar layout.
- Property bar: compact spacing retains the existing numeric X/Y/W/H, rotation, opacity, unit, outline, and text controls. Multi-select Group/Delete now use labeled icon buttons. No selected-object controls were removed.
- Page Setup: the dialog has tighter desktop spacing, an icon in its heading and icon-accented size/orientation/unit/resolution labels; existing presets, units, custom dimensions, orientation, color mode, and Apply/Close behavior remain. Its mobile layout keeps labels and form controls without the new desktop icons.
- Automated checks: `tests/browser/ui-refinement.spec.js` covers the desktop Docker's open controls and opacity/rotation updates, page-add position and per-page artwork persistence, icon-only command labels/tooltips, and Page Setup fields. `tests/browser/color-palette-5x6.spec.js` was adjusted to use the Page Setup icon button and to expect compact 30 px command icons while retaining 19 px toolbox buttons.
- Manual verification still required: review Docker scroll density for image, text, shape, and multi-selection cases; verify page strip usability with many pages; hover and keyboard-focus each toolbar icon; use Page Setup on desktop and narrow devices; and check a phone/tablet layout for regressions.

## Snapping and Alignment Shortcuts (2026-12-14)

### Toolbar location and controls
- Location: main command toolbar, immediately after Save As and before Undo. Group label "Snap settings" with five toggle buttons (Snap to Guidelines, Snap to Objects, Snap to Page, Snap to Grid, Snap Off) followed by a "Snap" distance select (6px / 10px / 14px / 20px, default 10px).
- Defaults: Guidelines, Objects, Page and Grid on; Snap Off off; radius 10px. Mode and radius choices persist in `localStorage` key `qpm-snap-settings` across reloads. Snap to Grid uses the existing project grid setting (`snapGridEnabled`, 2% grid) as its source of truth.
- Snap Off temporarily suspends every mode without forgetting individual preferences: mode buttons show a suspended (dimmed) style while Snap Off is active, and turning Snap Off back off restores the remembered modes. The radius select is disabled while Snap Off is active.

### Snapping behavior
- Priority when several targets are equally near: guideline > object > page > grid. Axes snap independently, so different axes can snap to different modes in one drag.
- While drawing a rectangle/ellipse/polygon, the start point, the pointer point (edges/corners) and the shape center can snap. Starting a draw inside a guideline's hit area with a shape tool now starts the draw (and snaps the start edge) instead of dragging the guideline; with the Select tool, guideline dragging/selection is unchanged.
- While moving objects, the dragged object's corners, edge midpoints and center snap to other objects' points (the moving objects themselves are excluded, so there is no self-snap). Grid rounding during move drags is suppressed while Snap Off is active. Group-edit moves do not snap.
- Corner resize of a shape uses the same snap candidates (pointer and shape center). Rotation snapping is not implemented. Freehand/Pen/Bézier points and text placement do not snap.
- A colored indicator (diamond marker + line) and a label pill ("Snap to Guideline" / "Snap to Object" / "Snap to Page" / "Snap to Grid") appear while snapped and disappear when the pointer leaves the snap radius or the gesture ends. The radius is in screen pixels, so it stays constant on screen at any zoom level.

### Alignment shortcuts and reference object
- Requires at least two selected objects. Keys (canvas focus only, never while typing in a text field): `L` left edges, `R` right edges, `C` vertical centers, `E` horizontal centers, `T` top edges, `B` bottom edges.
- The last individually selected object is the reference and does not move; every other selected object aligns to it. Marquee selection order follows object order; Layers-panel order follows panel order.
- Each alignment is a single undo/redo step and preserves the full multi-selection after undo (history now records the selection belonging to the pre-move snapshot, fixing a stale selection-snapshot collision that previously dropped multi-selections on undo after alignment).
- `T` with fewer than two objects selected keeps its existing behavior (activates the Text tool). Single-object `C/E/L/R/B` presses do not move the object.
- `P` centers the selection on the page: a single object is centered on the page; multiple objects move together so their combined bounding box is centered. When no object is selected but a guideline is selected, `P` keeps its previous behavior of centering that guideline on the page.

### Automated and browser verified (desktop Edge, 2026-12-14)
- Unit: `npm run test:snapping` — 13 passed, 0 failed (`src/utils/snapping.test.js`).
- Browser: `tests/browser/snapping-alignment.spec.js` — 16 passed (toolbar defaults, Snap Off preference memory, radius persistence, guideline/page/grid/object snapping while drawing, indicator show/hide, zoomed guideline snapping, combined-axis snapping, move snapping with no self-snap, `L/C/E/R/T/B` alignment against the reference with undo/redo, single-object no-op keys, `P` single/multi/guideline behavior, typing safety in the text editor).
- Regressions: `powerclip.spec.js` 16 passed; `phase6-text-rulers-guidelines.spec.js` desktop tests passed (including guideline drag, undo/redo and QPM persistence); `copy-paste-regression.spec.js`, `corel-toolbar-marquee.spec.js`, `image-persistence-phasec.spec.js`, `multipage-color-families.spec.js`, `qpm-export-verification.spec.js` and `ui-refinement.spec.js` — 24 passed combined; `editor.spec.js` 10 passed, 1 mobile skipped, 1 pre-existing failure at line 76 (text-edit undo via Edit menu restores the session-original text instead of the previous fill; reproduced on the pre-snapping tree during deployment verification and the snapping diff does not touch text-edit session code — classified as pre-existing test/app fragility, not a snapping regression).
- Note: the phase6 test's "Add a page" command-bar locator was stale since before snapping (the button moved to the page tabs strip, `title="Add Page"`, in an earlier UI commit); the locator was updated to the visible page-tab button without changing assertions, after which the test passes.
- `npm run build` exit 0 (only the existing >500 kB chunk warning); `npm run lint` exit 0 (pre-existing warnings only); `git diff --check` exit 0.

### Not tested / limitations
- Rotation snapping, freehand/pen/bezier point snapping, text-placement snapping, and group-edit move snapping are not implemented.
- Snap behavior on touch devices and the mobile-emulated project were not exercised for this feature (desktop Edge only); toolbar buttons remain usable via touch as standard buttons.
- Manual verification still recommended: hover each Snap toolbar icon for tooltips, drag near guidelines at several zoom levels, align three or more objects (including rotated objects and groups), and confirm `P`/`T` behavior with a selected guideline and with text editing active. No commit, push, or deploy was performed for this work.
# Bitmap tracing

- [ ] Select an image and open Trace Bitmap from the Image Docker and context menu.
- [ ] Check Outline and Centerline methods, presets, and live preview updates.
- [ ] Remove edge-connected background while preserving an enclosed counter.
- [ ] Reduce/merge colors; remove and recolor an individual region.
- [ ] Apply with Keep Original both enabled and disabled; verify native paths and group behavior.
- [ ] Undo/redo the trace; save and reopen QPM; export SVG/PDF and raster output.
- [ ] Try a large image and confirm progress, cancellation, and bounded processing.
- [ ] Trace a JPEG and an SVG; verify SVG is rasterized locally before tracing.
- [ ] Check sampled white/near-white and black backgrounds, plus transparent PNG input.
- [ ] Change a trace setting and verify the old result clears, the new preview appears, and Apply enables only for valid paths.
- [ ] Check Before/After at both slider endpoints, zoom/pan, worker error messages, and cancellation.

## Remaining Image Tracing Tasks — Completion Notes (2026-12-15)

### Task 1: Editor Undo regression (editor.spec.js:76)
- Root cause found: pre-existing, not caused by tracing or snapping changes. The Docker font `<select>` (`#font-family`) is changed in tests via Playwright `selectOption`, which does not move focus, so the text textarea never blurs and the text-edit undo session (one history entry per continuous session, ended on blur) never segments between fills — all fills collapse into one entry, so a single Undo returns the session-original placeholder text. With a real mouse click, focus moves to the select, the textarea blurs, and sessions segment correctly. This was exposed durably when the UI-refinement commit made Docker sections open by default, removing the incidental summary clicks that used to move focus.
- Resolution: test-only — explicit `editor.evaluate(el => el.blur())` after each font selection in `editor.spec.js` to model leaving the field, exactly as a real click does. Assertions unchanged; app code untouched. Test passes on desktop. (Side observation, left unchanged as out of scope: the Docker font select has no `onFocus={saveHistory}` unlike the toolbar font select, so Docker font changes alone are not independently undoable.)

### Task 2: Mobile Add Page tap + mobile tracing dialog
- Root cause: on ≤600px the editor menu bar is `position: fixed; bottom: 0` (58px + safe-area), while `.editor-workspace-footer` (page tabs + used colors) sits in normal flow at the viewport bottom underneath it, so the Add Page tab's center was hit-tested to the menu bar's "Object" summary.
- Fix (mobile-only CSS, no desktop change, no redesign): `.editor-workspace-footer { margin-bottom: calc(58px + env(safe-area-inset-bottom)); }` inside the existing `@media (max-width: 600px)` block in `src/App.css`. Verified by elementFromPoint hit-test and a real tap adding a page; covered by new test "mobile Add Page tab is tappable above the fixed bottom menu bar" in `multipage-color-families.spec.js` (mobile project only).
- Related pre-existing mobile overflow found while verifying: `.canvas-view-controls` content is wider than the mobile stage and overflowed off the left edge (left ≈ −127px). Minimal correction in the same ≤600px block: `flex-wrap: wrap; max-width: 100%; justify-content: flex-end`. The existing Codex mobile layout test in `bitmap-tracing.spec.js` now passes fully.
- Mobile tracing dialog verified: new mobile-project test opens the Trace dialog (image properties already show the Trace button on mobile), confirms the dialog fits the 390px viewport, Method control and "Preview ready" appear, Apply enables, and Cancel closes it.
- Still failing on the mobile project (pre-existing, proven by swapping in the pre-change `App.css` from backup and reproducing identically — not caused by tracing, snapping, or these mobile fixes): 8 editor tests blocked by the mobile Docker tab rail being overlapped by stage elements (`.canvas-caption` / `.canvas-view-controls` intercept tab clicks), and 3 phase6 mobile tests (touch text-tool editor focus, vertical ruler tick rendering, touch guideline placement). These need a broader mobile layout pass (docker rail vs stage stacking/placement) and were intentionally not redesigned here.

### Task 3/4: Final verification results (2026-12-15)
- Unit: `node --test src/utils/bitmapTrace.test.js` 7/7; `npm run test:snapping` 13/13; `npm run test:background` 6/6.
- Desktop browser batch (bitmap-tracing, powerclip, snapping-alignment, phase6, multipage, color-palette-5x6, ui-refinement, editor, copy-paste, corel-toolbar-marquee, image-persistence, qpm-export): 90 tests — 85 passed, 5 skipped (mobile-only tests), 0 failed after reruns. Two duration-limited tests (`qpm-export-verification` blend reopen; snapping move test) exceeded the 30s default test timeout under parallel load at different points each run and passed on isolated rerun; their per-test timeouts were raised (120s/90s) with assertions unchanged.
- Mobile browser: bitmap-tracing mobile tests 2 passed / 7 skipped; multipage mobile Add Page test passed; editor+phase6 mobile-project failures listed above are pre-existing (see Task 2).
- `npm run build` exit 0 (existing chunk-size warning only); `npm run lint` exit 0 (pre-existing warnings only); `git diff --check` exit 0.
- No commit, push, or deploy performed. Codex's completed tracing work (dialog, worker, presets, PowerClip, snapping) was preserved; changes in this session were limited to `src/App.css` (mobile-only rules), test files (`editor.spec.js`, `multipage-color-families.spec.js`, `bitmap-tracing.spec.js`, `qpm-export-verification.spec.js`, `snapping-alignment.spec.js`), and this checklist. Pre-session timestamped backup: `.backups/remaining-trace-tasks-20261215-124722`.

## Vector Editability, Sliders, and Typography Refinement (2026-12-15)

### Task 1: Traced output is now fully palette-editable
- Root cause: traced regions were already native `shape/custom` path objects inside a group, and `applyPaletteColor` already recursed into groups — but the palette's `canApply` gate only inspected top-level selected objects (`shape`/`text`). A trace group is type `group`, so every swatch and the custom-color input were `disabled` whenever a trace group (or any group) was selected, making colors appear unchangeable. The same gate also failed for children selected in group-edit mode (`selectedObjects` is top-level only).
- Fix (`src/App.jsx`): palette applicability now resolves the selection at any depth (`paletteApplicableObject` recurses into group descendants, `paletteResolvedSelection` also matches nested child ids from group-edit), and the displayed current color/no-paint state derives from the first applicable descendant. Both the palette and the shade flyout use the shared `paletteCanApply`.
- Verified end-to-end (new test "outline traced paths are native editable vectors recolorable via the palette"): group fill recolor to Yellow, undo/redo, right-click outline recolor to Blue, individual child recolor inside group-edit (only that child changes), ungroup + single-child recolor to Green, QPM save/reopen preserving native paths and colors, selected-vector SVG export containing `<path>` with the recolored fill and no `<image>`, and deleting one component leaving the rest intact. Centerline test verifies open paths keep `fill="none"`, outline-target palette recolor works on the group, and stroke width remains editable in the context toolbar. A no-keep-original test verifies vectors stay editable with no bitmap present. The original bitmap (when kept) is inserted beneath the group and no longer blocks selection/editing.
- Related pre-existing palette bug fixed along the way: the compact palette inside the Vector menu was crushed by `flex: 1; min-height: 0` inside the scrolling menu panel, overlapping the vector tool row so the Outline/Fill toggle was unclickable (hit-test proved the Multi-select button covered it). `.qadri-color-palette.is-compact` now sets `flex: none`.
- PDF note: unchanged — PDF still uses the existing rasterized export pipeline; traced paths are vector in the editor, QPM, and SVG export ("Export selected vector as editable SVG").

### Task 2: Slim global sliders
- Centralized in `src/App.css` right after `body`: all `input[type="range"]` now use `appearance: none` with a 4px rounded track (`#d7e0d7`), a 14px thumb (theme green `#2e7d5b` with white border/shadow, darker on hover/active, grab/grabbing cursors), Firefox `::-moz-range-*` equivalents, visible focus ring, and disabled opacity. The input box stays 22px tall (28px in text sections) so the interaction target remains easy to grab; only the visual track/thumb are slim. The Trace dialog keeps its gold accent via `--range-fill: #a6813e` override. Verified by screenshot pixel scan (exactly 4 track rows; thumb fill run within the 14px thumb) plus slider value/ preview-regeneration checks in the trace dialog test.

### Task 3: Slightly smaller editor typography
- Controlled, editor-scoped changes only (no global px rewrite): `.editor-page` now sets `font-size: 13px`, which cascades to all `font: inherit` controls that previously rendered at the browser-default 16px (command/context toolbars, many panel inputs and buttons), while explicit sizes are untouched. A few oversized explicit headings were reduced slightly: properties panel h2 17→15px, Docker panel header h2 14→13px, Page Setup dialog h2 20/18/17→17/16/15px, stage heading h1 18→16px (wide layouts), top-menu summary label span 15→13px, Trace dialog title 20→17px. Hierarchy is preserved (headings remain larger than labels). Canvas artwork text uses object font sizes and is unaffected; Arabic/Urdu rendering, the compact 19px palette swatches, and button/menu fit were verified (new typography test in `ui-refinement.spec.js`: editor base 13px, panel heading reduced, swatches still 19px, menu summary labels not clipped). Mobile layout was not redesigned (base size applies there too but all mobile tests still pass).

### Verification (2026-12-15)
- Unit: bitmapTrace + colorPalette 10/10, snapping 13/13, backgroundRemoval 6/6.
- Desktop browser: bitmap-tracing (11 passed incl. 4 new editability/slider tests, 2 mobile skipped), color-palette-5x6 and ui-refinement (incl. new typography test) passed; regression batch powerclip/snapping/phase6/multipage/editor/copy-paste/marquee/image-persistence/qpm-export: 67 passed, 3 skipped, 0 failed.
- Mobile browser: bitmap-tracing mobile tests 2 passed; multipage mobile Add Page test passed.
- `npm run build` exit 0 (existing chunk warning); `npm run lint` exit 0 (existing warnings); `git diff --check` exit 0.
- Backup before edits: `.backups/vector-edit-sliders-type-20261215-142514`. No commit, push, or deploy performed.

## CorelDRAW-Style Editing Upgrade (2026-12-15)

### Implemented and tested
- **Ctrl+Q Convert to Curves** (also in text/shape right-click menus): shapes already converted via `convertPrimitiveToCurves`; text now converts by rendering the exact shaped text (browser shaping, so Urdu Nastaliq/Arabic joining is preserved) at high resolution and tracing its glyph silhouettes into native editable custom-vector paths with the existing potrace tracer. Fill color, opacity, rotation, flip, and pivot are preserved; text stroke is baked into the silhouette; gradient/image text fills collapse to the base fill color (documented limitation below). Undo/redo cover the conversion.
- **Shape Tool node editing**: double-clicking anywhere on a custom/curves outline with the Shape/Node tool inserts a node at that exact point using De Casteljau subdivision (`insertNodeAtT` in `src/utils/vectorGeometry.js`, unit-tested for exact curve preservation). Existing node move/delete/handle editing, smooth/symmetrical/cusp types, and the Add Node button remain.
- **Ctrl+K Break Apart** (also in menus): dispatch order keeps existing behaviors (live Contour → Contour break, live Blend → Blend break, compound vector → vector break). Text: first press separates lines into independent text objects at their original positions; second press on a single Latin line separates grapheme characters into independent text objects; for Arabic/Urdu (RTL) lines the second press converts to curves and breaks into connected glyph components so shaping is never broken into isolated letterforms.
- **Context menus** (right-click, selection-preserving): right-clicking an already-selected object keeps multi-selection; clicking an unselected object selects it first; menu is clamped to the viewport and closes on outside click/Escape. Items by type: text (Edit Text, Convert to Curves, Break Apart, Copy/Cut/Duplicate/Delete/Lock), shape (Convert to Curves for primitives, Break Apart for compounds, common ops), image (PowerClip Inside, Edit/Remove PowerClip, Trace, common ops), group (Ungroup, common ops), multi-selection (Group, 6 Align ops, Copy/Cut/Duplicate/Delete/Paste when clipboard ready/Lock). Paste appears only when the clipboard holds objects.
- **Clipboard shortcuts**: Ctrl+C/X/V existed; added Ctrl+D Duplicate (plain; Shift+Ctrl+D still toggles the Docker) and plain Ctrl+U Ungroup (Ctrl+Shift+G also ungroups, Ctrl+G groups). Right-click menu actions use the same underlying functions. Paste keeps the existing copy-paste behavior (same position, new ids, PowerClip remapping).
- **Cursor-anchored zoom**: wheel zoom now tracks zoom in a ref updated synchronously per event (`applyCanvasZoom`), so rapid consecutive wheel events no longer compute anchors from a stale zoom; pinch already used a ref. Measured rapid-burst drift ≈2px at ~3.7× zoom in the automated test (browser wheel-coordinate quantization), versus tens of pixels of accumulated error from the stale-closure behavior.
- **Performance**: CDP profile during a 20-object drag showed ~87% of time in React dev-mode JSX creation (full monolith re-render per pointer move) under the Vite dev server; the same drag measures ~145 fps against the production build. Targeted fixes: pointer-move handling for drags/node edits is rAF-coalesced (latest point wins, flushed on pointer-up), and the project snapshot JSON is now computed in a debounced effect instead of during every render/move. No rendering quality was reduced and no timeouts were increased.

### Known limitations
- Text-to-curves outlines are traced from the browser-rendered glyphs (shaping/ligatures preserved exactly as displayed), not extracted from raw font outlines; very small text or heavy text effects (shadow/glow/inner shadow) are not baked into the curves (shadow/glow dropped).
- Text inside groups: Convert/Break Apart ask to ungroup first (positions are canvas-space).
- Break Apart character level for RTL produces glyph-component vectors (letters + separate dot components may be separate objects), matching Corel's curves-break behavior rather than editable text characters.
- Dev-server drag fps remains limited by full-tree re-renders in development mode; production build drags at display rate.

### Verification (2026-12-15)
- Unit: vectorGeometry 34/34 (incl. 3 new subdivision/nearest-point tests), textBreakApart 5/5 (new), snapping 13/13, bitmapTrace+colorPalette+objectGeometry passed, backgroundRemoval passed.
- New browser suite `tests/browser/corel-editing.spec.js`: 11/11 passed (Ctrl+Q Latin + Urdu, rectangle dblclick insert + node drag, Ctrl+K lines→chars, Ctrl+K Urdu glyph vectors, text/shape menus, multi-select group/ungroup menu, image menu, clipboard shortcuts, zoom anchor drift ≈2.1px, drag responsiveness).
- Regressions: contour/blend/vector-tools/zoom-ruler/snapping/phase6 batch 72 passed + 2 skipped; powerclip/multipage/editor/copy-paste/marquee/image-persistence/qpm-export batch 48 passed + 2 skipped; bitmap-tracing/color-palette/ui-refinement 23 passed + 2 skipped; mobile bitmap-tracing+multipage 3 passed + 14 skipped (desktop-only tests).
- `npm run build` exit 0; `npm run lint` exit 0 (existing warnings); `git diff --check` exit 0.
- Backup before edits: `.backups/corel-upgrade-20261215-190309`. No commit, push, or deploy performed.
# Editor refinement follow-up (2026-12-15)

## Zoom and cursor anchoring
- [ ] Wheel zoom in/out at the page center, near each page edge, and over an object.
- [ ] Repeat rapid bursts and alternating wheel directions; verify the same document point remains under the pointer through the animation.
- [ ] Measure anchor drift in the desktop browser; current regression check reports about 2 px per axis (target under 1 px is not yet met).
- [ ] Pan after zoom, then zoom again; verify workspace guidelines remain aligned.

## Pasteboard snapping and guidelines
- [ ] Place vertical and horizontal guides on the pasteboard, including left, right, above, and below the page.
- [ ] Verify horizontal guides span the visible workspace width and vertical guides span its height.
- [ ] With Snap to Guidelines enabled, hover within tolerance before mouse-down and verify the highlight and marker appear.
- [ ] Draw a rectangle, ellipse, and polygon from a pasteboard guide; verify each starts at the previewed document coordinate.
- [ ] Repeat at low and high zoom and after panning; check line sharpness and snap alignment.
- [ ] Open Snap options, independently toggle each mode, click outside to close, and verify settings persist.
- [ ] Verify only one permanent Snap toolbar control and one Import/Export pair are visible.

## Import and conversion limitations
- [ ] Import SVG, PNG, JPG, and JPEG, including multiple files; verify existing artwork remains and each import can be undone.
- [ ] Select EPS and verify the explicit unsupported-format message (EPS conversion is not enabled pending Ghostscript license decision).
- [ ] Convert long Nastaliq, Arabic, diacritic-heavy, multiline, and mixed-script text; compare before/after pixels at close zoom.

## Resume verification — zoom/ruler + SVG (2026-12-15, KiloCode)
- Passed: zoom-ruler-regression 8/8 (25/100/400/800/1200/1500/2000% rulers + 2000% cap). Single settled wheel drift ~0.15–0.20px; rapid burst drift x=7.8px at 2000% cap (sub-fitted-pixel), y=0.13px.
- Passed: new svg-import-export.spec.js 2/2 — representative SVG import (fills/dims/position), group vector export, valid XML re-import; EPS explicitly unsupported with clear message, nothing imported.
- Passed: snapping-alignment + phase6 guidelines 20 passed, 1 skipped. Unit: vector/svgImport/textbreak/snapping exit 0. Build exit 0; git diff --check exit 0 (checklist EOF has no extra blank line — verified by byte inspection, no change made).
- Fix this session: Export selected vector as editable SVG now works for imported-SVG groups (button + grouped export); backup .backups/svg-export-fix-20261215-224727. No commit/push/deploy.
