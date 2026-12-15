# Blend Engine Audit and Implementation Report

## Workspace safety and baseline

- Branch: `main`; HEAD at start: `dc06308` (`feat: finalize contour tool and vector export improvements`).
- The initial tree already had an edited `src/App.jsx`, untracked Blend and QPM browser specs, reports, temporary folders, and a strangely named untracked file. Those were preserved; no reset, revert, cleanup, commit, push, or deployment was performed.
- A timestamped pre-edit snapshot is at `.backups/blend-audit-20261205-185310/`. It includes the initial `App.jsx`, geometry utility/tests, existing Blend/QPM specs, Git status, and the App diff.
- No `AGENTS.md` was present under the workspace.
- The screenshot referenced in the pasted request was not attached in the available workspace or attachment text, so the stated visual defect could not be inspected directly.

## CorelDRAW documentation findings

CorelDRAW Help documents straight-line, freehand-path, existing-path, full-path, and compound blends; step count and path spacing; object/color acceleration; direct/clockwise/counterclockwise color progression; start/end selection and replacement; node mapping; path visibility/editing/detachment; split; clear; and copy/clone settings. It also documents that a normal blend is built by dragging from the first object over the second. The docs do not define ordinary straight-line placement as equal edge gaps, and they do not describe the new Equal Visual Gap mode in this application. See [CorelDRAW Blend objects](https://product.corel.com/help/CorelDRAW/Documentation-Windows/CorelDRAW-en/CorelDRAW-Blending-objects.html).

The CorelDRAW shortcut reference lists Break Apart as Ctrl+K and Ctrl+B as Brightness/Contrast/Intensity. Qadri Poster Maker already assigns Ctrl+K to Contour and Ctrl+B to Blend Break Apart; these existing project shortcuts were intentionally left unchanged, as requested. See [CorelDRAW Graphics Suite 2020 shortcut reference](https://product.corel.com/help/CorelDRAW/540111137/Main/EN/Quick-Reference-Card/CorelDRAW-Graphics-Suite-2020-shortcuts.pdf).

## Spacing diagnosis and correction

The prior straight-line geometry interpolated `x/y`, dimensions, rotation, and path nodes using evenly spaced interpolation values. That gives regular center progression, but equal center distance does not give equal edge gaps when object widths/heights change. The old `Distance` mode changed the number of intermediate objects based on endpoint-center distance; it was not an equal-edge-gap mode. The canvas stores `x/y` as object centers, while dimensions are page percentages. Mixing top-left assumptions or screen pixels into those coordinates shifts geometry.

Added `applyEqualBlendGaps` to use document-pixel dimensions (including page aspect ratio), calculate each rotated object's projection onto the endpoint-center line, preserve endpoints, and place intermediates in order with a common edge gap. If the requested objects cannot fit without overlap, regeneration reports that constraint and keeps the prior geometry. Equal Visual Gap is a separate selectable mode. Straight-line default remains linear CorelDRAW-style progression; this is a compatible approximation, since the official documentation does not specify a center-spacing formula for a straight blend.

The geometry test fixture uses a 300 × 200 page, endpoint centers 219 document pixels apart, and widths of 36, 42, 51, 57, and 66 document pixels. Equal-gap mode yields four edge gaps of 4.5 pixels (spread below `1e-9`) while center distances are 43.5, 51, 58.5, and 66 pixels. A second assertion verifies that an overfilled layout is rejected. The focused browser test also verifies rendered gaps for unequal rectangles within 2 CSS pixels.

Path distance now derives its step count from sampled path arc length, and path points are converted from local path coordinates using the path object's centered transform. Equal Visual Gap currently rejects path-attached blends with a clear message; use Path distance for path blends.

## Feature parity checklist

| Capability | Status |
| --- | --- |
| Straight-line drag-to-blend, intermediate count, endpoint/root selection, live regeneration | Present in the existing working-tree implementation; targeted browser cases passed. |
| CorelDRAW-style linear progression and separate equal-edge-gap mode | Implemented; geometry unit and focused browser checks passed. |
| Object spacing by path arc length and path orientation | Existing partial path workflow corrected for centered path coordinates and arc-length count. |
| Break Apart into source/target plus editable intermediate group | Present; focused QPM break-apart persistence test passed. |
| QPM save/reopen of live settings | Existing implementation; focused QPM reopen/live-regeneration test passed. |
| Editable SVG export of selected live Blend | Added; exports endpoints and intermediates as vector paths; focused test passed with six paths. |
| PDF export of a live Blend | Existing focused test passed during the initial browser batch. |
| Object acceleration, color acceleration, direct/clockwise/counterclockwise color progression | Not implemented in this pass. |
| New Start/New End, Map Nodes, Split, Compound Blend, Clear Blend, Copy/Clone Blend Attributes | Not implemented in this pass. |
| Freehand blend path, full-path mode, path-node editing/show/detach controls | Not fully implemented or verified. |

No new shortcut was added. Current Ctrl+K/Ctrl+B behavior remains unchanged.

## Verification

- `npm.cmd run test:vector`: 30 passed, 0 failed.
- `npm.cmd run lint`: exited successfully; the repository reports existing Oxlint warnings, including warnings in the already modified App and browser specs.
- `npm.cmd run build`: succeeded; Vite emitted the existing large-chunk advisory.
- Focused Playwright: Equal Visual Gap unequal-size geometry passed; SVG export of the complete live Blend passed; QPM reopen and live regeneration passed; Break Apart and save/reopen passed; prior desktop Blend/Contour interactions and PDF export passed in the initial run.
- The first broad Playwright run produced failures because the pre-existing untracked QPM spec asserted that an intermediate is individually selected, contrary to the current live-group selection model. The spec was corrected to assert root selection and use native Playwright pointer interaction. The focused replacement cases then passed. The broad suite was not rerun to completion.
- Mobile E2E was not verified. The available Blend/Contour browser specs skip their feature workflows on the mobile-emulated project.

## Changed files in this pass

- `src/App.jsx`
- `src/utils/vectorGeometry.js`
- `src/utils/vectorGeometry.test.js`
- `tests/browser/blend-live.spec.js`
- `tests/browser/qpm-export-verification.spec.js`
- `QADRI_BLEND_ENGINE_AUDIT_REPORT.md`

## Remaining limitations

This work corrects spacing, straight-line group SVG export, and path-distance calculations; it does not complete every feature in the request. In particular, acceleration/color progression, node mapping, split/compound workflows, endpoint replacement, and copy/clone controls remain absent or unverified. The referenced screenshot was unavailable, and mobile Blend interactions still need dedicated E2E coverage. No claim of complete CorelDRAW feature parity is made.

### Final batch update

The completed Blend/Contour/QPM Playwright batch ran 80 tests: 39 passed, 40 mobile-emulated cases were skipped by existing spec guards, and one desktop QPM reopen-and-move case timed out at 30 seconds under the six-worker batch. The focused QPM reopen test passed in isolation earlier. The batch timeout was not diagnosed because subsequent shell process creation failed with Windows error 1909. The adjusted SVG and Break Apart cases passed.

## Desktop Blend Finalization Addendum — 2026-12-05

This addendum supersedes the prior feature-status and verification sections above for the finalization work described here.

### Official behavior reference

The [CorelDRAW Blend objects help](https://product.corel.com/help/CorelDRAW/Documentation-Windows/CorelDRAW-en/CorelDRAW-Blending-objects.html) documents object/color acceleration, direct/clockwise/counterclockwise color progression, node mapping, changing start/end objects, splitting, compound blends, and copying versus cloning settings. It states that copied blend settings exclude fill/outline attributes, while clones follow a master. It also describes compound blends as adding one or more objects to an existing Blend and splitting at an intermediate other than the one adjacent to either endpoint. The documentation does not publish the acceleration slider's numeric curve.

### Implemented and verified in this phase

- Added deterministic object and color acceleration controls on a project-defined -100…+100 scale. A power curve biases the interpolation toward either endpoint; endpoint objects remain untouched.
- Added Direct RGB interpolation and Clockwise/Counterclockwise HSL hue routes for intermediate fills and outlines. Direct remains the default. The hue route is this application's implementation; exact Corel color-wheel internals were not verified.
- Added cyclic node correspondence offset for closed paths with matching topology. Open paths reject non-zero mapping with an explanatory error; unequal contour/node counts continue to reject safely. This is a usable mapping control, not Corel's node-pair click workflow.
- Added New Start/New End selection from compatible shapes outside the live Blend. Replaced endpoints are detached as ordinary editable shapes. New End has an end-to-end browser check; New Start is implemented through the same endpoint handler but was not separately browser-tested.
- Corrected live Blend regeneration so updated spacing, path, acceleration, color, and node-map values are written to the serialized `blend*` fields and reload consistently.
- Kept existing straight-line linear and Equal Visual Gap modes. The numerical fixture still produces four 4.5 px gaps (spread < 1e-9) for the unequal-size example; impossible fits reject without overlap.
- Split the desktop UI into a persistent Global Toolbar and a separate wrapped Context Property Bar. Global New/Open/Save/Save As/Undo/Redo/Import/Export actions stay visible while selecting an object. No-selection context includes page size, displayed dimensions/orientation, units, background color, and Page Setup. Selected-object geometry displays in the document's current units. Existing Toolbox and detailed Properties Docker remain in the workspace. Desktop CSS is scoped to >=601 px; the new bars remain hidden under the existing mobile breakpoint.
- Save As uses the existing QPM file handler, chooser, serialization, recovery, and download fallback.
- Captured a desktop screenshot at `.backups/blend-desktop-finalize-20261205-194500/desktop-toolbar-layout.png`.

### Not implemented in this phase

- Split Blend and Compound Blend are not implemented. They require a multi-segment live Blend model with shared editable intermediate/endpoints; adding UI buttons over the current single-root model would not provide correct identity or regeneration semantics.
- Copy Blend Attributes and Clone Blend Attributes are not implemented. Clone requires a durable master/clone dependency graph and update propagation; neither has been added. No fake controls are exposed.
- The contextual bar is not yet a complete CorelDRAW property bar: rectangle corner styles/radius, aspect lock and scale fields, richer image crop/transparency operations, and full multi-selection align/distribute/Simplify/front-minus/back-minus operations remain absent from that bar. Existing relevant detailed controls and menu operations remain available in the app.
- New Start/New End, acceleration/color settings, and node-map metadata are stored on live Blend roots and included in QPM snapshots. The browser persistence tests below cover existing live metadata round trips; the newly added settings were not all individually round-trip asserted.
- PDF was tested. PNG/JPG export and recovery flows were not rerun in this phase.

### Verification results

- Baseline `npm.cmd run test:vector`: 30 passed, 0 failed.
- Final `npm.cmd run test:vector`: 31 passed, 0 failed. Includes acceleration, both hue routes, node mapping, previous numerical spacing tests, Boolean/Contour geometry tests.
- Desktop Playwright `blend-live.spec.js`, `--project=desktop-edge --workers=1`: 24 passed, 0 failed. Covers Global Toolbar visibility, drawing/selection, drag-to-Blend, regeneration, Equal Visual Gap, endpoint show/edit, New End, Break Apart, undo/redo, resize/move, and Smart Pick.
- Desktop Playwright `contour-live.spec.js`, `--project=desktop-edge --workers=1`: 12 passed, 0 failed.
- Desktop Playwright `qpm-export-verification.spec.js`, `--project=desktop-edge --workers=1`: 6 passed, 0 failed, including QPM save/reopen/repeated saves, Break Apart persistence, SVG, and PDF. The earlier six-worker timeout did not recur serially; the complete six-test file passed.
- `npm.cmd run lint`: exit 0 with existing warnings (including hook dependency, render/ref, and unused-variable warnings).
- `npm.cmd run build`: succeeded; Vite reports its existing >500 kB bundle advisory.
- `git diff --check`: passed. No commit, push, deploy, or destructive Git operation.

### Files changed in finalization

- `src/App.jsx` — desktop toolbar/property-bar separation, Save As, page and unit controls, physical-unit geometry fields, Blend acceleration/color/node settings, endpoint replacement, serialized setting mapping.
- `src/App.css` — desktop-only two-row toolbar styling and responsive wrapping; mobile breakpoint continues to hide both new desktop rows.
- `src/utils/vectorGeometry.js` — acceleration, hue progression, and safe cyclic mapping in Blend interpolation.
- `src/utils/vectorGeometry.test.js` — deterministic progression/mapping assertions.
- `tests/browser/blend-live.spec.js` — toolbar and New End browser coverage plus screenshot capture.
- `QADRI_BLEND_ENGINE_AUDIT_REPORT.md` — this addendum.

Pre-edit snapshot: `.backups/blend-desktop-finalize-20261205-194500/` (also retains the existing earlier backups listed in the repository).
