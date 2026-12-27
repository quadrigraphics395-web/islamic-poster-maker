# Top Menu System — Implementation & Test Status

Baseline release: `1106a4e`. This document tracks every top-level menu command, its
implementation status, keyboard shortcut, required selection state, and test status.

## Menu interaction model

- Each top-level button is a native `<details>` element controlled by React state
  (`openEditorMenuId`). Clicking the summary opens/closes its menu; clicking another
  button switches; clicking outside or pressing `Escape` closes.
- Menus render in fixed viewport overlays positioned from the active trigger measured rectangle. Every panel starts 8 CSS pixels below its trigger and is clamped to an 8 pixel inset at both horizontal edges. Resize, visual viewport changes, and scrolling refresh the measured position. Panels remain internally scrollable and never flip above the trigger.
- Mobile keeps the existing six-button row (File, Object, Edit, Arrange, Vector, View).
  Text / Effects / Help are `editor-menu-desktop-only`.

## File (`editor-menu-project`)

| Command | Action / handler | Status |
|---|---|---|
| New Project / New Document | `createNewProject` (confirms unsaved via `confirmProjectReplacement`) | Implemented |
| Save / Save As | `saveProjectFile` / `saveProjectAs` | Implemented |
| Open Project / Open Document | `openProjectFile` / file picker | Implemented |
| Import Image / SVG | `artworkImportRef` file picker → `importArtworkFiles` | Implemented |
| Export PNG / JPG / SVG / PDF | `openExport("png" | "jpg" | "svg" | "pdf")` | Implemented |
| Document Properties / Page Setup | `setDocumentSizeOpen(true)` | Implemented |
| Background color | `background` color input → `setBackground` + solid mode | Implemented (moved from View) |
| Clear / Reset Poster | `resetPoster` | Implemented (moved from View) |
| Close Document | `closeDocument` (confirms unsaved, exits editor) | Implemented |
| Save to Browser Library / My Projects / Add Page / Pages | existing browser-library + page actions | Implemented |

## Edit (`editor-menu-edit`)

| Command | Action / handler | Status |
|---|---|---|
| Undo / Redo | `undo` / `redo` (history stacks) | Implemented |
| Cut / Copy / Paste | `cutSelected` / `copySelected` / `pasteObjects` (clipboard) | Implemented |
| Select All | `selectAllObjects` | Implemented |
| Duplicate Selected | `duplicateSelected` | Implemented |
| Delete Selected | `deleteSelectedObjects` | Implemented |
| Deselect All | `deselectAll` → `selectObject(null)` | Implemented (new) |

Disabled when no eligible selection/clipboard/history.

## View (`editor-menu-more`)

| Command | Action / handler | Status |
|---|---|---|
| Zoom In / Zoom Out / Zoom to 100% | `changeCanvasZoom` / `zoomCanvasToActualSize` | Implemented |
| Fit Selection / Fit Drawing / Fit Workspace | `fitSelectionInView` / `fitDrawingInView` / `fitWorkspaceInView` | Implemented |
| Full Screen | `toggleFullscreen` (Fullscreen API) | Implemented |
| Place Horizontal / Vertical Guideline… | `placeGuidelineFromViewMenu` | Implemented |
| Delete Selected Guideline / Clear All Guidelines | `deleteSelectedGuideline` / `clearGuidelines` | Implemented |
| Grid snapping toggle | `snapGridEnabled` | Implemented |
| Snap to Objects / Snap to Guidelines | `setSnapSettings` (objects/guidelines) | Implemented |

Page Setup, Flower Gallery, Open Vector Drawing Tools, Arrange & Layers, Selected Object
Properties, Background color, and Clear / Reset Poster were previously miscatalogued in
View; they now live in File, Object, Vector, and Arrange respectively.

## Object (`editor-menu-add`)

Add/creation commands: Text Tool, Add Text, Upload Image / Replace Image, Import Editable
SVG, Add Shape, Custom Shape (Pen), Background Image, and Flower Gallery (mobile-only).

Object operations (same menu): Duplicate Selected, Delete Selected, Group, Ungroup,
Lock Selected / Unlock Selected, Convert to Curves (single text or primitive shape),
Selected Object Properties, and Flower Gallery.

## Arrange (`editor-menu-arrange`)

Layers list, Group / Ungroup, Bring Forward / Send Backward, Bring to Front / Send to Back,
Lock/Unlock, Position X/Y, text alignment, and the alignment row.

Alignment uses a shared dispatcher (`applyAlignment`): a single selection uses page-bound
`alignSelectedObject`, while a multi-selection uses bounds-based
`alignSelectionOnShortcut`. Multi-center has an explicit center-to-center branch so Align
Center equalizes all selected centers. Row commands: Align Left/Center/Right/Top/Bottom,
Center on Page, Flip H / Flip V, Rotate 90° / Rotate -90°.

On screens ≤600px a mobile arrow grid (←→↑↓, Center, Page Center) is shown alongside the
row; it is hidden on desktop. Distribute is not exposed as a dedicated row (no separate
distribution handler in this build).

## Vector (`editor-menu-vector`)

