import { toCssPixels } from "./documentUnits.js";

const unitPrecision = { px: 0, mm: 2, cm: 3, in: 4, ft: 5 };

function niceStep(rawStep) {
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
}

export function createWorkspaceRulerTicks(pageOrigin, viewportLength, screenScale, unit, targetTickCount = 10) {
  const values = [pageOrigin, viewportLength, screenScale, targetTickCount].map(Number);
  const pixelsPerUnit = toCssPixels(1, unit);
  if (values.some((value) => !Number.isFinite(value))
    || values[1] <= 0
    || values[2] <= 0
    || values[3] < 1
    || !pixelsPerUnit) return [];

  const [origin, length, scale, count] = values;
  const firstVisibleUnit = -origin / (scale * pixelsPerUnit);
  const lastVisibleUnit = (length - origin) / (scale * pixelsPerUnit);
  const step = niceStep((lastVisibleUnit - firstVisibleUnit) / count);
  const first = Math.ceil(firstVisibleUnit / step - 1e-10) * step;
  const ticks = [];
  for (let value = first; value <= lastVisibleUnit + step * 1e-10 && ticks.length < 200; value += step) {
    const rounded = Math.abs(value) < step * 1e-10 ? 0 : value;
    const precision = unitPrecision[unit] ?? 2;
    const label = String(Number(rounded.toFixed(precision)));
    ticks.push({
      value: rounded,
      label,
      position: origin + rounded * pixelsPerUnit * scale,
    });
  }
  return ticks;
}

export function normalizeGuidelines(value) {
  if (!Array.isArray(value)) return [];
  const seenIds = new Set();
  return value.flatMap((guide, index) => {
    if (!guide || !["horizontal", "vertical"].includes(guide.axis)) return [];
    const position = Number(guide.position);
    if (!Number.isFinite(position)) return [];
    const id = typeof guide.id === "string" && guide.id.trim() ? guide.id : `guide-${index + 1}`;
    if (seenIds.has(id)) return [];
    seenIds.add(id);
    return [{ id, axis: guide.axis, position }];
  });
}

export function clampGuidelinePosition(position, pageLength, workspaceExtent = 5) {
  const values = [position, pageLength, workspaceExtent].map(Number);
  if (values.some((value) => !Number.isFinite(value)) || values[1] <= 0 || values[2] < 1) return null;
  const [coordinate, length, extent] = values;
  const margin = (extent - 1) / 2;
  return Math.min((margin + 1) * length, Math.max(-margin * length, coordinate));
}
