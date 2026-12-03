# Qadri Poster Maker — Phase 4 Task 1 Report

## Result

Implemented a pasteboard around the existing A4 editor without introducing a second object collection or changing the QPM format or normal export behavior.

## Architecture

- The existing page-relative percentage coordinates remain canonical. Values below 0% and above 100% represent objects outside the A4 page and are not clipped during coordinate conversion or QPM serialization.
- A centered workspace plane uses `WORKSPACE_EXTENT = 5`; the A4 page is inset within it. Existing objects render in the same canvas and continue using the existing selection, editing, and drawing paths.
- Workspace-aware fit, pan bounds, zoom anchoring, and selection fitting use the expanded dimensions. The transform remains on `.poster-canvas` to preserve existing resize and zoom behavior.
- The pasteboard is neutral gray. The page has a distinct border and shadow; the existing configurable poster background is preserved rather than replaced with white.
- Existing page-only export clipping remains unchanged. Off-page content is excluded from the normal PNG export test.
- QPM serialization and file version remain unchanged; off-page coordinates and nested editable data round-trip through the existing format.

## Phase 4 files changed

- `src/App.jsx`
- `src/App.css`
- `src/utils/canvasCoordinates.js`
- `src/utils/canvasCoordinates.test.js`
- `src/utils/canvasViewport.js`
- `src/utils/canvasViewport.test.js`
- `src/utils/projectFileManager.test.js`
- `tests/browser/phase4-task1-pasteboard.spec.js`

The workspace also contained pre-existing changes and untracked files. They were preserved and not included as Phase 4 changes.

## Validation

- Native Node tests: **33 passed, 0 failed** (coordinates, viewport, QPM).
- Phase 4 Playwright checks: **4 passed, 2 skipped** across desktop and mobile Edge emulation. Skips are intentional for desktop-only interactions.
- Existing resize/zoom/pinch regression selection: **9 passed, 7 skipped**.
- Production build: **passed** to a temporary directory outside the repository; Vite reported its existing large-chunk advisory.
- Focused Oxlint: **exit 0**, with warnings in the existing large `App.jsx` file.
- `git diff --check`: **passed** (Git emitted line-ending advisories).

A first Playwright integration run exposed a transform/viewport placement issue; it was corrected before the final passing runs. A later `npx vitest` invocation was the wrong runner for these `node:test` files and also discovered copies under `.backups`; that invocation failed. Running the repository's native `node --test` command passed all 33 tests.

## Limitations

- Workspace size is a fixed five-page extent, not infinite.
- Browser coverage exercises off-page text (including RTL Nastaliq), shape movement, pasteboard drawing, pan/zoom, and page-only PNG export. Off-page image and grouped-vector rendering are not individually covered in the browser; QPM utility tests cover nested image/group serialization.
- The visible page fill continues to follow the existing configurable poster background; a separate always-white paper substrate was not introduced.
- Desktop/mobile behavior was tested with Edge emulation, not physical devices.

## Backup

Pre-implementation copies are in `.backups/phase4-task1-20261203-150339/`.

No commit, push, or deployment was performed.
