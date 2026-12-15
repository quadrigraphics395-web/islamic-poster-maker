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
