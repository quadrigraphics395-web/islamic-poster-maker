# Resize Engine and Visual Quality Audit

## Outcome

The reported resize problem was reproduced in a real browser at the supplied 34% zoom/layout, fixed, and verified with rendered geometry and pointer interactions. The fix preserves the existing document/object model and the previously completed resize and marquee-selection work.

No commit, push, or deployment was performed. Pre-existing worktree changes and backups were preserved.

## Screenshot reproduction and root causes

The supplied screenshot (`C:\Users\quadr\OneDrive\Pictures\Screenshots\Screenshot 2026-12-03 161753.png`, 1533 x 768) showed the rectangle at approximately x=742–785 and y=385–428. Its top and bottom resize-handle centers were around y=352 and y=460, leaving roughly 32–33 screen pixels between the visible artwork and those handles. The side-handle centers were within roughly 3–4 pixels horizontally.

The layout was reproduced in Microsoft Edge at 1533 x 768 and 34% zoom with a tall rectangle selected. Two independent defects were measured:

1. **Visible artwork did not fill its resize box.** Before the CSS correction, the vector SVG measured 32.78 x 32.78 px while its selected-object wrapper measured 32.78 x 72.64 px. The top and bottom handle centers were each about 19.9 px from the actual artwork edge. Side-edge resizing also changed the wrapper but not the visible vector's corresponding dimension.
2. **Resize geometry doubled pointer travel.** After correcting the visible artwork bounds, a 12 px drag of a middle handle moved the active edge 23.73–24.13 px. A new browser assertion measured 12.31 px between the pointer target and the active handle before the geometry correction.

The first root cause was the vector content retaining its intrinsic square size inside an auto-sized grid item. Vector content now fills and can shrink to the object bounds. The second root cause was initializing the local resize pointer at half the object dimensions even though the drag begins at the active edge and the opposite edge is the anchor. The geometry helper now uses the full extents; middle-edge handles also scale only their corresponding axis.

## Implemented corrections

- Added vector-specific content sizing so visible vector artwork and its selection/resize bounds coincide.
- Corrected `resizeObjectFromCorner` pointer-to-edge geometry, preserving the opposite anchor, rotation, corner resizing, proportional locking, and minimum size behavior.
- Updated focused geometry tests to begin at actual active-handle positions and assert pointer-aligned results and axis-only middle-edge changes.
- Added rendered-browser regressions that compare visible-art bounds with all eight handle centers and drag each middle and corner handle independently.

## Visual measurements and browser evidence

- At 34% zoom, prior post-CSS browser measurements found a maximum handle-center-to-art-edge error of 0.0067 px; at approximately 51% it was 0.0098 px, at approximately 99% it was 0.027 px, and after panning at 34% it was 0.0066 px.
- The final browser tests pass with a 1.5 px tolerance for active-handle-to-pointer alignment, opposite-handle anchoring, and unchanged middle-edge dimensions. The same interactions pass in desktop Edge and mobile Edge emulation.
- The new visual tests cover 34%, 50%, and 100% zoom, a panned workspace, all eight handle alignments, each of the four side handles, and each corner.
- Existing screenshots are preserved in `.backups/resize-visual-audit-20261203-164416/`:
  - Before the visible-art sizing fix: `repro-before-34.png`
  - After the sizing fix: `repro-after-34.png`, `repro-after-34-panned.png`, `repro-after-51.png`, and `repro-after-99.png`
  - CSS sizing probe: `css-probe-after-34.png`

## Validation

| Command/check | Result |
| --- | --- |
| `npm run test:geometry` | Passed: 6 tests, including pointer-position, rotated-corner, aspect-lock, minimum-size, and middle-edge coverage. |
| `npx playwright test tests/browser/resize-visible-geometry.spec.js --reporter=list --workers=2` | Passed: 6 tests across desktop and mobile-emulated projects. |
| Combined resize and interaction browser suites with `--workers=2` | Passed: 25 tests; 9 skipped by project selection. |
| Transformed resize test, isolated with one worker | Passed. |
| Initial combined run with 6 workers | One test exceeded the 30-second timeout under parallel load; the same test passed isolated and the full combined run passed with 2 workers. |
| `npm run build` | Passed. Vite emitted the existing advisory for the 603.50 kB minified JavaScript chunk. |
| `npm run lint` | Exit code 0; existing/in-tree lint warnings remain. |
| `git diff --check` | Passed; Git emitted line-ending conversion advisories for existing modified files. |

## Backups and final status

- Pre-implementation visual/source backup: `.backups/resize-visual-audit-20261203-164416/`
- Geometry and test backup before pointer-mapping refinement: `.backups/resize-visual-pointer-audit-20261203-164901/`
- The supplied screenshot was inspected in place and not modified.

| Status | Finding |
| --- | --- |
| **Verified fixed** | Artwork/handle visual mismatch and pointer overshoot; side handles remain axis-specific and opposite handles remain anchored. |
| **Verified not reproducible** | Not applicable; both reported defects were reproduced. |
| **Still unresolved** | None identified in the tested resize scenarios. |

The full workspace test surface was not rerun. Existing lint warnings and the bundle-size advisory are unrelated to this resize correction.
