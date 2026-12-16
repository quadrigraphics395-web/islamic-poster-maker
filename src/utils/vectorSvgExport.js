import { pathToSvg } from "./vectorGeometry.js";
import { normalizeCropRect } from "./imageCrop.js";

const escapeXml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[character]));

export function exportCustomVectorsSvg(objects, { width = 100, height = 100 } = {}) {
  const vectors = objects.filter((object) => object?.type === "shape" && object.shape === "custom" && (object.paths?.length || object.svgPathData));
  const clipDefs = [];
  const content = vectors.map((object) => {
    const pivotX = Number(object.pivotX ?? 50);
    const pivotY = Number(object.pivotY ?? 50);
    const pivotOffsetX = pivotX - 50;
    const pivotOffsetY = pivotY - 50;
    const skewX = Number(object.skewX ?? 0);
    const skewY = Number(object.skewY ?? 0);
    const transform = `translate(${object.x ?? 50} ${object.y ?? 50}) translate(${pivotOffsetX} ${pivotOffsetY}) rotate(${object.rotation ?? 0}) skewX(${skewX}) skewY(${skewY}) translate(${-pivotOffsetX} ${-pivotOffsetY}) scale(${(object.width ?? 38) / 100} ${(object.height ?? 38) / 100}) translate(-50 -50)`;
    const data = object.svgPathData ? escapeXml(object.svgPathData) : pathToSvg(object.paths);
    const fillOpacityScale = object.svgImported ? 1 : 100;
    const fillOpacity = Math.max(0, Math.min(100, Number(object.fillOpacity ?? 100) / fillOpacityScale));
    const strokeOpacity = Math.max(0, Math.min(100, Number(object.strokeOpacity ?? 100) / fillOpacityScale));
    const strokeLineJoin = object.strokeLineJoin === "sharp" ? "miter" : object.strokeLineJoin ?? "round";
    const effectStrokeOpacity = Math.max(0, Math.min(100, Number(object.effectStrokeOpacity ?? 100))) / 100;
    const effectStroke = object.effectStrokeEnabled ? `<path data-object-id="${escapeXml(object.id)}-effect-stroke" d="${escapeXml(data)}" transform="${transform}" fill="none" stroke="${escapeXml(object.effectStrokeColor ?? "#17352c")}" stroke-opacity="${effectStrokeOpacity}" stroke-width="${Number(object.effectStrokeWidth ?? 2)}" vector-effect="non-scaling-stroke" opacity="${Math.max(0, Math.min(100, Number(object.opacity ?? 100))) / 100}" stroke-linecap="${escapeXml(object.strokeLineCap ?? "round")}" stroke-linejoin="${escapeXml(strokeLineJoin)}"/>` : "";
    let clipAttribute = "";
    if (object.clip) {
      const rect = normalizeCropRect(object.clip);
      const clipId = `clip-${escapeXml(String(object.id))}`;
      clipDefs.push(`<clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><rect x="${(rect.x - 0.5) * 100}" y="${(rect.y - 0.5) * 100}" width="${rect.width * 100}" height="${rect.height * 100}"/></clipPath>`);
      clipAttribute = ` clip-path="url(#${clipId})"`;
    }
    return `${effectStroke}<path data-object-id="${escapeXml(object.id)}" d="${escapeXml(data)}" transform="${transform}"${clipAttribute} fill="${object.fillEnabled === false ? "none" : escapeXml(object.color ?? "#d5ad62")}" fill-opacity="${fillOpacity}" fill-rule="${escapeXml(object.fillRule ?? "evenodd")}" stroke="${object.strokeEnabled ? escapeXml(object.strokeColor ?? "#17352c") : "none"}" stroke-opacity="${strokeOpacity}" stroke-width="${Number(object.strokeWidth ?? 1)}" vector-effect="non-scaling-stroke" opacity="${Math.max(0, Math.min(100, Number(object.opacity ?? 100))) / 100}" stroke-linecap="${escapeXml(object.strokeLineCap ?? "round")}" stroke-linejoin="${escapeXml(strokeLineJoin)}"/>`;
  }).join("");
  const defsBlock = clipDefs.length ? `<defs>${clipDefs.join("")}</defs>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:app="https://qadri.app/ns/vector" width="${Number(width)}" height="${Number(height)}" viewBox="0 0 100 100">${defsBlock}${content}</svg>`;
}
