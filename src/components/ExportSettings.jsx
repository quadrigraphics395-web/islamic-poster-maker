import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { calculateRasterDimensions, convertPhysicalDimension, MAX_JPEG_DPI, MAX_PNG_DPI } from "../utils/rasterExport.js";
import { addJpegResolutionMetadata, addPngResolutionMetadata, addPngSrgbMetadata } from "../utils/rasterExport.js";
import "./ExportSettings.css";

const units = ["px", "in", "mm", "cm"];
const PREVIEW_MAX_WIDTH = 1800;
const PREVIEW_MAX_HEIGHT = 1300;

function RasterExportSettings({ initialFormat, onExport, onClose, onCmykPreview, onProfileChange, iccProfiles = [], iccProfilesLoading = false, iccProfilesError = "", selectedProfileId = "", documentWidthCss = 794, documentHeightCss = 1123 }) {
  const unitDefault = "in";
  const [format, setFormat] = useState(initialFormat === "jpg" ? "jpg" : "png");
  const [unit, setUnit] = useState(unitDefault);
  const [width, setWidth] = useState(String(Number((documentWidthCss / 96).toFixed(4))));
  const [height, setHeight] = useState(String(Number((documentHeightCss / 96).toFixed(4))));
  const [dpi, setDpi] = useState("300");
  const [scalePercent, setScalePercent] = useState("100");
  const [locked, setLocked] = useState(true);
  const [quality, setQuality] = useState(90);
  const [transparency, setTransparency] = useState(true);
  const [matte, setMatte] = useState("#ffffff");
  const [colorMode, setColorMode] = useState("rgb");
  const [profileId, setProfileId] = useState(selectedProfileId || iccProfiles.find((profile) => profile.isDefault)?.id || iccProfiles[0]?.id || "");
  const [renderingIntent, setRenderingIntent] = useState("relative");
  const [blackPointCompensation, setBlackPointCompensation] = useState(true);
  const [preview, setPreview] = useState(null);
  const [previewBusy, setPreviewBusy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [previewSize, setPreviewSize] = useState(0);
  const generation = useRef(0);
  const busyRef = useRef(false);
  const previewStageRef = useRef(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busyRef.current) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const stage = previewStageRef.current;
    if (!stage) return undefined;
    const handleWheel = (event) => {
      if (!event.deltaY) return;
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      const currentZoom = zoomRef.current;
      const nextZoom = Math.max(0.25, Math.min(8, currentZoom * Math.pow(1.2, -Math.max(-240, Math.min(240, delta)) / 100)));
      if (Math.abs(nextZoom - currentZoom) < 0.0001) return;
      const pointerX = event.clientX - rect.left - rect.width / 2;
      const pointerY = event.clientY - rect.top - rect.height / 2;
      const currentPan = panRef.current;
      const nextPan = {
        x: pointerX - ((pointerX - currentPan.x) / currentZoom) * nextZoom,
        y: pointerY - ((pointerY - currentPan.y) / currentZoom) * nextZoom,
      };
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, []);

  const dimensions = useMemo(() => {
    try {
      const result = calculateRasterDimensions({ width, height, unit, dpi, format });
      return { ...result, error: "" };
    }
    catch (error) { return { error: error.message }; }
  }, [width, height, unit, dpi, format]);
  useEffect(() => {
    if (selectedProfileId && iccProfiles.some((profile) => profile.id === selectedProfileId)) {
      setProfileId(selectedProfileId);
      return;
    }
    if (!iccProfiles.length) return;
    setProfileId((current) => iccProfiles.some((profile) => profile.id === current)
      ? current
      : (iccProfiles.find((profile) => profile.isDefault)?.id ?? iccProfiles[0].id));
  }, [iccProfiles, selectedProfileId]);
  const selectedProfileName = iccProfiles.find((profile) => profile.id === profileId)?.name;

  function changePreviewZoom(nextZoom, focalX = 0, focalY = 0) {
    const currentZoom = zoomRef.current;
    const zoomValue = Math.max(0.25, Math.min(8, nextZoom));
    const currentPan = panRef.current;
    const nextPan = {
      x: focalX - ((focalX - currentPan.x) / currentZoom) * zoomValue,
      y: focalY - ((focalY - currentPan.y) / currentZoom) * zoomValue,
    };
    zoomRef.current = zoomValue;
    panRef.current = nextPan;
    setZoom(zoomValue);
    setPan(nextPan);
  }

  function resetPreviewZoom() {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function startPreviewPan(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, pan: panRef.current };
  }

  function movePreviewPan(event) {
    if (!dragRef.current) return;
    const nextPan = { x: dragRef.current.pan.x + event.clientX - dragRef.current.x, y: dragRef.current.pan.y + event.clientY - dragRef.current.y };
    panRef.current = nextPan;
    setPan(nextPan);
  }

  function endPreviewPan() { dragRef.current = null; }

  function changeUnit(next) {
    try {
      setWidth(String(Number(convertPhysicalDimension(width, unit, next).toFixed(next === "px" ? 2 : 4))));
      setHeight(String(Number(convertPhysicalDimension(height, unit, next).toFixed(next === "px" ? 2 : 4))));
    } catch { /* Invalid in-progress values remain editable. */ }
    setUnit(next);
  }

  function changeWidth(value) {
    setWidth(value);
    if (Number.isFinite(Number(value)) && Number(value) > 0) {
      const original = convertPhysicalDimension(documentWidthCss / 96, "in", unit);
      setScalePercent(String(Number((Number(value) / original * 100).toFixed(2))));
    }
    if (!locked || !Number.isFinite(Number(value)) || Number(value) <= 0) return;
    setHeight(String(Number((Number(value) * Number(height) / Number(width)).toFixed(4))));
  }

  function changeHeight(value) {
    setHeight(value);
    if (!locked || !Number.isFinite(Number(value)) || Number(value) <= 0) return;
    setWidth(String(Number((Number(value) * Number(width) / Number(height)).toFixed(4))));
  }

  function applyScale(value) {
    const percent = Number(value);
    if (!Number.isFinite(percent) || percent <= 0) { setScalePercent(value); return; }
    setScalePercent(value);
    const originalWidth = documentWidthCss / 96;
    const originalHeight = documentHeightCss / 96;
    setWidth(String(Number(convertPhysicalDimension(originalWidth * percent / 100, "in", unit).toFixed(4))));
    setHeight(String(Number(convertPhysicalDimension(originalHeight * percent / 100, "in", unit).toFixed(4))));
  }

  const makeOptions = useCallback((targetWidth, targetHeight) => {
    const opaque = format === "jpg" || !transparency;
    return {
      mode: opaque ? "custom" : "transparent",
      color: matte,
      scope: "page",
      pixelWidth: targetWidth,
      pixelHeight: targetHeight,
      dpi: Number(dpi),
      quality: quality / 100,
      colorMode: format === "jpg" ? colorMode : "rgb",
      profileId: format === "jpg" ? profileId : "",
      renderingIntent,
      blackPointCompensation,
    };
  }, [blackPointCompensation, colorMode, dpi, format, matte, profileId, quality, renderingIntent, transparency]);

  useEffect(() => {
    const request = ++generation.current;
    if (dimensions.error) {
      const invalidTimer = setTimeout(() => { setPreview(null); setPreviewSize(0); setPreviewBusy(false); }, 0);
      return () => clearTimeout(invalidTimer);
    }
    const scale = Math.min(1, PREVIEW_MAX_WIDTH / dimensions.pixelWidth, PREVIEW_MAX_HEIGHT / dimensions.pixelHeight);
    const previewWidth = Math.max(1, Math.round(dimensions.pixelWidth * scale));
    const previewHeight = Math.max(1, Math.round(dimensions.pixelHeight * scale));
    const timer = setTimeout(() => {
      setPreviewBusy(true);
      onExport(format, makeOptions(previewWidth, previewHeight), async (canvas) => {
        if (request !== generation.current) return;
        try {
          let blob;
          if (format === "jpg" && colorMode === "cmyk" && profileId && onCmykPreview) {
            blob = await onCmykPreview(canvas, profileId, renderingIntent, blackPointCompensation, quality / 100, Number(dpi));
          } else if (format === "jpg") {
            blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality / 100));
            if (blob) {
              const bytes = new Uint8Array(await blob.arrayBuffer());
              blob = new Blob([addJpegResolutionMetadata(bytes, Number(dpi))], { type: "image/jpeg" });
            }
          } else {
            blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
            if (blob) {
              const bytes = new Uint8Array(await blob.arrayBuffer());
              blob = new Blob([addPngSrgbMetadata(addPngResolutionMetadata(bytes, Number(dpi)))], { type: "image/png" });
            }
          }
          if (!blob) throw new Error("The preview image could not be encoded.");
          if (request !== generation.current) return;
          const source = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error || new Error("The preview image could not be read."));
            reader.readAsDataURL(blob);
          });
          if (request !== generation.current) return;
          setPreview({
            source,
            key: request,
            dpi: Number(dpi),
            quality: format === "jpg" ? quality : null,
            sourcePixels: `${dimensions.pixelWidth}x${dimensions.pixelHeight}`,
            width: previewWidth,
            height: previewHeight,
            format: format === "jpg" ? "jpeg" : "png",
            colorMode: format === "jpg" ? colorMode : "rgb",
          });
          setPreviewSize(blob.size);
          setPreviewBusy(false);
        } catch (error) {
          if (request === generation.current) { setResult(error.message); setPreviewBusy(false); }
        }
      }, (error) => {
        if (request === generation.current) { setResult(error.message); setPreviewBusy(false); }
      }, true);
    }, 240);
    return () => clearTimeout(timer);
  }, [format, width, height, unit, dpi, quality, transparency, matte, colorMode, profileId, renderingIntent, blackPointCompensation, dimensions.error, dimensions.pixelWidth, dimensions.pixelHeight, makeOptions, onExport, onCmykPreview]);

  async function exportFile() {
    if (busyRef.current || dimensions.error) return;
    busyRef.current = true;
    setBusy(true);
    setResult("");
    try {
      if (format === "jpg" && colorMode === "cmyk" && (!profileId || !iccProfiles.some((profile) => profile.id === profileId))) throw new Error("Import a CMYK ICC profile in Page Setup before exporting CMYK JPEG.");
      const exported = await new Promise((resolve, reject) => onExport(format, { ...makeOptions(dimensions.pixelWidth, dimensions.pixelHeight), onComplete: resolve }, null, reject));
      setResult(`Exported ${format.toUpperCase()} · ${exported?.size ? `${(exported.size / 1024 / 1024).toFixed(2)} MB` : "complete"}`);
    } catch (error) {
      setResult(error.message || "Export failed. Try smaller output dimensions.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return <div className="export-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="export-dialog export-dialog-pro" role="dialog" aria-modal="true" aria-labelledby="export-dialog-title">
      <header className="export-dialog-header"><div><span>RASTER OUTPUT</span><h2 id="export-dialog-title">Export poster</h2></div><button type="button" className="export-dialog-close" aria-label="Close export settings" disabled={busy} onClick={onClose}>×</button></header>
      <div className="export-dialog-body">
        <section className="export-preview-column" aria-label="Export preview">
          <div className="export-preview-heading"><strong>{format === "jpg" && colorMode === "cmyk" && profileId ? "CMYK soft proof on sRGB display" : "Artwork preview"}</strong><span>{format.toUpperCase()} · {format === "jpg" && colorMode === "cmyk" ? `${selectedProfileName ?? "Choose a CMYK profile"} · ${renderingIntent}` : "RGB"} · {dimensions.error ? "Invalid size" : `${dimensions.pixelWidth} × ${dimensions.pixelHeight} px`}</span></div>
          <div className="export-preview-stage" ref={previewStageRef} data-preview-zoom={Math.round(zoom * 100)} data-preview-pan-x={pan.x} data-preview-pan-y={pan.y} onPointerDown={startPreviewPan} onPointerMove={movePreviewPan} onPointerUp={endPreviewPan} onPointerCancel={endPreviewPan} aria-label="Poster preview. Use the mouse wheel to zoom around the pointer and drag to pan.">
            {preview && <img className="export-preview-image" src={preview.source} alt="Preview of the poster artwork to export" draggable="false" data-preview-render-key={preview.key} data-preview-dpi={preview.dpi} data-preview-quality={preview.quality ?? ""} data-preview-source-pixels={preview.sourcePixels} data-preview-pixels={`${preview.width}x${preview.height}`} data-preview-format={preview.format} data-preview-color-mode={preview.colorMode} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} />}
            {previewBusy && <div className="export-preview-loading" role="status">Rendering preview…</div>}
            {!preview && !previewBusy && <div className="export-preview-loading export-preview-error">{dimensions.error || "Preview could not be rendered."}</div>}
          </div>
          <div className="export-preview-tools"><button type="button" onClick={resetPreviewZoom}>Fit preview</button><button type="button" onClick={resetPreviewZoom}>100%</button><button type="button" onClick={() => changePreviewZoom(zoom / 1.2)}>Zoom out</button><button type="button" onClick={() => changePreviewZoom(zoom * 1.2)}>Zoom in</button><button type="button" onClick={() => changePreviewZoom(1.5)}>150%</button><span aria-live="polite">{Math.round(zoom * 100)}% · scroll to zoom</span></div>
          <div className="export-summary"><strong>{format.toUpperCase()} · {format === "jpg" && colorMode === "cmyk" ? "CMYK" : "RGB"}{format === "jpg" ? ` · ${quality}% quality` : ` · ${transparency ? "transparent" : "opaque"}`}</strong><span>{dimensions.error ? dimensions.error : `${dimensions.pixelWidth} × ${dimensions.pixelHeight} px · ${Number(width).toFixed(2)} × ${Number(height).toFixed(2)} ${unit} · ${dpi} DPI`}</span><span>Approx. preview file size: {previewSize ? `${(previewSize / 1024).toFixed(0)} KB (scaled preview)` : "calculating…"}</span></div>
        </section>
        <aside className="export-settings-panel" aria-label="Export settings">
          <fieldset className="export-setting-group"><legend>Format</legend><div className="export-format-switch" role="group" aria-label="Export format">{[["jpg", "JPEG"], ["png", "PNG"]].map(([value, label]) => <button key={value} type="button" aria-pressed={format === value} className={format === value ? "is-active" : ""} disabled={busy} onClick={() => setFormat(value)}>{label}</button>)}</div><p className="export-help">RGB color output using the browser’s native canvas encoder.</p></fieldset>
          {format === "jpg" ? <fieldset className="export-setting-group"><legend>JPEG settings</legend><label className="export-control"><span>Quality <b>{quality}%</b></span><input aria-label="JPEG quality" type="range" min="10" max="100" value={quality} disabled={busy} onChange={(event) => setQuality(Number(event.target.value))} /></label><div className="export-presets">{[[60, "Low"], [80, "Medium"], [90, "High"], [100, "Maximum"]].map(([value, label]) => <button type="button" key={value} aria-pressed={quality === value} onClick={() => setQuality(value)}>{label}</button>)}</div><label className="export-control"><span>Matte color</span><input aria-label="JPEG matte color" type="color" value={matte} disabled={busy} onChange={(event) => setMatte(event.target.value)} /></label><p className="export-help">JPEG has no transparency. Anti-aliasing is always enabled by the canvas rasterizer.</p></fieldset> : <fieldset className="export-setting-group"><legend>PNG settings</legend><label className="export-check"><input type="checkbox" checked={transparency} disabled={busy} onChange={(event) => setTransparency(event.target.checked)} />Preserve transparency</label>{!transparency && <label className="export-control"><span>Matte color</span><input aria-label="PNG matte color" type="color" value={matte} disabled={busy} onChange={(event) => setMatte(event.target.value)} /></label>}<p className="export-help">PNG compression and interlacing are controlled by the browser encoder and are not exposed here.</p></fieldset>}
          <fieldset className="export-setting-group"><legend>Dimensions &amp; resolution</legend><label className="export-control"><span>Units</span><select aria-label="Dimension units" value={unit} disabled={busy} onChange={(event) => changeUnit(event.target.value)}>{units.map((value) => <option key={value} value={value}>{value === "px" ? "Pixels" : value === "in" ? "Inches" : value === "mm" ? "Millimeters" : "Centimeters"}</option>)}</select></label><div className="export-size-row"><label className="export-control"><span>Width</span><input aria-label="Export width" inputMode="decimal" value={width} disabled={busy} onChange={(event) => changeWidth(event.target.value)} /></label><button className="export-lock" type="button" aria-label={locked ? "Unlock aspect ratio" : "Lock aspect ratio"} aria-pressed={locked} onClick={() => setLocked(!locked)}>{locked ? "🔒" : "↔"}</button><label className="export-control"><span>Height</span><input aria-label="Export height" inputMode="decimal" value={height} disabled={busy} onChange={(event) => changeHeight(event.target.value)} /></label></div><div className="export-scale-row"><label className="export-control"><span>Scale (%)</span><input aria-label="Export scale percentage" type="number" min="1" max="1000" value={scalePercent} disabled={busy} onChange={(event) => applyScale(event.target.value)} /></label><button type="button" onClick={() => applyScale("100")}>Original size · 100%</button></div><label className="export-control"><span>Resolution (DPI)</span><input aria-label="Export resolution DPI" type="number" min="1" max={format === "jpg" ? MAX_JPEG_DPI : MAX_PNG_DPI} step="1" inputMode="numeric" value={dpi} disabled={busy} onChange={(event) => setDpi(event.target.value)} /></label>{dimensions.error && <p className="export-validation" role="alert">{dimensions.error}</p>}</fieldset>
          <fieldset className="export-setting-group"><legend>Color management</legend>
            {format === "jpg" ? <>
              <label className="export-control"><span>JPEG color mode</span><select aria-label="JPEG color mode" value={colorMode} disabled={busy} onChange={(event) => setColorMode(event.target.value)}><option value="rgb">RGB · sRGB</option><option value="cmyk">CMYK · ICC managed</option></select></label>
              {colorMode === "cmyk" && <>
                <label className="export-control"><span>Output ICC profile</span><select aria-label="CMYK output ICC profile" value={profileId} disabled={busy || iccProfilesLoading || !iccProfiles.length} onChange={(event) => { setProfileId(event.target.value); onProfileChange?.(event.target.value); }}><option value="">Choose a CMYK profile</option>{iccProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}{profile.isDefault ? " · built-in default" : ""}</option>)}</select></label>
                {iccProfilesLoading && <p className="export-help" role="status">Loading imported CMYK profiles…</p>}
                {!iccProfilesLoading && iccProfilesError && <p className="export-validation" role="alert">CMYK profile storage or the built-in profile could not be loaded: {iccProfilesError}</p>}
                {!iccProfilesLoading && !iccProfilesError && !iccProfiles.length && <p className="export-validation" role="alert">No CMYK profile is available. Retry loading the built-in profile or import a printer profile in Page Setup.</p>}
                <details className="export-advanced"><summary>Advanced color controls</summary><label className="export-control"><span>Rendering intent</span><select aria-label="Export rendering intent" value={renderingIntent} disabled={busy} onChange={(event) => setRenderingIntent(event.target.value)}>{[["relative", "Relative colorimetric"], ["perceptual", "Perceptual"], ["saturation", "Saturation"], ["absolute", "Absolute colorimetric"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="export-check"><input type="checkbox" checked={blackPointCompensation} disabled={busy || renderingIntent === "absolute"} onChange={(event) => setBlackPointCompensation(event.target.checked)} />Black point compensation</label></details>
                <p className="export-help">The built-in CGATS21 CRPC4 profile is a general CMYK print reference. Choose your printer’s profile for a closer match to its paper and ink. The selected profile is embedded in the JPEG; the on-screen proof is an approximation.</p>
              </>}
              {colorMode === "rgb" && <p className="export-help">RGB JPEG uses the browser canvas encoder and its sRGB profile behavior. Quality and matte settings apply. DPI is written to JFIF metadata.</p>}
            </> : <p className="export-help">RGB/RGBA PNG uses standard sRGB metadata. Transparency is preserved when enabled; standard PNG export is not offered as CMYK. DPI is written to pHYs metadata.</p>}
          </fieldset>
        </aside>
      </div>
      <footer className="export-dialog-footer"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="export-dialog-primary" disabled={busy || Boolean(dimensions.error) || (format === "jpg" && colorMode === "cmyk" && (!profileId || !iccProfiles.some((profile) => profile.id === profileId)))} onClick={exportFile}>{busy ? "Exporting…" : `Export ${format.toUpperCase()}`}</button></footer>
      {result && <p className="export-result" role="status">{result}</p>}
      {busy && <p className="export-progress" role="status">Rendering {dimensions.pixelWidth} × {dimensions.pixelHeight} pixels at {dpi} DPI…</p>}
    </section>
  </div>;
}

function PdfExportSettings({ onExport, onClose, printResolution }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function exportPdf() {
    setBusy(true);
    setResult("");
    try {
      await new Promise((resolve, reject) => onExport("pdf", { mode: "poster", color: "#ffffff", scope: "page", qualityKey: "high", onComplete: resolve }, null, reject));
      setResult("PDF export complete.");
    } catch (error) {
      setResult(error.message || "PDF export failed.");
    } finally { setBusy(false); }
  }
  return <div className="export-dialog-backdrop"><section className="export-dialog export-pdf-dialog" role="dialog" aria-modal="true" aria-labelledby="export-dialog-title"><header className="export-dialog-header"><div><span>DOCUMENT OUTPUT</span><h2 id="export-dialog-title">Export poster</h2></div><button type="button" className="export-dialog-close" aria-label="Close export settings" disabled={busy} onClick={onClose}>×</button></header><div className="export-pdf-copy"><strong>PDF · one page</strong><p>Uses the document’s physical page size and rasterizes artwork at {printResolution} DPI, preserving the editor’s Urdu and Arabic shaping.</p></div><footer className="export-dialog-footer"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="export-dialog-primary" disabled={busy} onClick={exportPdf}>{busy ? "Exporting…" : "Download PDF"}</button></footer>{result && <p className="export-result" role="status">{result}</p>}</section></div>;
}

function SvgExportSettings({ onExport, onClose }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function exportSvg() {
    setBusy(true);
    setResult("");
    try {
      await new Promise((resolve, reject) => onExport("svg", { mode: "poster", color: "#ffffff", scope: "page", onComplete: resolve }, null, reject));
      setResult("SVG export complete.");
    } catch (error) { setResult(error.message || "SVG export failed."); }
    finally { setBusy(false); }
  }
  return <div className="export-dialog-backdrop"><section className="export-dialog export-pdf-dialog" role="dialog" aria-modal="true" aria-labelledby="export-dialog-title"><header className="export-dialog-header"><div><span>VECTOR OUTPUT</span><h2 id="export-dialog-title">Export poster</h2></div><button type="button" className="export-dialog-close" aria-label="Close export settings" disabled={busy} onClick={onClose}>×</button></header><div className="export-pdf-copy"><strong>SVG output</strong><p>Uses the existing SVG export route for the current document.</p></div><footer className="export-dialog-footer"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="export-dialog-primary" disabled={busy} onClick={exportSvg}>{busy ? "Exporting…" : "Download SVG"}</button></footer>{result && <p className="export-result" role="status">{result}</p>}</section></div>;
}

export default function ExportSettings(props) {
  if (props.initialFormat === "pdf") return <PdfExportSettings {...props} />;
  if (props.initialFormat === "svg") return <SvgExportSettings {...props} />;
  return <RasterExportSettings {...props} />;
}