Tools (Select/Multi/Freehand/Bézier/Pen/Shape-Node/primitives/Contour/Blend/Envelope/Knife),
fill/stroke controls, Convert to Curves, Group/Ungroup, Edit group contents, Weld/Trim/
Intersect/Combine, Break Apart, Release/Expand contour, Export SVG, node editing
(Add/Delete/Select all, Cusp/Smooth/Symmetrical, straight/curve), Blend controls,
Smart Fill / Interactive Fill controls, Remove.

## Text (`editor-menu-text`)

When no text is selected: Add Text Object. When a text object is selected: font family,
font size, Bold / Italic, direction (auto/LTR/RTL), alignment (left/center/right), line
spacing, letter spacing, text color, and Convert to Curves. Preserves Urdu/Arabic/Nastaliq
and RTL. Underline is intentionally not exposed: the object model has no underline field
(it is only mentioned in help text), so a control would be non-functional.

## Effects (`editor-menu-effects`)

Open Effect Settings, image filter presets, Background Remover (image), and
Shadow/Glow/Stroke toggles (text). Full controls in the Properties panel.

## Help (`editor-menu-help`)

| Command | Action | Status |
|---|---|---|
| User Guide | opens in-app Help → User Guide section | Implemented (new) |
| Keyboard Shortcuts | opens in-app Help → shortcuts | Implemented (new) |
| Tool Reference | opens in-app Help → tools | Implemented (new) |
| Feature Documentation | opens in-app Help → guide | Implemented (new) |
| About Qadri Poster Maker | opens in-app Help → about | Implemented (new) |

## Keyboard shortcuts

Existing (preserved): Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Ctrl/Cmd+C/X/V/A clipboard,
Ctrl/Cmd+D duplicate, Ctrl/Cmd+G group, Ctrl/Cmd+K break apart, Ctrl/Cmd+Q convert to
curves, Delete/Backspace delete, +/- zoom, 0 fit page, 1 actual size,
Ctrl/Cmd+Shift+F fit selection, Ctrl/Cmd+Shift+A fit drawing, Ctrl/Cmd+Shift+D toggle
docker, Esc cancel/close.

New (this change, verified non-conflicting): Ctrl+O Open Project,
Ctrl+Shift+H Help (shortcuts).

## Tests

`tests/browser/menu-responsiveness.spec.js` (8 tests, project-aware) adds the desktop
width matrix (1440/1024/900/800) that fails if any panel leaves the viewport, is clipped,
or has its first enabled command covered by the menu bar, plus the six-menu mobile audit
(fixed popover, in viewport, uncovered enabled command), switching/outside-click/Escape,
and mobile Edit/Arrange/Object commands (Deselect All, Align left via the arrow grid,
Duplicate Selected).

`tests/browser/menu-system.spec.js` runs on both projects: desktop-edge has 9 tests;
mobile-edge-emulated runs the 5 shared tests and skips the 4 desktop-only ones (all nine
menus, outside/Escape with Help, Help dialog, desktop palette rail).

`tests/browser/mobile-menu-palette.spec.js` (mobile-edge-emulated, 3 tests) cover:
all nine menus open/switch/close (active, outside, Escape), File import/export/setup,
Edit Deselect All, View zoom/fit/snap/fullscreen, Help dialog content, the new
shortcuts, and permanent palette visibility across rectangle/text/image selection on
desktop and mobile (including no overlap with workspace/page tabs).

`tests/browser/menu-arrange.spec.js` covers the menu placement audit (View no longer
contains misplacements; File/Object/Vector/Arrange expose the moved and new commands),
desktop single Align Left, multi Select-All + Align Center, and Rotate 90°, and the mobile
Arrange arrow grid (visible on mobile, hidden on desktop).

Previous verification before measured trigger positioning: menu-responsiveness 5 passed / 3 project-skips
(desktop 1440/1024/900/800 matrix plus the six-menu mobile audit all green; the mobile
test also asserts `position: fixed`, in-viewport, and uncovered first command),
menu-system 14 passed / 4 skips, menu-arrange 4 passed / 4 skips (project-skipped),
mobile-menu-palette 3/3 mobile, guideline-coverage 4/4,
zoom-ruler-regression 8/8, corel-editing 12/12 desktop. `npm run build` passes; oxlint
reports no new errors (only pre-existing warnings).

## Not exposed (no safe implementation in this build)

- Distribute Horizontally / Vertically as dedicated Arrange rows (distribution handlers
  are not present as separate commands; not faked).
- Rulers / Grid / Guidelines visibility toggles as on-off rows (rulers and guidelines
  are always rendered; no show/hide state exists). Snap toggles and guideline
  placement/clear are provided instead.
- Full Screen is implemented via the Fullscreen API; Page Borders, Open Recent, and
  Find & Replace have no existing implementation and are intentionally not added.

## Responsive menu panel positioning

Each open top menu is measured from its own rendered trigger. The panel is fixed to the viewport, begins 8 CSS pixels below the trigger, and is clamped horizontally to an 8 pixel viewport inset. The app recomputes its position after viewport resize, visual viewport resize, and scrolling. This prevents the trigger row from overlapping menu options and avoids dependence on CSS anchor positioning or a trigger z-index override. Long panels use internal vertical scrolling within the available viewport height. Desktop, narrow desktop, and mobile use the same measured placement rule.