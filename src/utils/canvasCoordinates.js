import { WORKSPACE_EXTENT } from "./canvasViewport.js";

export function clientPointToCanvas(clientX, clientY, canvasRect, zoom = 1) {
  const values = [clientX, clientY, canvasRect?.left, canvasRect?.top, zoom].map(Number);
  if (values.some((value) => !Number.isFinite(value)) || zoom <= 0) return null;
  const [x, y, left, top, scale] = values;
  return { x: (x - left) / scale, y: (y - top) / scale };
}

export function canvasPointToClient(x, y, canvasRect, zoom = 1) {
  const values = [x, y, canvasRect?.left, canvasRect?.top, zoom].map(Number);
  if (values.some((value) => !Number.isFinite(value)) || zoom <= 0) return null;
  const [canvasX, canvasY, left, top, scale] = values;
  return { x: left + canvasX * scale, y: top + canvasY * scale };
}

export function clientPointToPagePercent(clientX, clientY, pageRect) {
  const values = [clientX, clientY, pageRect?.left, pageRect?.top, pageRect?.width, pageRect?.height].map(Number);
  if (values.some((value) => !Number.isFinite(value)) || values[4] <= 0 || values[5] <= 0) return null;
  const [x, y, left, top, width, height] = values;
  return { x: (x - left) / width * 100, y: (y - top) / height * 100 };
}

export function pagePercentToWorkspacePoint(x, y, pageWidth, pageHeight, extent = WORKSPACE_EXTENT) {
  const values = [x, y, pageWidth, pageHeight, extent].map(Number);
  if (values.some((value) => !Number.isFinite(value)) || values[2] <= 0 || values[3] <= 0 || values[4] < 1) return null;
  const [pageX, pageY, width, height, workspaceExtent] = values;
  const margin = (workspaceExtent - 1) / 2;
  return { x: (margin + pageX / 100) * width, y: (margin + pageY / 100) * height };
}

export function workspacePointToPagePercent(x, y, pageWidth, pageHeight, extent = WORKSPACE_EXTENT) {
  const values = [x, y, pageWidth, pageHeight, extent].map(Number);
  if (values.some((value) => !Number.isFinite(value)) || values[2] <= 0 || values[3] <= 0 || values[4] < 1) return null;
  const [workspaceX, workspaceY, width, height, workspaceExtent] = values;
  const margin = (workspaceExtent - 1) / 2;
  return { x: (workspaceX / width - margin) * 100, y: (workspaceY / height - margin) * 100 };
}
