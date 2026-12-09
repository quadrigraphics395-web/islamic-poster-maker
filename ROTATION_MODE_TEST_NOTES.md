# Rotation Mode: Corner Arrows and Custom Pivot

## Implemented behavior

- Select an object, then click it again to enter Rotation Mode. The object remains selected and resize nodes are replaced by four curved rotation arrows.
- Drag any corner arrow to rotate the object around the red crosshair Center of Rotation.
- Drag the crosshair inside or outside the object to set a custom pivot. The pivot remains fixed while rotating.
- Pivot coordinates remain object-relative percentages and may extend outside 0–100%. Documents without pivot fields use the existing 50%, 50% default.
- Pivot and rotation gestures each save one history snapshot at gesture start. Use Undo/Redo after release to verify.

## Browser tested

- See `tests/browser/rotation.spec.js` for rotation-mode visibility, pivot visibility, angle feedback, and PNG export coverage.
- Previous run: desktop 6 passed and 1 failed; mobile emulation 7 failed or timed out. The desktop failure was the known multi-selection case. The run was interrupted before detailed failure output was saved; these results are not a clean pass.

## Manually verified by the user

- Object rotation works.
- The custom pivot can be moved.
- The object rotates around the moved pivot.

Zoom/pan, outside-page coordinates, Undo/Redo, QPM persistence, Copy/Paste, and the complete PNG/JPG/PDF/SVG export matrix have not been separately verified in this task.

## Shortcut

- No rotation keyboard shortcut is added; the existing second-click activation is retained.
