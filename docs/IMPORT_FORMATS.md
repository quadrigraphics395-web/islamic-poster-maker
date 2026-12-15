# Artwork Import Formats

The toolbar's single **Import** action accepts multiple files and routes SVG through the editable SVG importer and PNG/JPG/JPEG through the existing raster asset pipeline. Imports append to the current artwork and do not replace the document.

## EPS status

EPS is recognized by extension but is **not currently imported**. The app reports this explicitly instead of treating EPS bytes as an image. There is no PostScript interpreter installed locally in this workspace or bundled in the app.

Browser Ghostscript WebAssembly distributions can interpret PostScript and produce vector or raster output, but the inspected current distributions are AGPL-3.0-or-later. Including either in this application would introduce a material license and redistribution decision. No such dependency was added, and EPS support must not be advertised until that decision is resolved and real EPS samples pass conversion tests. See the package license and implementation notes for [@wasm-zoo/ghostscript](https://www.npmjs.com/package/%40wasm-zoo/ghostscript) and [@wasmedia/wghostscript](https://www.npmjs.com/package/%40wasmedia/wghostscript).

Even with an interpreter, EPS may use PostScript features or embedded resources that do not map losslessly to SVG. The conversion pipeline must surface such limitations and preserve vector output where the selected interpreter's SVG device supports it.
