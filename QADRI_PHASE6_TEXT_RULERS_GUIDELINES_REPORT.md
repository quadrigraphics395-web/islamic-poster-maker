# Phase 6 — Text Editing, Workspace Rulers, and Guidelines

## Result

Implemented direct on-canvas text editing and shared workspace rulers/guidelines on top of the existing five-page pasteboard. Existing page-relative object coordinates and page-only export behavior remain in place. No commit, push, or deployment was performed.

## Architecture and behavior

- Ruler coordinates are signed and derived from the A4 page origin, document units, zoom, and pan. The page itself remains the coordinate reference; no separate object coordinate system was added.
- Guidelines are stored as page-relative document-pixel positions in the QPM project's top-level `guidelines` array. Existing projects without that field load with no guidelines. Guidelines are shared across workspace pages and constrained to the existing five-page workspace.
- Users can create guidelines by dragging from a ruler, move/select/delete them, clear them, place them by touch from the View menu, and undo/redo their changes.
- Text Tool clicks create an editable on-canvas draft at the clicked workspace position. Drafts use the existing typography rendering and formatting behavior, including Urdu/Arabic shaping; nonempty drafts commit on Escape or blur. Existing text can be edited in place.
- Rulers and guideline overlays are workspace UI only and are excluded from normal page export.
- The mobile pasteboard rectangle test initially dragged from within the 22-pixel vertical ruler gutter at the reduced mobile zoom. That correctly initiated ruler-guide dragging rather than rectangle creation. The browser test now calculates its start point from the usable pasteboard area beyond the ruler; no application interaction code needed changing for this failure.

## Files changed for Phase 6

- `src/App.jsx`
- `src/App.css`
- `src/components/WorkspaceRulers.jsx` (new)
- `src/utils/workspaceRuler.js` and `src/utils/workspaceRuler.test.js` (new)
- `tests/browser/phase6-text-rulers-guidelines.spec.js` (new)
- Updated related browser workflows/assertions in:
  - `tests/browser/phase3-next-task.spec.js`
  - `tests/browser/phase4-task1-pasteboard.spec.js`
  - `tests/browser/phase4-task2-interactions.spec.js`
  - `tests/browser/phase4-complete-implementation.spec.js`

Other modified or untracked files in the worktree include earlier Phase 5 work and existing user files. They were preserved and are not represented as Phase 6 changes here.

## Verification

- Focused Node tests: **38 passed, 0 failed, 0 skipped** across workspace ruler, object geometry, project storage, vector geometry, and SVG export.
- Browser regressions (Phase 3, Phase 4, and Phase 6; desktop and mobile emulation): **31 passed, 15 skipped, 0 failed**. Skips are test/project-specific, including workflows intentionally limited to one viewport.
- The previously failing mobile pasteboard test was rerun by itself after correcting its ruler-gutter coordinates: **1 passed**.
- Production build: **passed**. Vite reports the existing main JavaScript chunk exceeds the 500 kB advisory threshold (627.02 kB before gzip).
- Lint: **exit 0**, with **43 warnings** emitted, primarily React hook/immutability/ref warnings in `src/App.jsx` and one regex warning in `src/utils/projectFileManager.js`. They were not changed as part of this task.
- `git diff --check`: **passed**. Git emitted line-ending conversion notices for existing modified files.

## Visual evidence

Captured from successful desktop and mobile Playwright workflows:

- [Desktop workspace ruler and guideline](./QADRI_PHASE6_VISUAL_EVIDENCE/phase6-desktop-guidelines.png)
- [Mobile workspace ruler and touch-placed guideline](./QADRI_PHASE6_VISUAL_EVIDENCE/phase6-mobile-guidelines.png)

The browser suite also verifies direct Urdu/English text creation/editing on desktop and mobile, ruler alignment after zoom and pan, guideline undo/redo and QPM round-trip, and guideline exclusion from page-only PNG export.

## Backups

- Main pre-edit backup: `.backups/phase6-text-rulers-guidelines-20261203-203046`
- Supplemental pre-edit backup: `.backups/phase6-pre-edit-supplement-20261203-204956`

Both backup directories remain intact.

## Remaining limitations

- Visual screenshots document the ruler/guideline workspace state; the text-editing workflow is verified by browser assertions rather than a separately saved text-editor screenshot.
- The 15 browser skips are intentional project-specific skips; see the test output for their individual reasons.
- Existing lint warnings and the bundle-size advisory remain.
