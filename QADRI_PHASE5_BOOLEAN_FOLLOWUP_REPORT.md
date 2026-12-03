# Qadri Poster Maker — Phase 5 Boolean Follow-up Report

## Result

The two requested vector-operation issues are addressed:

- Weld now uses a curve-aware union for closed vector shapes instead of flattening curves into polygon rings.
- Vector Intersect keeps all sources unchanged, adds a separate editable result above them, and selects that result.
- Mobile touch dragging of objects now works alongside the existing two-pointer pinch gesture.

No commit, push, or deployment was performed.

## Root cause and corrections

### Weld curve distortion

The previous Weld path passed every shape through `objectPolygonGeometry()`, which adaptively flattened Bézier and SVG-arc curves before `polygon-clipping` processed polygon rings. The result converter then reconstructed corner-only nodes. Thus, even a correctly sampled circle became a polygon, and its original curvature could not survive the operation.

Weld now dynamically loads MIT-licensed Paper.js and passes it each source path with its document-space affine transform and fill rule. Its geometric union returns curved segments, which are copied into the editor's editable custom-vector node format with Bézier handles. Primitive ellipses, custom vectors, imported SVG paths, and preset path geometry are supported. Trim and the established Intersect geometry calculation continue using their existing paths.

The result is a smooth editable Bézier boundary rather than a polygon approximation. The editor's custom-vector model stores cubic Bézier handles, not analytic arc commands; SVG arcs are therefore represented by the curve engine as cubic segments. This is the remaining representation limitation.

### Intersect source preservation

Vector Intersect still uses the existing intersection geometry and styling logic, but now appends the new vector at the top of the object stack without replacing either source. The result is selected. The existing snapshot/history mechanism makes the operation a single undo step; redo restores it. A no-overlap error occurs before document state is changed.

Raster-image mask Intersect remains on its pre-existing image workflow; the non-destructive behavior in this change applies to vector Intersect.

### Mobile object movement

The workspace capture handler registers the first touch pointer before the selected object's pointer handler runs. The object handler previously rejected any touch while that pointer was registered, preventing touch-drag movement. It now rejects only when multiple pointers are active, preserving pinch handling while allowing a single touch to move an object.

## Files changed for this follow-up

- `package.json`, `package-lock.json` — add Paper.js 0.17.0.
- `src/App.jsx` — curve-path and transform preparation for Weld; non-destructive vector Intersect; single-touch movement correction.
- `src/utils/vectorGeometry.js` — Paper.js curve-preserving union and editable Bézier result conversion.
- `src/utils/vectorGeometry.test.js` — curved Weld regression coverage.
- `tests/browser/phase5-boolean-operations.spec.js` — desktop/mobile workflows for Weld, Intersect, no-overlap, source integrity, movement, undo/redo, and QPM.
- `QADRI_PHASE5_BOOLEAN_FOLLOWUP_REPORT.md` — this report.
- `QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/` — requested desktop and mobile screenshots.

Other modified or untracked work already in the worktree was preserved and not reverted. In particular, the pre-existing `src/utils/vectorSvgExport.js` and `src/utils/vectorSvgExport.test.js` changes were not part of this follow-up.

## Backup

Timestamped pre-edit backup: `.backups/phase5-followup-20261203-184825/`

The backup contains the prior versions of `package.json`, `package-lock.json`, `src/App.jsx`, `src/utils/vectorGeometry.js`, `src/utils/vectorGeometry.test.js`, and `tests/browser/phase5-boolean-operations.spec.js`. Its files were SHA-256 verified before implementation.

## Verification

- Node geometry, QPM/project-file, SVG import, and SVG export tests: **49 passed, 0 failed, 0 skipped**.
- Playwright regression run: **34 passed, 0 failed, 8 skipped** across desktop Edge and emulated mobile Edge. Skips are viewport/project-specific cases, not failures.
- Covered: circle/rectangle Weld with exposed curved boundary; imported SVG curves; ellipse and overlapping-circle curves; transformed curves; vector Intersect source IDs, paths, positions, styles, stacking, independent movement, undo/redo, and QPM save/reopen; no-overlap preservation; existing Trim; resize handles at 34%, other zooms and after pan; selection, node editing, pasteboard, and workspace regressions.
- Production build: **passed**.
- `npm run lint`: **passed with warnings**. Existing warnings remain for React hooks/immutability/purity, unused variables/expressions, and a control-character regex.
- `git diff --check`: **passed**.
- `package-lock.json` JSON parse: **passed**.

The production build reports a **616.06 kB** main JavaScript chunk over Vite's 500 kB advisory threshold; Paper.js is separately emitted as a **312.96 kB** dynamic chunk. The dependency installation also reported **3 high-severity npm audit advisories**; these were not investigated or changed as part of this task.

## Visual evidence

Captured screenshots show the curved Weld output and non-destructive Intersect before and after independently moving the result:

- [Circle Weld — desktop](./QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/weld-circle-desktop.png)
- [Circle Weld — mobile](./QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/weld-circle-mobile.png)
- [Intersect — desktop](./QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/intersect-desktop.png)
- [Intersect moved independently — desktop](./QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/intersect-moved-desktop.png)
- [Intersect — mobile](./QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/intersect-mobile.png)
- [Intersect moved independently — mobile](./QADRI_PHASE5_FOLLOWUP_VISUAL_EVIDENCE/intersect-moved-mobile.png)

## Remaining limitations

- Curve outputs use editable cubic Bézier segments; the editor does not retain native analytic arc segments.
- Raster-image Intersect behavior was intentionally left unchanged.
- The npm audit advisories and existing lint/build advisories remain as noted above.
