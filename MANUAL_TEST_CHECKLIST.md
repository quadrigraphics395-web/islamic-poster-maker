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
