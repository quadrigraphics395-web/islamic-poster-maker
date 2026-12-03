# Qadri Poster Maker — Phase 5 Final Refinements Report

## Result

The reported circle-Weld distortion was reproduced and corrected. Text/image resize anchoring was corrected and verified in a real browser. The workspace and new A4 page now use a white presentation with a subtle page boundary and shadow.

No commit, push, or deployment was performed.

## Circle/curve Weld

### Root cause

`ellipseVectorPath()` creates a closed four-cubic Bézier ellipse starting at its rightmost point. The first node had an outgoing handle for the first quarter but no incoming handle for the final quarter that closes back to that node. The closing cubic therefore used a collapsed control point. Weld consumes this path, so the error appeared in the welded outline even though primitive ellipse rendering itself looked correct.

### Correction and measurement

Added the missing incoming handle to the first ellipse node using the same standard cubic-circle factor used by the other three handles. No Boolean engine, Trim behavior, or ellipse rendering was changed.

At 34% zoom, the browser regression samples the exposed welded arc against the original rendered ellipse and requires less than 0.15 screen pixels of maximum radial deviation. The recorded reproduction measured **0.01152 screen pixels after the fix**, down from **4.4429 pixels before the fix**. The resulting editable path retains cubic curve commands; the internal vector model does not store analytic arc commands.

## Text and image resize anchoring

### Root cause

The generic text/image resize path positioned the object center using the full anchor-to-handle vector for corner handles, while using half the vector for edge handles. A corner drag therefore moved the opposite handle instead of keeping it fixed.

### Correction and verification

The center is now computed from half of the scaled starting vector for every handle. The position uses the effective scale after text font-size rounding/clamping or the image minimum-width constraint, so the fixed anchor remains in place when a property limit applies.

Desktop and emulated-mobile browser tests independently resized text and images from all eight handles at 34% zoom, checking that the opposite handle moved less than 4 screen pixels. Each resize also exercises Undo; one corner exercises Redo. Existing shape resize behavior was not changed.

## Workspace appearance

The editor stage and surrounding workspace are white without the previous dot patterns. The A4 page remains white and is distinguished by a restrained outline and shadow. New documents default to a white page; loaded document backgrounds remain document-controlled. Export implementation was not changed.

## Files changed for these refinements

- `src/App.jsx` — new-document white background and corrected text/image resize center calculations.
- `src/App.css` — white stage/workspace and subtler page boundary/shadow.
- `src/utils/vectorGeometry.js` — missing incoming cubic handle for the ellipse closure.
- `src/utils/ellipseVectorPath.test.js` — ellipse closure and exposed Weld arc precision tests.
- `tests/browser/phase5-final-refinements.spec.js` — desktop/mobile appearance, 34% Weld fidelity, all-handle resize, and Undo/Redo checks.
- `QADRI_PHASE5_FINAL_REFINEMENTS_VISUAL_EVIDENCE/` — desktop/mobile browser screenshots.
- `QADRI_PHASE5_FINAL_REFINEMENTS_REPORT.md` — this report.

Other existing modified and untracked Phase 5 work was preserved and left untouched.

## Backup and visual evidence

Timestamped pre-edit source backup:

`.backups/phase5-final-refinements-20261203-192943/`

The backup includes pre-edit `App.jsx`, `App.css`, and `vectorGeometry.js`, plus the recorded pre-edit Git HEAD/status.

Evidence screenshots:

- Workspace: `QADRI_PHASE5_FINAL_REFINEMENTS_VISUAL_EVIDENCE/white-workspace-desktop.png` and `white-workspace-mobile.png`
- Weld at 34%: `QADRI_PHASE5_FINAL_REFINEMENTS_VISUAL_EVIDENCE/weld-circle-34-percent-desktop.png` and `weld-circle-34-percent-mobile.png`
- Text resize: `QADRI_PHASE5_FINAL_REFINEMENTS_VISUAL_EVIDENCE/text-resize-desktop.png` and `text-resize-mobile.png`
- Image resize: `QADRI_PHASE5_FINAL_REFINEMENTS_VISUAL_EVIDENCE/image-resize-desktop.png` and `image-resize-mobile.png`

## Validation

| Check | Result |
|---|---:|
| `npm run test:geometry` | 6 passed |
| `npm run test:vector` | 19 passed |
| `node --test src/utils/ellipseVectorPath.test.js` | 2 passed |
| `node --test src/utils/projectFileManager.test.js src/utils/projectStorage.test.js src/utils/svgImport.test.js src/utils/vectorSvgExport.test.js` | 34 passed |
| New final-refinements Playwright suite | 6 passed, 0 failed, desktop and mobile |
| Boolean, pasteboard, export, and resize Playwright suites | 27 passed, 5 skipped, 0 failed |
| `npm run build` | Passed |
| `npm run lint` | Exit 0, with existing warnings |
| `git diff --check` | Passed |

The five browser skips are existing workflows marked desktop-only (QPM save/reopen, export, clipboard/history, and recovery) and skipped by the emulated mobile project; they were reported as skips by the tests, not failures. Existing lint warnings remain in application hooks/refs, unused values, and the control-character regular expression. Lint had no remaining warning in the new refinement test. Vite reports the existing main JavaScript chunk at **616.11 kB** (over its 500 kB advisory threshold); the dynamically emitted Paper.js chunk is **312.96 kB**. Git also printed line-ending conversion advisories for existing working files; `git diff --check` found no whitespace errors.

## Remaining limitations

- Ellipses in editable vectors are represented by four cubic Bézier segments, not native analytic arcs. The measured exposed-arc deviation is 0.01152 screen pixels at the tested 34% zoom.
- Resize anchor verification allows up to 4 screen pixels of pointer/rendering tolerance; the automated desktop and mobile checks passed for all eight handles.
- The production bundle-size and lint warnings listed above were not broadened into unrelated cleanup.
