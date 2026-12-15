import { useEffect, useMemo, useRef, useState } from "react";
import { IMAGE_TRACE_PRESETS, presetTraceOptions } from "../utils/bitmapTrace.js";
import { pathToSvg } from "../utils/vectorGeometry.js";

const fields = [
  ["detail", "Detail", 0, 100, 1], ["smoothing", "Smoothing", 0, 100, 1],
  ["cornerSmoothness", "Corner smoothing", 0, 100, 1], ["noiseReduction", "Noise reduction", 0, 10, 1],
  ["minimumRegionSize", "Minimum region", 1, 300, 1], ["pathSimplification", "Path simplification", 0, 8, 0.1],
  ["backgroundTolerance", "Background tolerance", 0, 100, 1],
];

function validateTraceResult(result) {
  if (!result || !["outline", "centerline"].includes(result.method)) return "The tracing worker returned no valid tracing method.";
  if (!Number.isInteger(result.width) || !Number.isInteger(result.height) || result.width < 1 || result.height < 1) return "The trace result has invalid dimensions.";
  if (!Array.isArray(result.regions) || !result.regions.length) return "No vector regions were found. Adjust the background or tracing settings.";
  if (!result.stats || !(Number(result.stats.pathCount) > 0) || !(Number(result.stats.nodeCount) > 0)) return "The trace result has invalid path statistics.";
  const paths = result.regions.flatMap((region) => Array.isArray(region.paths) ? region.paths : []);
  if (!paths.length) return "The trace result contains no editable paths.";
  for (const path of paths) {
    if (!Array.isArray(path.nodes) || path.nodes.length < (path.closed ? 3 : 2)) return "The trace result contains an incomplete path.";
    for (const node of path.nodes) {
      if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) return "The trace result contains invalid path coordinates.";
      for (const handle of [node.in, node.out]) if (handle && (!Number.isFinite(handle.x) || !Number.isFinite(handle.y))) return "The trace result contains invalid Bézier handles.";
    }
  }
  return "";
}

