# Color data model (Phase 1)

## Implemented

- Project-level `colorData` metadata uses `schemaVersion: 1` and `representation: "hex-rgb"`.
- The descriptor is added when the app captures a project for save/recovery. It describes the existing representation; it does not convert values or select a document color mode.
- Object Fill remains in the existing `color` property; Outline remains in `strokeColor` (and image outline properties remain as they are). Fill and Outline stay independent.
- Fill and Outline opacity remain in their existing numeric fields. Alpha is not folded into HEX values.
- No normalized per-object color records are written, avoiding duplicate color values and conflicting sources of truth. Legacy object HEX strings remain authoritative and visually unchanged.
- Missing or null project metadata gets the current descriptor on capture. Existing supported metadata and its extension fields pass through unchanged. Unknown versions, unsupported representations, and invalid values are preserved as opaque project data and are not interpreted as a different color model.
- Existing `.qpm` envelope/version is unchanged. Project parsing and serialization already preserve project properties; unknown top-level metadata continues through the app's `projectExtrasRef`.

## Compatibility and migration

Legacy projects load without conversion. Their object color and opacity fields are untouched; when captured for save or recovery, they gain the small `colorData` descriptor. Documents with no color property remain valid and continue to use the application's existing rendering defaults. Null/missing optional metadata is safe. There is no full-document migration.

## Drawing defaults decision

`vectorFill` and `vectorStroke` are initialized as component state, are not read by `applyProject`, and are not included in `captureProject`. The code does not establish whether these values are document settings or application preferences. Phase 1 therefore does not persist them and does not alter startup or project switching behavior. Resolving their ownership is an open product decision.

## Deferred

Document RGB/CMYK/grayscale modes, ICC profiles, color conversion, recent/custom palettes, shade/tint data, print color management, and CMYK PDF output are not implemented. `hex-rgb` is a storage representation label only; it does not claim a managed RGB profile or print fidelity.
