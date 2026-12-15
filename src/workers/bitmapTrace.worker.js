import { IMAGE_TRACE_LIMITS, traceBitmap } from "../utils/bitmapTrace.js";

self.onmessage = async (event) => {
  const { id, source, settings = {}, quality = "preview" } = event.data ?? {};
  if (!id || !source) return;
  let bitmap;
  try {
    self.postMessage({ id, type: "progress", stage: "decode", progress: 2, message: "Decoding source image…" });
    const blob = source instanceof Blob ? source : await (await fetch(source)).blob();
    bitmap = await createImageBitmap(blob);
    const sourceWidth = Number(event.data.sourceWidth) || bitmap.width;
    const sourceHeight = Number(event.data.sourceHeight) || bitmap.height;
    const maxPixels = quality === "final"
      ? (settings.method === "centerline" ? 1_600_000 : IMAGE_TRACE_LIMITS.finalPixels)
      : IMAGE_TRACE_LIMITS.previewPixels;
    const maxDimension = quality === "final" ? 2600 : 1400;
    const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)), maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser could not create a trace surface.");
    context.clearRect(0, 0, width, height);
    const crop = settings.cropRect;
    if (crop && Number(crop.width) > 0 && Number(crop.height) > 0) {
      const sx = Math.round(Number(crop.x || 0) * bitmap.width);
      const sy = Math.round(Number(crop.y || 0) * bitmap.height);
      const sw = Math.max(1, Math.round(Number(crop.width) * bitmap.width));
      const sh = Math.max(1, Math.round(Number(crop.height) * bitmap.height));
      context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
    } else context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    bitmap = null;
    const imageData = context.getImageData(0, 0, width, height);
    const result = traceBitmap(imageData, settings, (progress) => self.postMessage({ id, type: "progress", ...progress }));
    result.sourceWidth = sourceWidth;
    result.sourceHeight = sourceHeight;
    result.previewScale = { x: width / result.sourceWidth, y: height / result.sourceHeight };
    self.postMessage({ id, type: "result", result });
  } catch (error) {
    self.postMessage({ id, type: "error", message: error?.message || "Bitmap tracing failed." });
  } finally {
    bitmap?.close?.();
  }
};
