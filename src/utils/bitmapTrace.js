const DEFAULTS = Object.freeze({
  method: "outline",
  colorMode: "color",
  colors: 8,
  threshold: 160,
  detail: 70,
  smoothing: 30,
  cornerSmoothness: 28,
  noiseReduction: 0,
  minimumRegionSize: 4,
  pathSimplification: 1,
  removeBackground: true,
  backgroundColor: "#ffffff",
  backgroundTolerance: 24,
  removeColors: [],
  mergeSimilarColors: true,
  mergeTolerance: 10,
  foreground: "dark",
});

export const IMAGE_TRACE_LIMITS = Object.freeze({
  previewPixels: 1_200_000,
  finalPixels: 3_200_000,
  maxPaths: 8_000,
  maxNodes: 120_000,
});

export const IMAGE_TRACE_PRESETS = Object.freeze({
  outline: {
    "Line Art": { colorMode: "mono", colors: 2, threshold: 164, detail: 78, smoothing: 22, cornerSmoothness: 18, noiseReduction: 1, minimumRegionSize: 3, pathSimplification: 0.7, removeBackground: true, backgroundTolerance: 28 },
    Logo: { colorMode: "color", colors: 6, detail: 70, smoothing: 28, cornerSmoothness: 24, noiseReduction: 1, minimumRegionSize: 5, pathSimplification: 1, removeBackground: true, backgroundTolerance: 22 },
    "Detailed Logo": { colorMode: "color", colors: 16, detail: 90, smoothing: 16, cornerSmoothness: 18, noiseReduction: 0, minimumRegionSize: 2, pathSimplification: 0.45, removeBackground: true, backgroundTolerance: 18 },
    Clipart: { colorMode: "color", colors: 12, detail: 78, smoothing: 26, cornerSmoothness: 26, noiseReduction: 1, minimumRegionSize: 4, pathSimplification: 0.8, removeBackground: true, backgroundTolerance: 20 },
    "Low Quality Image": { colorMode: "color", colors: 6, detail: 48, smoothing: 58, cornerSmoothness: 50, noiseReduction: 5, minimumRegionSize: 16, pathSimplification: 2.2, removeBackground: false, backgroundTolerance: 18 },
    "High Quality Image": { colorMode: "color", colors: 24, detail: 94, smoothing: 15, cornerSmoothness: 18, noiseReduction: 0, minimumRegionSize: 2, pathSimplification: 0.3, removeBackground: false, backgroundTolerance: 18 },
    "Arabic Calligraphy": { colorMode: "mono", colors: 2, threshold: 172, detail: 92, smoothing: 13, cornerSmoothness: 12, noiseReduction: 0, minimumRegionSize: 2, pathSimplification: 0.25, removeBackground: true, backgroundTolerance: 30 },
    "Islamic Artwork": { colorMode: "color", colors: 16, detail: 86, smoothing: 20, cornerSmoothness: 24, noiseReduction: 0, minimumRegionSize: 3, pathSimplification: 0.45, removeBackground: true, backgroundTolerance: 18 },
  },
  centerline: {
    "Technical Illustration": { threshold: 188, detail: 92, smoothing: 12, cornerSmoothness: 8, noiseReduction: 1, minimumRegionSize: 3, pathSimplification: 0.35, removeBackground: true, backgroundTolerance: 20, foreground: "dark" },
    "Line Drawing": { threshold: 166, detail: 82, smoothing: 22, cornerSmoothness: 22, noiseReduction: 1, minimumRegionSize: 5, pathSimplification: 0.65, removeBackground: true, backgroundTolerance: 24, foreground: "dark" },
    "Calligraphy / Signature": { threshold: 174, detail: 94, smoothing: 11, cornerSmoothness: 12, noiseReduction: 0, minimumRegionSize: 2, pathSimplification: 0.2, removeBackground: true, backgroundTolerance: 28, foreground: "dark" },
  },
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
const parseHex = (value) => {
  const hex = String(value ?? "#ffffff").trim().replace(/^#/, "");
  const full = hex.length === 3 ? [...hex].map((part) => part + part).join("") : hex;
  if (!/^[\da-f]{6}$/i.test(full)) return [255, 255, 255];
  return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16));
};
const rgbHex = ([r, g, b]) => `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
const colorDistance = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

export function presetTraceOptions(method, preset, current = {}) {
  return { ...DEFAULTS, ...current, ...(IMAGE_TRACE_PRESETS[method]?.[preset] ?? {}), method, preset };
}

function emitProgress(onProgress, stage, progress, message) {
  onProgress?.({ stage, progress: clamp(progress, 0, 100), message });
}

function removeBorderColor(rgba, width, height, color, tolerance, onProgress) {
  const count = width * height;
  const visited = new Uint8Array(count);
  const queue = new Uint32Array(count);
  const target = parseHex(color);
  const maxDistance = (clamp(tolerance, 0, 100) * 4.416) ** 2;
  let head = 0;
  let tail = 0;
  const enqueue = (index) => {
    if (visited[index]) return;
    const offset = index * 4;
    if (rgba[offset + 3] < 24 || colorDistance(target, [rgba[offset], rgba[offset + 1], rgba[offset + 2]]) > maxDistance) return;
    visited[index] = 1;
    queue[tail++] = index;
  };
  for (let x = 0; x < width; x += 1) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    const y = (index / width) | 0;
    if (x > 0) enqueue(index - 1);
    if (x + 1 < width) enqueue(index + 1);
    if (y > 0) enqueue(index - width);
    if (y + 1 < height) enqueue(index + width);
    if ((head & 0x3ffff) === 0) emitProgress(onProgress, "background", 6 + head / count * 9, "Removing border-connected background…");
  }
  for (let index = 0; index < tail; index += 1) rgba[queue[index] * 4 + 3] = 0;
  return tail;
}

function colorizePixels(rgba, colorMode, threshold) {
  if (colorMode === "color") return;
  const cutoff = clamp(threshold, 0, 255);
  for (let offset = 0; offset < rgba.length; offset += 4) {
    const luminance = Math.round(rgba[offset] * 0.2126 + rgba[offset + 1] * 0.7152 + rgba[offset + 2] * 0.0722);
    if (colorMode === "grayscale") {
      rgba[offset] = luminance;
      rgba[offset + 1] = luminance;
      rgba[offset + 2] = luminance;
    } else {
      const value = luminance < cutoff ? 0 : 255;
      rgba[offset] = value;
      rgba[offset + 1] = value;
      rgba[offset + 2] = value;
    }
  }
}

function medianCutPalette(rgba, wanted, onProgress) {
  const histogram = new Map();
  const step = Math.max(1, Math.floor((rgba.length / 4) / 160_000));
  for (let index = 0; index < rgba.length; index += 4 * step) {
    if (rgba[index + 3] < 24) continue;
    const key = (rgba[index] << 16) | (rgba[index + 1] << 8) | rgba[index + 2];
    histogram.set(key, (histogram.get(key) ?? 0) + step);
  }
  let colors = [...histogram].map(([key, count]) => ({
    color: [(key >> 16) & 255, (key >> 8) & 255, key & 255],
    count,
  }));
  if (!colors.length) throw new Error("No visible pixels remain to trace. Change background removal or threshold.");
  if (colors.length <= wanted) return colors.sort((a, b) => b.count - a.count).map((entry) => entry.color);

  let buckets = [colors];
  while (buckets.length < wanted) {
    let bestIndex = -1;
    let bestScore = -1;
    let splitChannel = 0;
    for (let index = 0; index < buckets.length; index += 1) {
      const bucket = buckets[index];
      if (bucket.length < 2) continue;
      const ranges = [0, 1, 2].map((channel) => {
        let min = 255;
        let max = 0;
        for (const entry of bucket) { min = Math.min(min, entry.color[channel]); max = Math.max(max, entry.color[channel]); }
        return max - min;
      });
      const channel = ranges.indexOf(Math.max(...ranges));
      const score = ranges[channel] * bucket.reduce((sum, entry) => sum + entry.count, 0);
      if (score > bestScore) { bestScore = score; bestIndex = index; splitChannel = channel; }
    }
    if (bestIndex < 0) break;
    const bucket = buckets[bestIndex].sort((a, b) => a.color[splitChannel] - b.color[splitChannel]);
    const halfWeight = bucket.reduce((sum, entry) => sum + entry.count, 0) / 2;
    let weight = 0;
    let split = 1;
    while (split < bucket.length - 1 && weight < halfWeight) weight += bucket[split++ - 1].count;
    buckets.splice(bestIndex, 1, bucket.slice(0, split), bucket.slice(split));
  }
  emitProgress(onProgress, "quantize", 28, "Reducing colors…");
  const palette = buckets.map((bucket) => {
    const totals = [0, 0, 0];
    let count = 0;
    for (const entry of bucket) {
      count += entry.count;
      for (let channel = 0; channel < 3; channel += 1) totals[channel] += entry.color[channel] * entry.count;
    }
    return totals.map((total) => Math.round(total / Math.max(count, 1)));
  });
  return palette;
}

function mergePalette(palette, options) {
  if (!options.mergeSimilarColors || palette.length < 2) return palette;
  const tolerance = clamp(options.mergeTolerance, 0, 100) * 4.416;
  const merged = [];
  for (const color of palette) {
    const target = merged.find((entry) => colorDistance(entry.color, color) <= tolerance ** 2);
    if (target) {
      target.count += 1;
      target.color = target.color.map((value, index) => Math.round((value * (target.count - 1) + color[index]) / target.count));
    } else merged.push({ color: [...color], count: 1 });
  }
  return merged.map((entry) => entry.color);
}

function createPaletteLookup(palette) {
  const lookup = new Uint8Array(32 * 32 * 32);
  for (let r = 0; r < 32; r += 1) for (let g = 0; g < 32; g += 1) for (let b = 0; b < 32; b += 1) {
    const sample = [r * 8 + 4, g * 8 + 4, b * 8 + 4];
    let best = 0;
    let distance = Infinity;
    for (let index = 0; index < palette.length; index += 1) {
      const next = colorDistance(sample, palette[index]);
      if (next < distance) { distance = next; best = index; }
    }
    lookup[(r << 10) | (g << 5) | b] = best;
  }
  return lookup;
}

function mapPalette(rgba, palette, onProgress) {
  const width = rgba.length / 4;
  const labels = new Int16Array(width);
  labels.fill(-1);
  const lookup = createPaletteLookup(palette);
  for (let pixel = 0; pixel < width; pixel += 1) {
    const offset = pixel * 4;
    if (rgba[offset + 3] < 24) continue;
    const index = (rgba[offset] >> 3 << 10) | (rgba[offset + 1] >> 3 << 5) | (rgba[offset + 2] >> 3);
    labels[pixel] = lookup[index];
    if ((pixel & 0x7ffff) === 0) emitProgress(onProgress, "quantize", 30 + pixel / width * 12, "Mapping image colors…");
  }
  return labels;
}

function simplifyOpen(points, tolerance) {
  if (points.length <= 2 || tolerance <= 0) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const toleranceSq = tolerance ** 2;
  while (stack.length) {
    const [first, last] = stack.pop();
    const a = points[first];
    const b = points[last];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const denominator = dx * dx + dy * dy || 1;
    let maxDistance = toleranceSq;
    let maxIndex = -1;
    for (let index = first + 1; index < last; index += 1) {
      const p = points[index];
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator, 0, 1);
      const distance = (p.x - (a.x + t * dx)) ** 2 + (p.y - (a.y + t * dy)) ** 2;
      if (distance > maxDistance) { maxDistance = distance; maxIndex = index; }
    }
    if (maxIndex >= 0) { keep[maxIndex] = 1; stack.push([first, maxIndex], [maxIndex, last]); }
  }
  return points.filter((_, index) => keep[index]);
}

function simplifyClosed(points, tolerance) {
  if (points.length <= 4 || tolerance <= 0) return removeCollinear(points);
  let farthest = 1;
  let distance = -1;
  for (let index = 1; index < points.length; index += 1) {
    const next = (points[index].x - points[0].x) ** 2 + (points[index].y - points[0].y) ** 2;
    if (next > distance) { distance = next; farthest = index; }
  }
  const first = simplifyOpen(points.slice(0, farthest + 1), tolerance);
  const second = simplifyOpen([...points.slice(farthest), points[0]], tolerance);
  return removeCollinear([...first.slice(0, -1), ...second.slice(0, -1)]);
}

function removeCollinear(points) {
  if (points.length < 4) return points;
  const output = [];
  for (let index = 0; index < points.length; index += 1) {
    const before = points[(index + points.length - 1) % points.length];
    const current = points[index];
    const after = points[(index + 1) % points.length];
    const cross = (current.x - before.x) * (after.y - current.y) - (current.y - before.y) * (after.x - current.x);
    if (Math.abs(cross) > 0.0001) output.push(current);
  }
  return output.length >= 3 ? output : points;
}

function makeNodes(points, closed, cornerSmoothness) {
  const smoothness = clamp(cornerSmoothness, 0, 100) / 100;
  return points.map((point, index) => {
    const before = points[index > 0 ? index - 1 : closed ? points.length - 1 : index];
    const after = points[index + 1 < points.length ? index + 1 : closed ? 0 : index];
    const incoming = Math.hypot(point.x - before.x, point.y - before.y);
    const outgoing = Math.hypot(after.x - point.x, after.y - point.y);
    if (!smoothness || incoming < 0.001 || outgoing < 0.001) return { x: point.x, y: point.y, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } };
    const ux = (after.x - before.x) / Math.max(Math.hypot(after.x - before.x, after.y - before.y), 0.001);
    const uy = (after.y - before.y) / Math.max(Math.hypot(after.x - before.x, after.y - before.y), 0.001);
    const cosine = ((point.x - before.x) * (after.x - point.x) + (point.y - before.y) * (after.y - point.y)) / (incoming * outgoing);
    const sharpTurn = Math.acos(clamp(cosine, -1, 1)) > Math.PI * 0.58;
    const corner = sharpTurn && smoothness < 0.62;
    if (corner) return { x: point.x, y: point.y, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } };
    const handle = Math.min(incoming, outgoing) * smoothness * 0.24;
    const ox = ux * handle;
    const oy = uy * handle;
    return { x: point.x, y: point.y, type: "smooth", in: { x: -ox, y: -oy }, out: { x: ox, y: oy } };
  });
}

function pointKey(x, y, width) { return y * (width + 1) + x; }

function ringsForComponent(queue, size, labels, color, width, height, tolerance, cornerSmoothness) {
  const edges = [];
  const add = (x1, y1, x2, y2) => edges.push({ a: pointKey(x1, y1, width), b: pointKey(x2, y2, width), dir: (x2 > x1 ? 0 : x2 < x1 ? 2 : y2 > y1 ? 1 : 3) });
  for (let index = 0; index < size; index += 1) {
    const pixel = queue[index];
    const x = pixel % width;
    const y = (pixel / width) | 0;
    if (y === 0 || labels[pixel - width] !== color) add(x, y, x + 1, y);
    if (x + 1 === width || labels[pixel + 1] !== color) add(x + 1, y, x + 1, y + 1);
    if (y + 1 === height || labels[pixel + width] !== color) add(x + 1, y + 1, x, y + 1);
    if (x === 0 || labels[pixel - 1] !== color) add(x, y + 1, x, y);
  }
  const outgoing = new Map();
  edges.forEach((edge, index) => {
    const list = outgoing.get(edge.a) ?? [];
    list.push(index);
    outgoing.set(edge.a, list);
  });
  const used = new Uint8Array(edges.length);
  const paths = [];
  const coord = (key) => ({ x: key % (width + 1), y: Math.floor(key / (width + 1)) });
  for (let startEdge = 0; startEdge < edges.length; startEdge += 1) {
    if (used[startEdge]) continue;
    const first = edges[startEdge];
    let edgeIndex = startEdge;
    let current = first.a;
    let previousDirection = first.dir;
    const points = [coord(current)];
    let guard = 0;
    while (guard++ <= edges.length + 1) {
      const edge = edges[edgeIndex];
      if (used[edgeIndex]) break;
      used[edgeIndex] = 1;
      current = edge.b;
      if (current === first.a) break;
      points.push(coord(current));
      const candidates = (outgoing.get(current) ?? []).filter((index) => !used[index]);
      if (!candidates.length) break;
      candidates.sort((a, b) => {
        const turnA = (edges[a].dir - previousDirection + 4) % 4;
        const turnB = (edges[b].dir - previousDirection + 4) % 4;
        const rank = (turn) => turn === 1 ? 0 : turn === 0 ? 1 : turn === 3 ? 2 : 3;
        return rank(turnA) - rank(turnB);
      });
      edgeIndex = candidates[0];
      previousDirection = edges[edgeIndex].dir;
    }
    if (points.length < 3) continue;
    const simplified = simplifyClosed(points, tolerance);
    if (simplified.length >= 3) paths.push({ closed: true, nodes: makeNodes(simplified, true, cornerSmoothness) });
  }
  return paths;
}

function traceOutline(imageData, options, onProgress) {
  const { width, height } = imageData;
  const rgba = new Uint8ClampedArray(imageData.data);
  if (options.removeBackground) removeBorderColor(rgba, width, height, options.backgroundColor, options.backgroundTolerance, onProgress);
  colorizePixels(rgba, options.colorMode, options.threshold);
  const palette = mergePalette(medianCutPalette(rgba, options.colorMode === "mono" ? 2 : clamp(options.colors, 2, 32), onProgress), options);
  const removed = new Set((options.removeColors ?? []).map((value) => String(value).toLowerCase()));
  const removedIndices = new Set(palette.flatMap((color, index) => removed.has(rgbHex(color).toLowerCase()) ? [index] : []));
  if (removedIndices.size === palette.length) throw new Error("Every traced color is currently removed. Restore a color to create a vector trace.");
  const labels = mapPalette(rgba, palette, onProgress);
  if (removedIndices.size) {
    for (let index = 0; index < labels.length; index += 1) if (removedIndices.has(labels[index])) labels[index] = -1;
  }
  const minimum = Math.max(1, Math.floor(Number(options.minimumRegionSize) || 1) + Math.floor(clamp(options.noiseReduction, 0, 10) ** 2 * 0.75));
  const visited = new Uint8Array(labels.length);
  const queue = new Uint32Array(labels.length);
  const pathsByColor = palette.map(() => []);
  const nodesTolerance = Math.max(0.05, (100 - clamp(options.detail, 0, 100)) * 0.026 + clamp(options.pathSimplification, 0, 10) * 0.25 + clamp(options.smoothing, 0, 100) * 0.005);
  let totalPaths = 0;
  let totalNodes = 0;
  let progressAt = 0;

  for (let seed = 0; seed < labels.length; seed += 1) {
    const color = labels[seed];
    if (color < 0 || visited[seed]) continue;
    let head = 0;
    let tail = 0;
    visited[seed] = 1;
    queue[tail++] = seed;
    while (head < tail) {
      const pixel = queue[head++];
      const x = pixel % width;
      const y = (pixel / width) | 0;
      const visit = (next) => { if (!visited[next] && labels[next] === color) { visited[next] = 1; queue[tail++] = next; } };
      if (x > 0) visit(pixel - 1);
      if (x + 1 < width) visit(pixel + 1);
      if (y > 0) visit(pixel - width);
      if (y + 1 < height) visit(pixel + width);
    }
    if (tail < minimum) {
      for (let index = 0; index < tail; index += 1) labels[queue[index]] = -1;
    } else {
      const paths = ringsForComponent(queue, tail, labels, color, width, height, nodesTolerance, options.cornerSmoothness);
      pathsByColor[color].push(...paths);
      totalPaths += paths.length;
      totalNodes += paths.reduce((sum, path) => sum + path.nodes.length, 0);
      if (totalPaths > IMAGE_TRACE_LIMITS.maxPaths || totalNodes > IMAGE_TRACE_LIMITS.maxNodes) {
        throw new Error("This image produces too many trace nodes. Reduce Detail or Colors, increase Noise Reduction, or trace a smaller image.");
      }
    }
    if (seed - progressAt > 0x1ffff) {
      progressAt = seed;
      emitProgress(onProgress, "outline", 44 + seed / labels.length * 50, "Following color boundaries…");
    }
  }

  const regions = pathsByColor.map((paths, index) => ({ color: rgbHex(palette[index]), paths })).filter((region) => region.paths.length);
  if (!regions.length) throw new Error("No vector regions remain. Lower Minimum Region Size or Noise Reduction.");
  return {
    method: "outline", width, height, regions,
    stats: { objectCount: regions.length, pathCount: totalPaths, nodeCount: totalNodes, colorCount: regions.length, complexity: totalNodes, outputWidth: width, outputHeight: height },
  };
}

function removeSmallForegroundComponents(binary, width, height, minSize, onProgress) {
  const visited = new Uint8Array(binary.length);
  const queue = new Uint32Array(binary.length);
  for (let seed = 0; seed < binary.length; seed += 1) {
    if (!binary[seed] || visited[seed]) continue;
    let head = 0;
    let tail = 0;
    visited[seed] = 1;
    queue[tail++] = seed;
    while (head < tail) {
      const pixel = queue[head++];
      const x = pixel % width;
      const y = (pixel / width) | 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const next = ny * width + nx;
        if (binary[next] && !visited[next]) { visited[next] = 1; queue[tail++] = next; }
      }
    }
    if (tail < minSize) for (let index = 0; index < tail; index += 1) binary[queue[index]] = 0;
    if ((seed & 0x7ffff) === 0) emitProgress(onProgress, "noise", 18 + seed / binary.length * 10, "Removing small marks…");
  }
}

function skeletonize(binary, width, height, onProgress) {
  const neighbors = new Int8Array([-width, -width + 1, 1, width + 1, width, width - 1, -1, -width - 1]);
  const marked = [];
  let changed = true;
  let iteration = 0;
  const maxIterations = Math.min(240, Math.max(width, height));
  while (changed && iteration++ < maxIterations) {
    changed = false;
    for (let phase = 0; phase < 2; phase += 1) {
      marked.length = 0;
      for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        if (!binary[index]) continue;
        const p = neighbors.map((delta) => binary[index + delta] ? 1 : 0);
        const count = p.reduce((sum, value) => sum + value, 0);
        if (count < 2 || count > 6) continue;
        let transitions = 0;
        for (let n = 0; n < 8; n += 1) if (!p[n] && p[(n + 1) % 8]) transitions += 1;
        if (transitions !== 1) continue;
        const remove = phase === 0
          ? p[0] * p[2] * p[4] === 0 && p[2] * p[4] * p[6] === 0
          : p[0] * p[2] * p[6] === 0 && p[0] * p[4] * p[6] === 0;
        if (remove) marked.push(index);
      }
      if (marked.length) { for (const index of marked) binary[index] = 0; changed = true; }
    }
    if (iteration % 8 === 0) emitProgress(onProgress, "skeleton", 30 + Math.min(1, iteration / maxIterations) * 36, `Thinning strokes… ${iteration} passes`);
  }
  return { iterations: iteration, converged: !changed };
}

function skeletonPaths(binary, width, height, options) {
  const neighborCache = new Map();
  const pixels = [];
  for (let index = 0; index < binary.length; index += 1) if (binary[index]) pixels.push(index);
  const getNeighbors = (index) => {
    let cached = neighborCache.get(index);
    if (cached) return cached;
    const x = index % width;
    const y = (index / width) | 0;
    cached = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height || !binary[ny * width + nx]) continue;
      if (dx && dy && (binary[y * width + nx] || binary[ny * width + x])) continue;
      cached.push(ny * width + nx);
    }
    neighborCache.set(index, cached);
    return cached;
  };
  const visitedEdges = new Set();
  const edgeKey = (a, b) => Math.min(a, b) * binary.length + Math.max(a, b);
  const rawPaths = [];
  const walk = (start, next) => {
    const path = [start];
    let previous = start;
    let current = next;
    visitedEdges.add(edgeKey(previous, current));
    path.push(current);
    let guard = 0;
    while (guard++ <= pixels.length) {
      const options = getNeighbors(current);
      if (options.length !== 2) break;
      const continuation = options[0] === previous ? options[1] : options[0];
      const key = edgeKey(current, continuation);
      if (visitedEdges.has(key)) break;
      visitedEdges.add(key);
      previous = current;
      current = continuation;
      path.push(current);
      if (current === start) break;
    }
    return path;
  };
  for (const pixel of pixels) {
    const neighbors = getNeighbors(pixel);
    if (neighbors.length === 2) continue;
    for (const next of neighbors) {
      if (!visitedEdges.has(edgeKey(pixel, next))) rawPaths.push(walk(pixel, next));
    }
  }
  for (const pixel of pixels) for (const next of getNeighbors(pixel)) {
    if (!visitedEdges.has(edgeKey(pixel, next))) rawPaths.push(walk(pixel, next));
  }
  const tolerance = Math.max(0.05, (100 - clamp(options.detail, 0, 100)) * 0.02 + clamp(options.pathSimplification, 0, 10) * 0.16 + clamp(options.smoothing, 0, 100) * 0.003);
  return rawPaths.map((path) => {
    const points = path.map((index) => ({ x: index % width, y: Math.floor(index / width) }));
    const closed = points.length > 3 && points[0].x === points.at(-1).x && points[0].y === points.at(-1).y;
    if (closed) points.pop();
    const simplified = closed ? simplifyClosed(points, tolerance) : simplifyOpen(points, tolerance);
    return { closed, nodes: makeNodes(simplified, closed, options.cornerSmoothness) };
  }).filter((path) => path.nodes.length >= 2);
}

function meanStrokeWidth(binary, skeleton, width, height) {
  const distance = new Uint16Array(binary.length);
  const queue = new Uint32Array(binary.length);
  let head = 0;
  let tail = 0;
  distance.fill(65535);
  for (let index = 0; index < binary.length; index += 1) {
    if (!binary[index]) { distance[index] = 0; queue[tail++] = index; }
  }
  while (head < tail) {
    const index = queue[head++];
    const nextDistance = Math.min(65534, distance[index] + 1);
    const x = index % width;
    const y = (index / width) | 0;
    for (const next of [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1, y > 0 ? index - width : -1, y + 1 < height ? index + width : -1]) {
      if (next >= 0 && distance[next] === 65535) { distance[next] = nextDistance; queue[tail++] = next; }
    }
  }
  let total = 0;
  let count = 0;
  for (let index = 0; index < skeleton.length; index += 1) if (skeleton[index]) { total += Math.max(1, distance[index] * 2 - 1); count += 1; }
  return count ? total / count : 1;
}

function traceCenterline(imageData, options, onProgress) {
  const { width, height } = imageData;
  const rgba = new Uint8ClampedArray(imageData.data);
  if (options.removeBackground) removeBorderColor(rgba, width, height, options.backgroundColor, options.backgroundTolerance, onProgress);
  const binary = new Uint8Array(width * height);
  const cutoff = clamp(options.threshold, 0, 255);
  let foregroundCount = 0;
  for (let pixel = 0; pixel < binary.length; pixel += 1) {
    const offset = pixel * 4;
    if (rgba[offset + 3] < 24) continue;
    const luminance = rgba[offset] * 0.2126 + rgba[offset + 1] * 0.7152 + rgba[offset + 2] * 0.0722;
    const isForeground = options.foreground === "light" ? luminance >= cutoff : luminance < cutoff;
    if (isForeground) { binary[pixel] = 1; foregroundCount += 1; }
  }
  if (!foregroundCount) throw new Error("No strokes were found. Try a different threshold or foreground setting.");
  const minimum = Math.max(1, Math.floor(Number(options.minimumRegionSize) || 1) + Math.floor(clamp(options.noiseReduction, 0, 10) ** 2 * 0.75));
  removeSmallForegroundComponents(binary, width, height, minimum, onProgress);
  const remaining = binary.reduce((sum, value) => sum + value, 0);
  if (!remaining) throw new Error("Noise Reduction removed all marks. Lower Noise Reduction or Minimum Region Size.");
  const filledRatio = remaining / binary.length;
  const skeleton = new Uint8Array(binary);
  const thinning = skeletonize(skeleton, width, height, onProgress);
  const paths = skeletonPaths(skeleton, width, height, options);
  const nodeCount = paths.reduce((sum, path) => sum + path.nodes.length, 0);
  if (!paths.length) throw new Error("The thinning result contains no editable centerline paths. Try Outline Trace for solid or very small artwork.");
  if (paths.length > IMAGE_TRACE_LIMITS.maxPaths || nodeCount > IMAGE_TRACE_LIMITS.maxNodes) {
    throw new Error("The centerline trace is too complex. Reduce Detail, increase Noise Reduction, or trace a smaller image.");
  }
  const strokeWidth = meanStrokeWidth(binary, skeleton, width, height);
  return {
    method: "centerline", width, height,
    regions: [{ color: options.centerlineColor || "#171717", paths }],
    stats: {
      objectCount: paths.length,
      pathCount: paths.length,
      nodeCount,
      colorCount: 1,
      complexity: nodeCount,
      outputWidth: width,
      outputHeight: height,
      sourceForegroundRatio: foregroundCount / binary.length,
      remainingForegroundRatio: filledRatio,
      averageStrokeWidth: strokeWidth,
      skeletonIterations: thinning.iterations,
    },
    warnings: [
      ...(filledRatio > 0.3 ? ["This source contains broad filled regions. Centerline Trace returns a medial-axis skeleton for solid artwork; use Outline Trace for filled calligraphy or logos."] : []),
      ...(!thinning.converged ? ["Thinning reached the safe iteration limit. Some very thick strokes may not be fully reduced."] : []),
    ],
  };
}

export function traceBitmap(imageData, settings = {}, onProgress) {
  const started = globalThis.performance?.now?.() ?? Date.now();
  const options = { ...DEFAULTS, ...settings };
  const width = Number(imageData?.width);
  const height = Number(imageData?.height);
  if (!width || !height || !imageData?.data || imageData.data.length !== width * height * 4) {
    throw new Error("The source image pixels could not be read.");
  }
  if (width * height > IMAGE_TRACE_LIMITS.finalPixels) {
    throw new Error("The decoded trace image exceeds the safe pixel limit. Reduce its size before tracing.");
  }
  const result = options.method === "centerline"
    ? traceCenterline(imageData, options, onProgress)
    : traceOutline(imageData, options, onProgress);
  result.stats.processingMs = Math.round((globalThis.performance?.now?.() ?? Date.now()) - started);
  result.preset = options.preset ?? null;
  return result;
}
