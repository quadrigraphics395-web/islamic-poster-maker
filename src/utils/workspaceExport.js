import { MAX_EXPORT_DIMENSION, MAX_EXPORT_PIXELS } from "./documentUnits.js";
import { WORKSPACE_EXTENT } from "./canvasViewport.js";

export function getWorkspaceExportDimensions(pageWidth, pageHeight, extent = WORKSPACE_EXTENT, maxPixels = MAX_EXPORT_PIXELS, maxDimension = MAX_EXPORT_DIMENSION) {
  const values = [pageWidth, pageHeight, extent, maxPixels, maxDimension].map(Number);
  if (values.some((value) => !Number.isFinite(value))
    || values[0] <= 0
    || values[1] <= 0
    || !Number.isInteger(values[2])
    || values[2] <= 0
    || values[3] < values[2] ** 2
    || values[4] < values[2]) {
    throw new Error("Workspace export dimensions exceed the supported image limits.");
  }

  const [sourcePageWidth, sourcePageHeight, workspaceExtent, pixelLimit, dimensionLimit] = values;
  const requestedWidth = sourcePageWidth * workspaceExtent;
  const requestedHeight = sourcePageHeight * workspaceExtent;
  const requestedPixels = requestedWidth * requestedHeight;
  if (![requestedWidth, requestedHeight, requestedPixels].every(Number.isFinite)) {
    throw new Error("Workspace export dimensions exceed the supported image limits.");
  }
  const scale = Math.min(
    1,
    Math.sqrt(pixelLimit / requestedPixels),
    dimensionLimit / requestedWidth,
    dimensionLimit / requestedHeight,
  );
  const pageWidthPx = Math.max(1, Math.floor(sourcePageWidth * scale));
  const pageHeightPx = Math.max(1, Math.floor(sourcePageHeight * scale));
  const width = pageWidthPx * workspaceExtent;
  const height = pageHeightPx * workspaceExtent;

  if (width * height > pixelLimit || width > dimensionLimit || height > dimensionLimit) {
    throw new Error("The requested workspace export cannot fit within this browser's safe image limits.");
  }

  return {
    width,
    height,
    pageWidth: pageWidthPx,
    pageHeight: pageHeightPx,
    pageOffsetX: pageWidthPx * ((workspaceExtent - 1) / 2),
    pageOffsetY: pageHeightPx * ((workspaceExtent - 1) / 2),
    scale: Math.min(pageWidthPx / sourcePageWidth, pageHeightPx / sourcePageHeight),
  };
}
