# Large Image Performance & Memory Audit — Phase 1 (2026-12-12)

**Scope:** audit only. No application source was modified for this report.
**Method:** static code inventory (`src/App.jsx`, `src/utils/*`, `src/components/*`) plus dynamic measurements in headless Edge (Playwright, desktop-edge project) with generated test images. Phase 3/4 suites were not re-run (already verified previously); Phase 4 work remains uncommitted and untouched.

**Headline findings**

1. **Confirmed crash:** a 200 MB / 70 MP BMP crashes the editor with `RangeError: Invalid string length` thrown from `JSON.stringify(captureProject())` in the render-path `projectSnapshot` memo (`src/App.jsx:1332`). The image's base64 payload is duplicated inside the serialized project, exceeding V8's maximum string length during React render.
2. **Confirmed freeze/heap blow-up:** a 69 MB file grows the JS heap from ~20 MB to ~850 MB (≈12× file size) and takes ~12.6 s from upload to first usable render, even though the *decoded-pixel* work itself is fast (a 48 MP / 1.1 MB PNG inserts in ~1 s).
3. The root cause is **not decoding** — it is retaining full-size base64 strings in state and then serializing them, repeatedly and multiplicatively: every history snapshot, every recovery write, and every render-path memo stringifies all image data again (with the current page duplicated via `pages`).

---

## 1. Current image upload architecture

```
File (input/drag-drop)
  └─ FileReader.readAsDataURL(file)                       App.jsx:4934 / 5017 / 5030
       └─ base64 data URL string stored verbatim on object (object.src / backgroundImage / object.imageFillSrc)
            ├─ Editor render: <img src={dataURL}> ×2 layers (art + control)   App.jsx:6600-6602, 7190, 7204
            ├─ History: JSON.stringify(ALL objects) per snapshot, unbounded   objectHistory.js:1-3, App.jsx:1900-1905
            ├─ Render-path memo: projectSnapshot = JSON.stringify(captureProject()) on EVERY edit  App.jsx:1332-1336
            ├─ Recovery autosave (localStorage, debounced 850 ms): parse snapshot → re-stringify → setItem  App.jsx:6016-6027, projectRecovery.js:15-22
            ├─ Named projects (localStorage, whole array re-stringified)      projectStorage.js:22-31
            ├─ Templates (IndexedDB, full project + preview)                  templateStorage.js
            ├─ QPM save: JSON.stringify(..., null, 2) with data URLs embedded  projectFileManager.js:5-7
            └─ Export: fresh `new Image()` decode per image → drawImage full-res → canvas ≤18 MP → PNG/JPG/PDF  App.jsx:6048-6490, documentUnits.js:5-6
```

Key properties:

- **Three data-URL fields**, all full-resolution, verbatim (no re-encode, no dimension capture at import): `object.src`, top-level `backgroundImage`, `object.imageFillSrc`. Single choke point `insertImageFile` (`App.jsx:4904-4935`); background `uploadBackgroundImage` (`:5009-5019`, no type check); text fill `uploadTextFillImage` (`:5021-5032`, MIME check only). **No file-size or dimension limits anywhere at import.**
- **No `createImageBitmap`, no `OffscreenCanvas`, no `decoding=`/`loading=` attributes** on canvas images; decode is implicit via `<img>`. No OS-clipboard paste handler exists.
- **Duplicated rendering:** every object renders twice (`renderCanvasObject(object,false)` art layer + `(object,true)` control layer), each emitting its own full-res `<img>`.
- **Duplicated serialization:** `captureProject()` (`App.jsx:5432-5467`) embeds current-page objects twice (top-level `objects` + `pages[].objects`), so every serialized copy of the project contains each current-page image **twice**.
- **Filters are CSS strings** (`imageFilters.js:31-36`) — cheap to store; cost is browser filter evaluation over full-res `<img>`s and export `ctx.filter` + full-res `drawImage`.
- **Background removal is hand-rolled** (no library): editing is capped at ≤5 MP working size (`BackgroundRemover.jsx:12`), main-thread flood fill with `setTimeout(0)` yields, but *output is re-encoded at original full resolution* (`:537-578`) and stored as a new data URL.
- **Export** is capped (≤18 MP, ≤16,384 px/side) but decodes every image full-res, allocates full-output-size per-object layer canvases for opacity/mask/effect objects (`App.jsx:6171-6176`), and for PDF copies the JPEG bytes again (`pdfExport.js`). Templates pay a full print-size render to mint a ≤420×520 thumbnail (`App.jsx:6429-6435`).

