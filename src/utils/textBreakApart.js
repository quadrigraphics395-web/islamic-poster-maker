const RTL_SCRIPT_PATTERN = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

export function isRtlScriptText(text) {
  return RTL_SCRIPT_PATTERN.test(String(text ?? ""));
}

export function graphemeClusters(text) {
  const value = String(text ?? "");
  if (!value) return [];
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)].map((part) => part.segment);
  }
  return [...value];
}

export function splitTextLines(text) {
  return String(text ?? "").split("\n");
}

// Finds the actual painted pixel bounds, rather than trusting nominal font
// ascent/descent values (which can miss Nastaliq marks and swashes).
export function getRasterInkBounds(imageData, luminanceThreshold = 250) {
  const width = Number(imageData?.width) || 0;
  const height = Number(imageData?.height) || 0;
  const data = imageData?.data;
  if (!width || !height || !data || data.length < width * height * 4) return null;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (data[index + 3] === 0) continue;
      if (Math.min(data[index], data[index + 1], data[index + 2]) >= luminanceThreshold) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return right < left ? null : { left, top, right, bottom, width: right - left + 1, height: bottom - top + 1 };
}

export function lineHeightPx(object) {
  const fontSize = Number(object?.fontSize) || 16;
  const lineHeight = Number(object?.lineHeight ?? 1.25) || 1.25;
  return fontSize * lineHeight;
}

export function charCenterOffsets(advances, align, boxWidth) {
  const widths = (advances ?? []).map((value) => Math.max(0, Number(value) || 0));
  const lineWidth = widths.reduce((sum, value) => sum + value, 0);
  const box = Math.max(lineWidth, Number(boxWidth) || 0);
  let cursor = 0;
  if (align === "center") cursor = (box - lineWidth) / 2;
  else if (align === "right") cursor = box - lineWidth;
  return widths.map((width) => {
    const center = cursor - box / 2 + width / 2;
    cursor += width;
    return center;
  });
}

export function textFontCanvasString(object, scale = 1, resolveFamily = (family) => family) {
  const fontSize = (Number(object?.fontSize) || 16) * scale;
  const weight = object?.fontWeight ?? (object?.bold ? 700 : 400);
  const style = object?.italic ? "italic" : "normal";
  return `${style} ${weight} ${fontSize}px ${resolveFamily(object?.fontFamily)}`;
}
