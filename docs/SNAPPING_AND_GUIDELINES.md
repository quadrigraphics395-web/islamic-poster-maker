# Snapping and Workspace Guidelines

The main command bar has one **Snap** popover. Its checkboxes independently control object, guideline, page, and grid snapping; Snap Off suspends the saved modes. Snap distance is measured in screen pixels.

Guideline coordinates are stored in document pixels relative to the page. The workspace is five page widths/heights across, so positions may be negative or greater than the page dimension.

## Guideline rendering architecture

Workspace guidelines render as a screen-space overlay (`.workspace-guideline-layer`) positioned absolutely over the canvas wrap. Each guideline is split into viewport-pixel segments that run from one viewport edge to the other, split around the page where the guide crosses it. Out-of-page guides render as a single full-width (horizontal) or full-height (vertical) segment.

Because every guideline coordinate is computed in viewport pixels and the layer is outside the zoom-scaled canvas transform:

- Guidelines span the complete visible workspace at every zoom and pan position — page, pasteboard, and any visible area.
- Guidelines do not disappear when zooming in or out.
- Guideline stroke thickness stays constant at ~1px screen space (the `.workspace-guideline-line` uses a 1px stroke with `transform: translateY(-50%)` / `translateX(-50%)` and `scaleY(var(--inverse-canvas-zoom, 1))` = identity), so lines stay crisp at 25%, 50%, 100%, 200%, and every supported zoom level.
- No rasterization, blur, or CSS filter is applied to guidelines.

Page guidelines (`.page-guideline-layer`) render inside the page as percentage-spanning lines and are unaffected by workspace zoom.

## Verification status and limits

- Utility coverage includes guideline targets outside page bounds.
- Browser coverage includes a pasteboard vertical guideline, hover feedback, and starting a rectangle on it.
- `tests/browser/guideline-coverage.spec.js` verifies guidelines are visible and ~1px sharp at 25%, 50%, and 100% zoom, and remain visible after fit-workspace and pan.
- The snap feedback overlay is React state and can cause an editor render as the preview target changes; a dedicated profiling pass for hover at scale is still required.
- Crispness and alignment should be checked at low/high zoom and after pan. Freehand, pen/bezier points, text placement, rotation, and group-edit movement do not currently use this drawing snap path.