async function rasterizeSvgSource(source, sourceUrl, sourceWidth, sourceHeight) {
  let svgBlob = source instanceof Blob ? source : null;
  if (!svgBlob && sourceUrl) {
    const response = await fetch(sourceUrl);
    if (!response.ok) throw new Error(`The SVG source could not be read (${response.status}).`);
    svgBlob = await response.blob();
  }
  if (!svgBlob) throw new Error("SVG source data is unavailable for rasterization.");
  const svgDocument = new DOMParser().parseFromString(await svgBlob.text(), "image/svg+xml");
  const svg = svgDocument.documentElement;
  if (svg.localName !== "svg" || svgDocument.querySelector("parsererror")) throw new Error("The selected SVG file is malformed.");
  svg.querySelectorAll("script, foreignObject").forEach((element) => element.remove());
  for (const element of [svg, ...svg.querySelectorAll("*")]) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith("on") || name === "xml:base") element.removeAttribute(attribute.name);
      else if (["href", "xlink:href"].includes(name) && value && !value.startsWith("#") && !/^data:image\//i.test(value)) element.removeAttribute(attribute.name);
      else if (name === "style" && /url\(\s*['"]?(?!#|data:image\/)/i.test(value)) element.removeAttribute(attribute.name);
    }
  }
  svg.querySelectorAll("style").forEach((element) => {
    if (/@import|url\(\s*['"]?(?!#|data:image\/)/i.test(element.textContent ?? "")) element.remove();
  });
  const viewBox = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const naturalWidth = Number(sourceWidth) || Number.parseFloat(svg.getAttribute("width")) || (viewBox.length === 4 ? viewBox[2] : 512);
  const naturalHeight = Number(sourceHeight) || Number.parseFloat(svg.getAttribute("height")) || (viewBox.length === 4 ? viewBox[3] : 512);
  if (!(naturalWidth > 0 && naturalHeight > 0)) throw new Error("The SVG has no usable width or height.");
  svg.setAttribute("width", String(naturalWidth));
  svg.setAttribute("height", String(naturalHeight));
  const safeBlob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(safeBlob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, Math.sqrt(3_200_000 / (naturalWidth * naturalHeight)), 2600 / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("The browser could not create an SVG rasterization surface.");
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("The SVG could not be rasterized to PNG.");
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function startWorker(source, settings, quality, dimensions, handlers) {
  let worker;
  const fail = (error) => {
    worker?.terminate();
    handlers.onError?.(error?.message || "The trace worker could not start.");
  };
  try {
    worker = new Worker(new URL("../workers/bitmapTrace.worker.js", import.meta.url), { type: "module" });
    const id = `${Date.now()}-${Math.random()}`;
    worker.onmessage = (event) => {
      if (event.data.id !== id) return;
      try {
        if (event.data.type === "progress") handlers.onProgress?.(event.data);
        if (event.data.type === "result") { handlers.onResult?.(event.data.result); worker.terminate(); }
        if (event.data.type === "error") fail(new Error(event.data.message));
      } catch (error) { fail(error); }
    };
    worker.onerror = (event) => { event.preventDefault?.(); fail(new Error(event.message || "The trace worker stopped unexpectedly.")); };
    worker.onmessageerror = () => fail(new Error("The trace worker returned data the browser could not read."));
    worker.postMessage({ id, source, settings, quality, ...dimensions });
    return worker;
  } catch (error) {
    fail(error);
    return null;
  }
}

export default function ImageTraceDialog({ source, sourceUrl, sourceName, sourceType, sourceWidth, sourceHeight, cropRect, onApply, onClose }) {
  const [method, setMethod] = useState("outline");
  const [preset, setPreset] = useState("Line Art");
  const [settings, setSettings] = useState(() => presetTraceOptions("outline", "Line Art"));
  const [result, setResult] = useState(null);
  const [preparedSource, setPreparedSource] = useState(null);
  const [status, setStatus] = useState("Preparing preview…");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState(100);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [samplingBackground, setSamplingBackground] = useState(false);
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [removeColors, setRemoveColors] = useState([]);
  const [colorOverrides, setColorOverrides] = useState({});
  const workerRef = useRef(null);
  const sourceImageRef = useRef(null);
  const isSvgSource = /svg/i.test(`${sourceType ?? ""} ${sourceName ?? ""}`) || (typeof source === "string" && /^data:image\/svg\+xml/i.test(source));
  const presets = IMAGE_TRACE_PRESETS[method] ?? {};
  const previewPaths = useMemo(() => (result?.regions ?? []).map((region) => ({ ...region, color: colorOverrides[region.color] || region.color, d: pathToSvg(region.paths) })), [result, colorOverrides]);

  useEffect(() => {
    let cancelled = false;
    setPreparedSource(null);
    setResult(null);
    setError("");
    setProgress(0);
    setStatus(isSvgSource ? "Rasterizing SVG locally…" : "Preparing preview…");
    if (!isSvgSource) {
      setPreparedSource(source);
      return () => { cancelled = true; };
    }
    rasterizeSvgSource(source, sourceUrl, sourceWidth, sourceHeight)
      .then((blob) => { if (!cancelled) setPreparedSource(blob); })
      .catch((error) => {
        if (cancelled) return;
        setError(error.message || "SVG rasterization failed.");
        setStatus("SVG rasterization failed");
      });
    return () => { cancelled = true; };
  }, [source, sourceUrl, sourceType, sourceName, sourceWidth, sourceHeight, isSvgSource]);

  useEffect(() => {
    let timer;
    workerRef.current?.terminate();
    if (!preparedSource) return undefined;
    timer = setTimeout(() => {
      setError(""); setProgress(0); setStatus("Tracing preview…");
      workerRef.current = startWorker(preparedSource, { ...settings, method, removeColors, cropRect: isSvgSource ? null : cropRect }, "preview", { sourceWidth, sourceHeight }, {
        onProgress: (value) => { setProgress(value.progress); setStatus(value.message); },
        onResult: (value) => {
          const invalid = validateTraceResult(value);
          if (invalid) { setResult(null); setError(invalid); setStatus("Preview unavailable"); return; }
          setResult(value); setStatus("Preview ready");
        },
        onError: (message) => { setResult(null); setError(message); setStatus("Preview unavailable"); },
      });
    }, 240);
    return () => { clearTimeout(timer); workerRef.current?.terminate(); };
  }, [preparedSource, sourceWidth, sourceHeight, cropRect, isSvgSource, method, settings, removeColors]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const invalidatePreview = () => { setResult(null); setError(""); setStatus("Updating preview…"); };
  const chooseMethod = (next) => {
    invalidatePreview();
    const nextPreset = Object.keys(IMAGE_TRACE_PRESETS[next] ?? {})[0];
    setMethod(next); setPreset(nextPreset); setSettings(presetTraceOptions(next, nextPreset)); setRemoveColors([]);
  };
  const choosePreset = (next) => { invalidatePreview(); setPreset(next); setSettings((current) => presetTraceOptions(method, next, current)); };
  const change = (key, value) => { invalidatePreview(); setSettings((current) => ({ ...current, [key]: value })); };
  const toggleColor = (color) => { invalidatePreview(); setRemoveColors((current) => current.includes(color) ? current.filter((entry) => entry !== color) : [...current, color]); };
  const cancelTrace = () => { workerRef.current?.terminate(); workerRef.current = null; setBusy(false); onClose(); };
  const sampleBackground = (event) => {
    if (!samplingBackground || !sourceImageRef.current?.naturalWidth) return;
    const bounds = sourceImageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(sourceImageRef.current.naturalWidth - 1, Math.floor((event.clientX - bounds.left) / bounds.width * sourceImageRef.current.naturalWidth)));
    const y = Math.max(0, Math.min(sourceImageRef.current.naturalHeight - 1, Math.floor((event.clientY - bounds.top) / bounds.height * sourceImageRef.current.naturalHeight)));
    try {
      const canvas = document.createElement("canvas"); canvas.width = 1; canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(sourceImageRef.current, x, y, 1, 1, 0, 0, 1, 1);
      const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
      change("backgroundColor", `#${[red, green, blue].map((value) => value.toString(16).padStart(2, "0")).join("")}`);
      setSamplingBackground(false);
    } catch {
      setError("This image source does not allow browser color sampling. Choose a color with the picker instead.");
      setSamplingBackground(false);
    }
  };
  const apply = () => {
    setBusy(true); setError(""); setStatus("Creating final vectors…"); setProgress(0);
    workerRef.current?.terminate();
    workerRef.current = startWorker(preparedSource, { ...settings, method, removeColors, cropRect: isSvgSource ? null : cropRect }, "final", { sourceWidth, sourceHeight }, {
      onProgress: (value) => { setProgress(value.progress); setStatus(value.message); },
      onResult: (value) => {
        const invalid = validateTraceResult(value);
        if (invalid) { setBusy(false); setError(invalid); setStatus("Trace failed"); return; }
        setBusy(false);
        try {
          const applied = onApply({ ...value, regions: value.regions.map((region) => ({ ...region, color: colorOverrides[region.color] || region.color })) }, { keepOriginal, method });
          if (applied === false) { setError("The editor could not add the traced vector paths."); setStatus("Apply failed"); }
        } catch (applyError) { setError(applyError?.message || "The editor could not add the traced vector paths."); setStatus("Apply failed"); }
      },
      onError: (message) => { setBusy(false); setError(message); setStatus("Trace failed"); },
    });
  };

  return <div className="image-trace-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelTrace(); }}>
    <section className="image-trace-dialog" role="dialog" aria-modal="true" aria-labelledby="image-trace-title">
      <header className="image-trace-header"><div><h2 id="image-trace-title">Trace Bitmap</h2><p>{sourceName || "Selected image"} · processed locally on this device</p></div><button type="button" aria-label="Close trace dialog" onClick={cancelTrace}>×</button></header>
      <div className="image-trace-workspace">
        <aside className="image-trace-settings">
          <label>Method<select value={method} onChange={(event) => chooseMethod(event.target.value)}><option value="outline">Outline Trace</option><option value="centerline">Centerline Trace</option></select></label>
          <label>Preset<select value={preset} onChange={(event) => choosePreset(event.target.value)}>{Object.keys(presets).map((name) => <option key={name}>{name}</option>)}</select></label>
          {method === "outline" ? <>
            <label>Color mode<select value={settings.colorMode} onChange={(event) => change("colorMode", event.target.value)}><option value="color">Color</option><option value="grayscale">Grayscale</option><option value="mono">Black and white</option></select></label>
            {settings.colorMode !== "mono" && <label>Maximum colors <span>{settings.colors}</span><input type="range" min="2" max="32" value={settings.colors} onChange={(event) => change("colors", Number(event.target.value))} /></label>}
            {settings.colorMode === "mono" && <label>Threshold <span>{settings.threshold}</span><input type="range" min="0" max="255" value={settings.threshold} onChange={(event) => change("threshold", Number(event.target.value))} /></label>}
            <label className="trace-check"><input type="checkbox" checked={settings.mergeSimilarColors} onChange={(event) => change("mergeSimilarColors", event.target.checked)} />Merge similar colors</label>
            {settings.mergeSimilarColors && <label>Merge tolerance <span>{settings.mergeTolerance}</span><input type="range" min="0" max="100" value={settings.mergeTolerance} onChange={(event) => change("mergeTolerance", Number(event.target.value))} /></label>}
          </> : <>
            <label>Threshold <span>{settings.threshold}</span><input type="range" min="0" max="255" value={settings.threshold} onChange={(event) => change("threshold", Number(event.target.value))} /></label>
            <label>Foreground<select value={settings.foreground} onChange={(event) => change("foreground", event.target.value)}><option value="dark">Dark strokes</option><option value="light">Light strokes</option></select></label>
            <label>Stroke color<input type="color" value={settings.centerlineColor || "#171717"} onChange={(event) => change("centerlineColor", event.target.value)} /></label>
          </>}
          {fields.map(([key, label, min, max, step]) => <label key={key}>{label}<span>{settings[key]}</span><input aria-label={label} type="range" min={min} max={max} step={step} value={settings[key]} onChange={(event) => change(key, Number(event.target.value))} /></label>)}
          <label className="trace-check"><input type="checkbox" checked={settings.removeBackground} onChange={(event) => change("removeBackground", event.target.checked)} />Remove border background</label>
          {settings.removeBackground && <><label>Background color<input type="color" value={settings.backgroundColor} onChange={(event) => change("backgroundColor", event.target.value)} /></label><button type="button" className={samplingBackground ? "trace-sample-active" : ""} onClick={() => setSamplingBackground((current) => !current)}>{samplingBackground ? "Click the preview to sample" : "Sample from image"}</button><p className="image-trace-hint">Only matching background connected to the image edge is removed; enclosed counters remain.</p></>}
          <label className="trace-check"><input type="checkbox" checked={keepOriginal} onChange={(event) => setKeepOriginal(event.target.checked)} />Keep original bitmap</label>
        </aside>
        <main className="image-trace-preview-column">
          <div className={`image-trace-preview${samplingBackground ? " is-sampling" : ""}`} aria-label="Before and after trace preview" style={{ "--trace-zoom": zoom, "--trace-pan-x": `${panX}%`, "--trace-pan-y": `${panY}%` }} onClick={sampleBackground}>
            {sourceUrl && <img ref={sourceImageRef} src={sourceUrl} alt="Original bitmap" style={{ opacity: (100 - compare) / 100, ...(cropRect ? { width: `${100 / cropRect.width}%`, height: `${100 / cropRect.height}%`, left: `${-cropRect.x / cropRect.width * 100}%`, top: `${-cropRect.y / cropRect.height * 100}%`, maxWidth: "none", objectFit: "fill" } : {}) }} />}
            <svg viewBox={`0 0 ${result?.width || sourceWidth || 1} ${result?.height || sourceHeight || 1}`} preserveAspectRatio="none" aria-label="Vector trace preview" style={{ opacity: compare / 100 }}>
              <g>{previewPaths.map((region, index) => <path key={`${region.color}-${index}`} d={region.d} fill={method === "outline" ? region.color : "none"} fillRule="evenodd" stroke={method === "centerline" ? region.color : "none"} strokeWidth={method === "centerline" ? Math.max(1, result?.stats.averageStrokeWidth || 1) : 0} strokeLinecap="round" strokeLinejoin="round" />)}</g>
            </svg>
            <div className="image-trace-divider" style={{ left: `${compare}%` }} />
            {!result && <div className="image-trace-loading">{status}</div>}
          </div>
          <label className="image-trace-compare">Before / After <input aria-label="Before and after comparison" type="range" min="0" max="100" value={compare} onChange={(event) => setCompare(Number(event.target.value))} /></label>
          <div className="image-trace-navigation"><label>Zoom <input aria-label="Preview zoom" type="range" min="1" max="4" step="0.1" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label><label>Pan X <input aria-label="Preview horizontal pan" type="range" min="-50" max="50" value={panX} onChange={(event) => setPanX(Number(event.target.value))} /></label><label>Pan Y <input aria-label="Preview vertical pan" type="range" min="-50" max="50" value={panY} onChange={(event) => setPanY(Number(event.target.value))} /></label></div>
          <div className="image-trace-status" role="status"><span>{status}</span><progress max="100" value={progress} /></div>
          {error && <p className="image-trace-error" role="alert">{error}</p>}
          {result && <div className="image-trace-stats"><span>{result.stats.objectCount} paths</span><span>{result.stats.nodeCount} nodes</span><span>{result.stats.colorCount} colors</span><span>{result.stats.processingMs} ms preview</span></div>}
          {result?.warnings?.map((warning) => <p className="image-trace-hint" key={warning}>{warning}</p>)}
          {result?.regions?.length > 0 && <div className="image-trace-colors"><strong>Colors (edit or remove)</strong>{result.regions.map((region) => <div key={region.color} className={removeColors.includes(region.color) ? "is-removed" : ""}><input type="color" aria-label={`Change vector color ${region.color}`} value={colorOverrides[region.color] || region.color} onChange={(event) => setColorOverrides((current) => ({ ...current, [region.color]: event.target.value }))} /><span>{region.color}</span><button type="button" aria-label={`${removeColors.includes(region.color) ? "Restore" : "Remove"} color ${region.color}`} aria-pressed={removeColors.includes(region.color)} onClick={() => toggleColor(region.color)}>{removeColors.includes(region.color) ? "Restore" : "Remove"}</button></div>)}</div>}
        </main>
      </div>
      <footer className="image-trace-footer"><span>Final output uses editable native paths.</span><div><button type="button" onClick={cancelTrace}>{busy ? "Cancel Trace" : "Cancel"}</button><button type="button" className="primary" disabled={busy || !result || Boolean(error)} onClick={apply}>{busy ? "Tracing…" : "Apply Trace"}</button></div></footer>
    </section>
  </div>;
}
