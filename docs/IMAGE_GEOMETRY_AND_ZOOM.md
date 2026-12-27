# Editor zoom, image geometry, and export notes

## Viewport and document coordinates

The editor stores object positions and dimensions in document space. Workspace zoom and pan are applied only to the page view transform. Zoom at the mouse wheel pointer or the center of the visible workspace keeps the corresponding document point at that screen location, subject to pan limits near the pasteboard edges. Fit-page and fit-workspace reset the view offset.

Images without an explicit height keep their imported source ratio. Image corner handles preserve that ratio and anchor the opposite corner. Left/right handles change width only; top/bottom handles change height only and can therefore intentionally alter the ratio. Those values are document geometry and persist through normal project save/reopen and export paths. The handles remain inverse-scaled with viewport zoom and have mobile-sized hit targets.

## Export geometry and preview

PNG/JPEG rendering uses document page dimensions and object coordinates. It does not use the workspace pan or zoom. The preview is a lower-resolution raster of the same page renderer and uses a fit-to-stage display constraint that preserves the page ratio; its display zoom and pan do not affect final output.

Resolution starts at 300 DPI and is entered in one field. Physical pixel dimensions are calculated from document dimensions and DPI before allocation. The renderer rejects more than 18,000,000 pixels or a side above 16,384 pixels. JPEG metadata also caps the field at 65,535 DPI. No unsafe selection is silently reduced.

JPEG color mode offers RGB/sRGB or ICC-managed CMYK. CMYK requires an imported printer ICC profile. Rendering intent and black-point compensation remain in Advanced color controls. The CMYK preview uses the selected profile for a soft proof; it approximates print on an sRGB display.

## Menus

The top menu popover layer is above its trigger row at desktop, narrow desktop, and mobile sizes. Click outside and Escape retain the existing close behavior. Keyboard activation continues to use native details/summary controls.

## Verification status

The behavior above is implementation documentation. Test status and any gaps are recorded with the task's final verification report.
