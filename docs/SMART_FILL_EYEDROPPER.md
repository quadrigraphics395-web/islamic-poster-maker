# Smart Fill, Eyedropper, and Interactive Fill

## Implemented and verified

### Eyedropper

- Color sampling on the page reads the rendered page pixel. Pasteboard sampling resolves the topmost supported vector or text object and samples its solid fill, outline, or interpolated editable gradient stop color.
- Applying a sampled color uses document geometry to find the topmost intended object. Fill targets use the object interior, including shapes whose fill is currently disabled. Outline targets require a hit on the visible stroke in screen space. Repeated applications remain in the active tool.
- Color changes use functional object-state updates and create history only when an object changes. Group descendants are updated recursively.
- Verified in Edge: rendered fill application to different interior points, repeated application, Fill/Outline separation, source preservation, zoom/pan hit testing, and sampling a pasteboard vector then applying to a page object.

### Interactive Fill

- With Interactive Fill active, dragging on a text/vector object creates a linear gradient using the drag's document-space start, end, direction, and length. The overlay provides start/end and stop handles; stop selection and property-bar color edits update the rendered gradient. Length, angle, reverse, type, stop offset/opacity, and midpoint controls are connected to the editable object model where shown.
- Double-clicking the gradient axis or midpoint inserts an interpolated stop. Double-clicking an intermediate stop removes it; endpoint stops remain protected. Single-click selects a stop. The workspace capture handler yields to overlay controls so their pointer handlers receive the event.
- Verified in Edge: drag-created gradient, handle and stop movement, undo of a handle drag, stop color editing, midpoint adjustment, double-click add/remove, protected endpoints, elliptical radial SVG geometry, linear SVG gradient markup, and the `G` activation shortcut.

### Smart Fill

- The geometry utility flattens supported vector boundaries into page-coordinate segments, splits crossings and partially shared collinear edges, constructs a half-edge arrangement, and extracts bounded faces. Shared arrangement vertices/edges provide common coordinates to neighboring faces. Preview and commit resolve the same face; successful fills create independent editable vectors.
- Arrangement work is memoized for the active Smart Fill tool; pointer movement then performs point-in-face lookup.
- Verified in Edge: line-divided and nested regions, coincident and partially shared edges, gap tolerance, overlapping rectangles, rectangle/circle intersection, rotated rectangles, pasteboard placement, repeated regions, preview/commit match, source preservation, and undo/redo.
- Smart Fill results are created fill-only by default (no auto-added outline), so the generated shape occupies exactly the region enclosed by the source edges; an outline remains available through the Smart Fill options when wanted. This removes the prior visible size inflation caused by a default 2px stroke extending past the exact path.
- A tight analytic regression suite (`Smart Fill — exact geometry regression`) checks seven cases (overlap, differing dimensions, offset positions, rotated sources, multiple independent regions, preview-vs-commit, and undo/redo) by comparing committed path vertices to an exact Sutherland–Hodgman intersection computed from the live source corners, with no grid sampling.

## Test results

- `npx.cmd playwright test tests/browser/interactive-fill.spec.js tests/browser/smart-fill.spec.js tests/browser/eyedropper-tools.spec.js --project=desktop-edge --workers=1` — **62 passed** (9 Eyedropper, 18 Interactive Fill, 35 Smart Fill).
- `npm.cmd run build` — passed. Existing Vite warnings remain for `lcms-wasm` browser externalization, `new URL("./", import.meta.url)`, and a chunk over 500 kB.
- `npm.cmd run lint` — exit 0 with existing warnings.
- `git diff --check` — clean; only pre-existing LF/CRLF `autocrlf` warnings remain, with no whitespace errors.

## Implemented but not fully verified

- Smart Fill geometry supports flattened paths and mixed line/curve boundaries through the existing vector geometry conversion. UI tests do not yet cover every requested combination, including three-way rectangle intersections, multiple arbitrary polygons, irregular Bézier paths, and adjacent faces inspected at very high zoom for pixel cracks.
- Eyedropper geometry includes transforms and pasteboard positions. Browser coverage does not yet exercise rotated/scaled targets, no-fill targets, five consecutive targets, or undo/redo after multiple color applications.
- QPM persistence stores object properties, including gradient fields, through the existing project object serialization. This run did not perform a save/reopen or recovery round trip for the new gradient geometry.

## Known rendering and sampling limits

- Page sampling reads the rendered page output. Pasteboard sampling uses the topmost object's editable paint data; it does not reconstruct arbitrary composited pixels, raster-image pixels, effects, or transparency blends outside the page.
- Gradient Eyedropper copies editable gradient settings from supported vector/text objects. Sampling an arbitrary gradient pixel on the page yields a solid color.
- Linear gradients use the drawn endpoints in SVG and canvas output for vector shapes. Elliptical gradients use SVG ellipse transforms, while canvas export currently treats radial gradients as circular. Rectangular gradients use the app's existing linear-style approximation; conical output depends on browser canvas/SVG gradient support. Text CSS rendering also uses the existing angle-based gradient path, so drawn endpoint geometry is not verified for text.
- SVG linear-gradient output was browser-tested. PDF export, save/open, recovery, copy/paste, and matching appearance across every gradient type were not exercised in this run.
- Curves use the existing flattening tolerance. Very complex arrangements can hit configured segment/intersection limits and return no face. Text hit testing may use layout bounds where glyph geometry is unavailable; glyph counters are not modeled as separate holes.

## Shortcuts

- `G` activates Interactive Fill on the current selection. No shortcut was added for Eyedropper or Smart Fill.
