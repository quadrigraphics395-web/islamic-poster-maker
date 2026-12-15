# Text to Curves

Ctrl+Q converts a selected text object into editable custom vector paths. The conversion waits for the selected browser font to load, uses canvas text shaping (including RTL shaping and ligatures), and sends the rendered raster to the existing local bitmap tracer.

The raster canvas includes a generous font-size-based safety margin around every side of the text layout. The margin is included in the converted object's bounds, so path percentages retain the same document-space scale and centered placement. Fill color, opacity, rotation, pivot, skew, and flips are copied from the source object. Text shadow and glow are not part of the traced glyph raster.

## Verification status

- Existing browser coverage verifies that an Urdu Nastaliq word converts to an editable path and remains shaped as a connected word.
- The margin increase addresses baseline and nominal font-metric clipping risk. A pixel-by-pixel before/after comparison across fonts, mixed scripts, diacritics, and multiple lines has not yet been recorded; treat visual parity as unverified until that manual/browser comparison is completed.
- Conversion traces the browser's rendered glyphs rather than extracting raw outlines from the font. Results therefore depend on the browser and the exact font being loaded.
