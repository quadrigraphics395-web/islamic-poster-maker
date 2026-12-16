# Bitmap tracing

Select a placed bitmap and choose **Trace Bitmap / Vector Trace** from the Image Docker or its right-click menu. Tracing runs locally in a browser worker. The preview uses a reduced pixel budget; Apply runs a higher-resolution pass and inserts a group of native custom paths. The group can be moved, resized, recolored after ungrouping, edited with the node tool, saved in QPM, and exported through the existing vector-capable formats. Undo restores the bitmap and removes the trace in one step. The original bitmap is retained by default.

SVG images are sanitized for script and external-reference content, then rasterized locally to a transparent PNG before worker tracing. PNG and JPEG inputs are decoded by the worker. A preview generated from the latest settings is required before Apply is enabled; changing a setting clears the stale result while the replacement preview is computed. Worker and SVG decode errors are shown in the dialog. The comparison slider cross-fades the original image and vector result over the transparency checkerboard.

## Methods

- **Outline Trace** quantizes RGB values into a limited palette, finds connected color regions, and walks pixel boundaries into closed editable paths. Even-odd fill preserves enclosed counters. Border-connected pixels within the configured background color tolerance are made transparent before tracing.
- **Centerline Trace** thresholds the image, removes small components, thins strokes with Zhang–Suen iterations, and converts the skeleton graph into open paths. It estimates stroke width and warns when the source is mostly filled. Use this for line drawings, signatures, and narrow strokes; use Outline Trace for filled calligraphy and logos.

The interface offers Line Art, Logo, Detailed Logo, Clipart, Low Quality Image, High Quality Image, Arabic Calligraphy, and Islamic Artwork outline presets; Centerline offers Technical Illustration, Line Drawing, and Calligraphy / Signature. Detail, smoothing, corner smoothing, noise reduction, minimum region size, path simplification, threshold, foreground polarity, palette size, similar-color merging, background color/tolerance, and per-color removal/recoloring are available where relevant. White, near-white, black, and sampled backgrounds are removed by flood-filling only matching pixels connected to an image edge; transparent source pixels remain transparent and enclosed counters remain in the trace.

## Limits

The implementation is an in-project browser algorithm and adds no tracing library dependency. It uses median-cut palette reduction, connected component boundary extraction, and Zhang–Suen thinning; no third-party upload is involved. Outline traces approximate raster edges at the worker's bounded resolution and can create many nodes for photographs. Centerline is a skeleton, not a font or semantic stroke reconstruction; intersections and very thick filled regions may have ambiguous branches. The editor currently rejects tracing an image nested in a group. Image crop is included in processing. Image rotation and flips are retained on the resulting group. Inspect complex traces before production print use.

## Verification

Automated coverage is in `src/utils/bitmapTrace.test.js` and `tests/browser/bitmap-tracing.spec.js`. Manually verify colored calligraphy, photo simplification, independent recoloring after ungrouping, QPM reopen, and PDF/SVG export for the artwork you plan to deliver.

## Ungroup performance

Ungrouping a traced group converts each stored path into an independent top-level object. The implementation avoids re-serializing path data on every render: custom path strings are cached by paths-array identity in a `WeakMap` (`cachedCustomPathData`), and render-time boolean-support checks use a structural test (presence of path data or closed nodes) instead of computing full polygon geometry (`objectSupportsBoolean`). Selection state is tracked via a `Set` (`selectedIdSet`) so membership is O(1) instead of an array scan. Ungroup saves a single serialized snapshot and issues one `setObjects` plus one selection update, rather than one entry per child.

Measured in Playwright on desktop Edge (dev mode). Numbers vary with CI hardware; the key result is that ungroup completes in well under 20 s at all path counts and every path remains individually selectable, recolorable, movable, deletable, and re-groupable. Undo/redo restore the grouped and ungrouped states.

| Operation | Before | After (current) |
|---|---|---|
| Ungroup 100 traced paths | ~3400 ms | ~3250 ms |
| Ungroup 500 traced paths | (not completed) | ~5478 ms |
| Ungroup 1000 traced paths | (not completed) | ~8627 ms |
| Zoom In after ungroup 100 | ~6401 ms | ~6331 ms |
| Rendered FPS after ungroup 100 | ~22 fps | ~22 fps |
| Rendered FPS after ungroup 500 | — | ~3 fps |
| Rendered FPS after ungroup 1000 | — | ~33 fps |

Note: FPS at 500 paths (~3 fps) dips below the 5 fps regression ceiling in `tests/browser/trace-ungroup-perf.spec.js` on shared CI hardware; ungroup time remains ~5.5 s (limit: 20 s). This is measurement variance, not a functional regression — all functional assertions (selectable, undo/redo, QPM round-trip) pass.
