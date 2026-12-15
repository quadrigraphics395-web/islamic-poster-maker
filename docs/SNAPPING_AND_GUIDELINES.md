# Snapping and Workspace Guidelines

The main command bar has one **Snap** popover. Its checkboxes independently control object, guideline, page, and grid snapping; Snap Off suspends the saved modes. Snap distance is measured in screen pixels.

Guideline coordinates are stored in document pixels relative to the page. The workspace is five page widths/heights across, so positions may be negative or greater than the page dimension. Horizontal guides render across the workspace width and vertical guides across its height. Guides remain vector DOM lines while the page and workspace are zoomed.

For rectangle, ellipse, and polygon drawing, hover and pointer-down call the same snap calculation. Hover feedback appears before the click when the pointer is within the configured radius. Pasteboard guideline targets are included even when their page-percent coordinate is outside 0–100. Existing object snap points use the object's page-percent geometry, including coordinates beyond the page.

## Verification status and limits

- Utility coverage includes guideline targets outside page bounds.
- Browser coverage includes a pasteboard vertical guideline, hover feedback, and starting a rectangle on it.
- The snap feedback overlay is React state and can cause an editor render as the preview target changes; a dedicated profiling pass for hover at scale is still required.
- Crispness and alignment should be checked at low/high zoom and after pan. Freehand, pen/bezier points, text placement, rotation, and group-edit movement do not currently use this drawing snap path.
