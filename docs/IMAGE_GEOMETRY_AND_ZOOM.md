# Editor zoom, image geometry, and export notes

## Viewport and document coordinates

The editor stores object positions and dimensions in document space. Workspace zoom and pan are applied only to the page view transform. Zoom at the mouse wheel pointer or the center of the visible workspace keeps the corresponding document point at that screen location, subject to pan limits near the pasteboard edges. Fit-page and fit-workspace reset the view offset.

Images without an explicit height keep their imported source ratio. Image corner handles preserve that ratio and anchor the opposite corner. Left/right handles change width only; top/bottom handles change the saved frame height only. Uncropped photos use `object-fit: contain` inside that frame, so resizing the frame does not stretch the source photo. Export uses the same contained source ratio and frame center. Cropped photos fill their crop frame. Those values are document geometry and persist through normal project save/reopen and export paths. The handles remain inverse-scaled with viewport zoom and have mobile-sized hit targets.

## Export geometry and preview

PNG/JPEG rendering uses document page dimensions and object coordinates. It does not use the workspace pan or zoom. The preview is a raster of the same page renderer, capped at 1800 × 1300 source pixels (about twice the former preview limit) and displayed with a fit-to-stage constraint that preserves the page ratio. DPI changes update its source render up to this screen-preview cap; its display zoom and pan do not affect final output.

Resolution starts at 300 DPI and is entered in one field. Physical pixel dimensions are calculated from document dimensions and DPI before allocation. The renderer rejects more than 18,000,000 pixels or a side above 16,384 pixels. JPEG metadata also caps the field at 65,535 DPI. No unsafe selection is silently reduced.

JPEG color mode offers RGB/sRGB or ICC-managed CMYK. A general CMYK print-reference profile is bundled and selected automatically, so CMYK export works without a manual profile import. Users can still import and select a printer and paper-specific ICC profile for a closer match. Rendering intent and black-point compensation remain in Advanced color controls. The CMYK preview uses the selected profile for a soft proof; it approximates print on an sRGB display.

## Menus

The top menu popover layer is above its trigger row at desktop, narrow desktop, and mobile sizes. Click outside and Escape retain the existing close behavior. Keyboard activation continues to use native details/summary controls.

## Verification status

The behavior above is implementation documentation. Test status and any gaps are recorded with the task's final verification report.
