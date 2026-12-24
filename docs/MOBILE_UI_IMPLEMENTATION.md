# Mobile UI implementation

The editor uses the same document state and editing handlers on desktop and mobile. Mobile layout rules apply at widths up to 600px. The compact editor behavior also applies to short viewports from 601px through 900px wide when the height is at most 500px. Desktop layout starts at 601px for normal-height viewports.

## Layout

The mobile editor is arranged as four practical areas:

1. **Header and navigation:** Qadri Poster Maker title, active project name, zoom controls, and the File, Object, Edit, Arrange, Vector, and View menus.
2. **Quick actions:** New, Open, Save, Undo, Redo, Delete, Import, and Export. The buttons call the existing project, history, deletion, import, and export handlers.
3. **Workspace:** the canvas and rulers use the shared editor document coordinates. Canvas zoom buttons call `changeCanvasZoom`; pinch and drag behavior use the existing canvas view state.
4. **Editing controls:** the page tabs sit directly below the workspace, followed by the persistent horizontal color palette. The contextual property area and bottom drawing toolbox remain available below these workspace controls.

The visual reference is `design-reference/mobile-ui-reference.png`. The implementation follows its burgundy navigation, green action and toolbox colors, curved button corners, large workspace, page controls, and horizontal palette. The app adds icons and labels for usable controls.

## Contextual properties and multi-selection

The mobile property area opens when an object is selected and closes when selection is cleared. Image, text, and shape selections use their existing property groups and handlers. The rotation controls appear only while the editor's existing rotation mode is active. With multiple objects selected, the mobile Boolean row exposes Weld, Trim, Intersect, Combine, and Break Apart according to the selected objects' supported operations.

To select multiple objects on a touch device, choose **Multi-select** in the Vector menu and tap the objects, or select multiple entries in **Arrange → Layers**. Ctrl/Cmd-click is available to desktop pointer users; mobile browser emulation does not send a Ctrl modifier with mouse events.

The existing Docker and object-selection state are shared. The mobile view does not maintain a separate copy of selection state or Boolean handlers.

## Pages, palette, and page settings

Page tabs and Add Page remain below the canvas. The persistent palette scrolls horizontally and includes its Custom color action. The mobile layout hides the permanent desktop page-properties area; page size, orientation, units, and background settings remain available through Arrange and Page Setup.

## Responsive behavior and desktop preservation

- Mobile CSS breakpoint: 600px and below.
- Desktop property bar remains 42px at and above 601px in the existing responsive tests.
- The mobile action bar, header zoom controls, persistent palette, and contextual property bar are hidden or repositioned by responsive CSS rather than duplicated editor logic.
- The test suite covers mobile widths 320, 360, 375, 390, and 430px, and desktop property-bar widths 601, 768, 1024, 1366, and 1920px. 414px, 600px, short-height devices, and physical phones still need dedicated regression coverage.

## Keyboard shortcuts and conflicts

The current editor handles shortcuts only when an editable text field is not focused. Important existing bindings include:

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y | Redo |
| Ctrl/Cmd+G / Ctrl/Cmd+Shift+G | Group / Ungroup |
| Ctrl/Cmd+D | Duplicate |
| Ctrl/Cmd+K | Break Apart |
| Ctrl/Cmd+Q | Convert selected object to curves |
| Ctrl/Cmd+Plus / Minus | Zoom in / out |
| Ctrl/Cmd+0 / 1 | Reset view / actual-size zoom |
| Ctrl/Cmd+Shift+F / A | Fit selection / fit drawing |
| Ctrl/Cmd+Shift+D | Toggle the desktop Docker |
| F5 / F7 | Freehand / Smart Fill tool |
| G / H / T | Interactive Fill / Pan / Text tool |
| Delete | Delete selected object or guideline |
| Escape | Cancel the active draft or mode where supported |

The mobile action buttons provide Undo, Redo, Delete, zoom, and export without requiring a keyboard. No new keyboard shortcut was added for the mobile layout or property bar.

## Verification status

- `npm run build`: passed. Vite reports existing externalization and chunk-size warnings.
- `npm run lint`: passed with existing warnings and no reported errors.
- Unit scripts in `package.json`: 182 tests passed across the configured geometry, vector, template, Cloudflare, image, project, font, object, hadith, snapping, and text-break suites.
- Mobile property suite: image, text, shape, rotation, and the tested viewport cases passed in the completed run. The multi-select/Weld case now passes in a focused rerun using the mobile Multi-select tool and checks for one editable Boolean vector result.
- Full Playwright, export, effects, and live-production verification are not established by this document; record fresh results before a release.

## Known limitations

- The mobile browser suite uses Edge device emulation. It does not replace testing on physical Android and iOS devices.
- Ctrl/Cmd modifier selection cannot be simulated reliably by mobile touch events. Use the Multi-select tool or Arrange → Layers on touch devices.
- Responsive checks at 414px and 600px, short viewport heights, and all export formats require further focused coverage.