## 2. Confirmed causes of the unresponsiveness

### 2.1 Render-path full serialization on every edit — the freeze (measured + stack-traced)

`projectSnapshot` (`App.jsx:1332`) runs `JSON.stringify(captureProject())` inside `useMemo` during render, on every objects/background change. With image data URLs duplicated via `pages`, one edit serializes ~2× the total base64 payload **on the main thread, inside React render**.

- 69 MB BMP: upload→usable-render ≈ **12.6 s**; JS heap 20 MB → **848 MB** after insert, **1065 MB** after one nudge, **1806 MB** after undo (redo stack retains its copy; GC lag compounds it).
- 200 MB BMP: **hard crash** — `RangeError: Invalid string length` at `App.jsx:1332` (stack captured in test output), React render throws, editor dies. The image never becomes usable.
- 15 MB BMP: upload→render ≈ **3.0 s**, heap 20 → **203 MB** (≈12× file size), 313 MB after undo.

### 2.2 Unbounded full-object JSON history

`serializeObjectSnapshot` = `JSON.stringify(objects)` (`objectHistory.js:1-7`); `saveHistory` (`App.jsx:1900-1905`) appends to an **unbounded** array (68 call sites; fires on drag start, field focus, panel edits…). Each snapshot re-serializes every image data URL. Cost = edits × images × payload, retained for the session, plus a `Map` keyed by the snapshot strings themselves (`historySelectionSnapshotsRef`). Undo/redo `JSON.parse` the entire string per step. Image-bearing snapshots are never deduped or capped (the background remover's internal alpha history — capped at 12 entries/32 MB — is the only bounded history in the app).

### 2.3 Multiplicative string copies in persistence paths

At steady state one image's base64 simultaneously exists as: state string + `projectSnapshot` memo string + recovery localStorage string (×2 via `pages`) + named-projects string (×2) + QPM string on save + clipboard-ref copy if copied + every history/redo snapshot. The recovery effect additionally **parses the snapshot string back to an object and re-stringifies it** (`App.jsx:6016-6027`), doubling that work on the main thread after every edit (debounced 850 ms, but the stringify itself is the expensive part).

### 2.4 localStorage quota breaks autosave/projects for large images (confirmed by code + arithmetic)

Recovery (`projectRecovery.js:15-22`) and named projects (`projectStorage.js:22-31`) are localStorage-backed (typical quota 5–10 MB). Any image whose duplicated base64 exceeds quota — roughly >2–3 MB of image data — makes recovery writes fail with `QuotaExceededError` (caught; status text shown; autosave silently lost) while the multi-hundred-MB stringify cost is still paid on every edit. IndexedDB is used only for templates, fonts, file handles, and ICC profiles — **never for poster image assets**.

### 2.5 Full-resolution retention with zero import-time processing

No caps, no downscale, no proxy: a 40 MP photo is retained bit-for-bit and fed to two `<img>` layers (×2 decode/paint/filter surfaces), duplicated objects, and every serialization. Original `File`/`Blob` is discarded after `readAsDataURL`, forcing base64 (+33%) as the only representation.

### 2.6 What is *not* the primary problem: decoding / pixel count

A 48 MP PNG with a 1.1 MB file inserted and decoded in ~**1.06 s** with JS heap +18 MB (decoded bitmap lives in native image memory, excluded from `performance.memory`). Frame probes after insert were healthy in all non-crash cases (max frame delta 7–8 ms). **File size (→ string copies) dominates; pixel count alone does not freeze the editor.** Caveat: decoded bitmaps still consume native/GPU memory (~4 bytes/px/layer) which JS-heap measurement cannot see — see §5 limitations.

## 3. Potential memory bottlenecks (ranked)

| # | Bottleneck | Evidence | Severity |
|---|---|---|---|
| 1 | Render-path `JSON.stringify(captureProject())` with `pages` duplication | Measured crash (200 MB) + 12.6 s stall / 848 MB heap (69 MB) | Critical |
| 2 | Unbounded history/redo JSON snapshots incl. data URLs | Code (`objectHistory.js`, `App.jsx:1900-1905`); heap growth after undo measured | Critical |
| 3 | Base64 as sole in-memory representation (×~1.33 + discard of Blob) | Code (`App.jsx:4934` etc.); heap ≈12× file size measured | High |
| 4 | Recovery parse→re-stringify churn + localStorage quota ceiling | Code (`App.jsx:6016-6027`); quota arithmetic | High |
| 5 | `captureProject()` duplicating current page via `pages` | Code (`App.jsx:5432-5435`) | High (multiplier on #1–#4) |
| 6 | Double-layer full-res `<img>` render (art + control) | Code (`App.jsx:7190, 7204, 6600`) | Medium |
| 7 | Export: per-image full-res decode + full-canvas layer canvases + PDF byte copies | Code (`App.jsx:6113-6139, 6171-6176`; `pdfExport.js`) | Medium (transient spikes) |
| 8 | Background remover full-res output re-encode | Code (`BackgroundRemover.jsx:537-578`) | Medium (transient) |
| 9 | Clipboard ref holding a full stringified copy indefinitely | Code (`App.jsx:1156-1161`) | Low–Medium |

## 4. Relevant files and functions

| File | Functions / lines | Role in problem |
|---|---|---|
| `src/App.jsx` | `insertImageFile:4904`, `uploadBackgroundImage:5009`, `uploadTextFillImage:5021` | Base64 ingestion, no caps |
| `src/App.jsx` | `projectSnapshot:1332`, recovery effect `:6016-6027` | Render-path stringify; parse+re-stringify churn |
| `src/App.jsx` | `saveHistory:1900`, undo/redo `:1975-2001` | Unbounded JSON snapshots |
| `src/App.jsx` | `captureProject:5432` | `pages` duplication multiplier |
| `src/App.jsx` | `renderCanvasObject:6492`, layers `:7190/:7204` | Double full-res `<img>` render |
| `src/App.jsx` | `downloadPoster:6048`, layers `:6171`, preview `:6429` | Export decode + layer canvases |
| `src/utils/objectHistory.js` | `:1-7` | Snapshot = full JSON string |
| `src/utils/projectRecovery.js` | `:15-22` | localStorage autosave (quota) |
| `src/utils/projectStorage.js` | `:22-31` | Named projects in localStorage (quota) |
| `src/utils/projectFileManager.js` | `:5-7` | QPM pretty-printed JSON with data URLs |
| `src/utils/templateStorage.js` | IndexedDB templates | Full project + preview stored |
| `src/utils/documentUnits.js` | `:4-6, 54-76` | Export caps (18 MP / 16384) — already adequate |
| `src/components/BackgroundRemover.jsx` | `:12, 537-578` | ≤5 MP editing, full-res output |
| `src/utils/imageFilters.js` | `:31-36` | CSS filter strings (not a bottleneck) |

## 5. Performance measurements and testing limitations

Generated images (temp dir, deleted after; reproducible with a small Node BMP/PNG writer): BMP = uncompressed rows, PNG = zlib gradient.

| Case | File | Pixels | Upload→render | JS heap after insert | After undo | Outcome |
|---|---|---|---|---|---|---|
| Small PNG | 0.07 MB | 800×600 (0.5 MP) | 0.74 s | 23 MB (base 20) | 22 MB | OK |
| BMP | 14.9 MB | 2600×2000 (5.2 MP) | 2.96 s | **203 MB** | 313 MB | OK, heavy |
| PNG gradient | 1.09 MB | 8000×6000 (48 MP) | 1.06 s | **38 MB** | 48 MB | OK (pixels ≠ freeze) |
| BMP | 68.7 MB | 6000×4000 (24 MP) | **12.6 s** | **848 MB** | **1806 MB** | Severe lag/heap |
| BMP | 200 MB | 10000×7000 (70 MP) | — | — | — | **Crash: `RangeError: Invalid string length` at `App.jsx:1332`** |

Undo remained functional in all non-crash cases (image removed after 2 presses: nudge + insert). Frame probes (8× rAF) after insert were healthy (max delta 7–8 ms) whenever the app survived.

**Limitations / not measured**

- JS heap (`performance.memory`) excludes decoded bitmaps (native/GPU memory, ~4 B/px × layers). Total process memory for the 48 MP case is therefore understated; only JS-string growth is quantified.
- Synthetic BMPs are worst-case for file size per pixel; real JPEGs compress far better (a 200 MB *file* in practice is rare — most "huge" user files are 20–80 MB JPEGs with 50–100 MP). The crash threshold is about serialized string length, so a ~150 MB+ file of any format reaches it via duplication.
- Export (PNG/PDF) duration/memory with large images was assessed statically only — not measured. Background-remover freeze magnitude likewise static (bounded working set; full-res output encode is the risk).
- Single-image cases only; multi-image compounding follows arithmetically from §3 but was not separately measured. Headless Edge, desktop viewport, warm dev-server cache.
- Two early PNG measurements were discarded (invalid generated PNGs — missing IDAT framing — then regenerated correctly); final numbers above are from valid files.

## 6. Recommended optimization architecture

Principle: **image bytes exist exactly once as a `Blob`; everything else holds references.** QPM files remain the interchange format (embed on save only).

**Phase A — stop the bleeding (no format change, low risk)**
1. Store uploads as `Blob` + `URL.createObjectURL` (revoked on replace/remove); objects reference an asset id instead of a data URL. Keeps full quality, removes +33% base64 and most string copies.
2. History snapshots store object graphs **without image payloads** (asset refs) — e.g. replace `src` with `{assetId}` in `serializeObjectSnapshot`; cap history (e.g. 50 entries / byte budget) like the background remover already does locally.
3. Remove `projectSnapshot` stringify from render: compute recovery payload lazily in the debounce effect (idle callback), from the snapshot string directly (no parse→re-stringify). Fix `captureProject` duplication for serialization paths (don't embed current page twice) — verify QPM open compatibility first.
4. Move recovery + named projects off localStorage quota path for payloads (Phase C store) — interim: catch quota and skip (already caught) but stop paying stringify cost when over budget.

**Phase B — preview proxies (editor responsiveness)**
5. At import, generate a display proxy (≤~2000 px long edge) via `createImageBitmap(file, {resizeWidth/Height})` → `OffscreenCanvas`/`canvas.toBlob` → blob URL for the editor `<img>`s; keep the original blob as the archival asset for export/crop/bg-removal. Add `decoding="async"`. Single-render the art layer where interaction isn't needed (evaluate dropping the duplicate `<img>`).
6. Capture `naturalWidth/Height` at import (needed for correct aspect/crop without decode).

**Phase C — durable asset store**
7. IndexedDB (or OPFS where available) asset store keyed by id: original blobs + proxies. Recovery/projects/templates store asset ids; QPM save embeds asset bytes at save time (streamed blob→dataURL only then, or multipart container if a format bump is ever approved); QPM open materializes assets into the store. This removes localStorage quota as a ceiling and makes autosave cheap (metadata-only writes).

**Phase D — heavy operations (only if Phase A–C measurements still show stalls)**
8. Background removal / crop-apply on proxies with full-res alpha transfer in a Web Worker; export decode-once cache per asset; evaluate tiled rendering only with evidence of GPU-memory pressure at 70 MP+.

No new dependencies required: `createImageBitmap`, `OffscreenCanvas`, IndexedDB, and blob URLs are platform APIs already available in target browsers (verify Safari fallbacks during Phase B).

## 7. Proposed implementation phases & acceptance

| Phase | Contents | Acceptance (re-run this audit harness) |
|---|---|---|
| A | Blob/URL state + asset refs in history + lazy recovery stringify + de-duplicated serialization | 200 MB BMP inserts without crash; editor responsive <2 s; heap <150 MB; 20 edits heap growth <50 MB |
| B | Import proxies via `createImageBitmap`, `decoding="async"`, dimension capture | 70 MP image drags/filters at display rate; export still full-res |
| C | IndexedDB asset store; recovery/projects/templates reference assets; QPM embed-on-save | Reload persistence for ≥100 MB files; autosave succeeds; QPM round-trip byte-identical assets |
| D | Workerized bg-removal/crop-apply; export decode cache | BG removal on 24 MP+ without >200 ms frame stalls |

## 8. Risks and compatibility considerations

- **Blob URL lifetime discipline** is the main new hazard: revoking a URL still referenced by history/clipboard/undo snapshots breaks renders. Asset-id indirection (Phase A/C) must precede revocation.
- **Safari/WebKit:** `createImageBitmap` resize options and `OffscreenCanvas` support are newer; Phase B needs feature detection + `<img>` fallback (full-res decode, still correct).
- **Animated GIF/WebP:** keep original blob untouched (no transcode) to preserve animation and quality; proxies are static first-frame only — acceptable for editor display, must not leak into export.
- **QPM compatibility:** embed-on-save must reproduce today's file semantics (data URLs) byte-for-byte so old builds open new files; verify with existing QPM fixtures before changing `captureProject`.
- **Undo semantics:** ref-based snapshots must restore replaced/deleted assets; asset store needs reachability (don't GC assets referenced by history/clipboard).
- **Quota:** IndexedDB is far roomier than localStorage but still quota-managed; surface usage/errors instead of failing silently.
- **Print export** needs true full-res pixels — proxies must be display-only; the ≤18 MP export cap already bounds output canvas cost.

## 9. Exact files to modify in the next phase

| File | Changes |
|---|---|
| `src/utils/imageAssetStore.js` *(new)* | Blob→asset-id store (in-memory Phase A; IndexedDB Phase C), proxy generation via `createImageBitmap`, URL lifecycle |
| `src/utils/objectHistory.js` | Ref-based snapshots (strip payloads, cap entries/bytes) |
| `src/utils/projectRecovery.js` | Metadata+refs payload; no parse/re-stringify churn |
| `src/utils/projectStorage.js` | Reference assets instead of embedded payloads |
| `src/utils/projectFileManager.js` | Embed asset bytes on save; materialize on open (compat-verified) |
| `src/utils/templateStorage.js` | Store asset refs (templates currently embed full projects) |
| `src/App.jsx` | `insertImageFile`/`uploadBackgroundImage`/`uploadTextFillImage` (blob ingestion + dimensions + proxy), `saveHistory`, `projectSnapshot`/recovery effect (lazy), `captureProject` (de-duplicate), `renderCanvasObject` (proxy `<img>`, `decoding="async"`), `downloadPoster` (decode originals by asset id), clipboard clone paths |
| `src/components/BackgroundRemover.jsx` | Operate on proxy; full-res only if Phase D approved |
| `src/components/ImageCropEditor.jsx` | Use captured dimensions instead of decode-for-size |

No changes needed to `documentUnits.js` export caps, `imageFilters.js`, Phase 3/4 color code, or `package.json` (no new dependencies).

---

*Confirmed vs suspected:* §2.1–2.5 and the measurement table are confirmed (measured or stack-traced). Export/bg-remover costs, multi-image compounding rates, GPU/native bitmap pressure, and non-Edge browser behavior are assessed from code and flagged as not directly measured.
