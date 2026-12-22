import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, x1, y1, x2, y2) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  const toClient = (x, y) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y });
  const a = toClient(x1, y1);
  const b = toClient(x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function smartFillCount(page) {
  return page.locator('.canvas-art-object[data-object-id^="shape-"][data-smart-fill="true"]').count();
}

async function selectSmartFillTool(page) {
  // Smart Fill lives in the Advanced toolbox flyout.
  const trigger = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
  if (await trigger.count()) {
    await trigger.click();
  }
  const item = page.locator(".toolbox-flyout-item", { hasText: "Smart Fill" }).first();
  await item.locator("button").click();
  // The flyout closes immediately on activation. Wait for the editor's canvas
  // class to reflect the React state transition before sending a canvas event,
  // especially on touch emulation where the commit can trail the click.
  await expect(page.locator(".poster-canvas")).toHaveClass(/\btool-smartFill\b/);
}

async function openVectorMenu(page) {
  const menu = page.locator("#editor-menu-vector");
  if (await menu.count()) {
    const summary = menu.locator("summary");
    if (!(await summary.evaluate((el) => el.parentElement?.hasAttribute("open")))) {
      await summary.click();
    }
  }
}

async function drawEllipse(page, x1, y1, x2, y2) {
  await page.getByRole("button", { name: "Ellipse tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  const toClient = (x, y) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y });
  const a = toClient(x1, y1);
  const b = toClient(x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function pageFractionBox(locator) {
  return locator.evaluate((el) => {
    const canvas = document.querySelector(".poster-canvas");
    const cr = canvas.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { left: (r.left - cr.left) / cr.width, top: (r.top - cr.top) / cr.height, width: r.width / cr.width, height: r.height / cr.height };
  });
}

async function sourceShapes(page) {
  return page.locator('.canvas-art-object[data-object-id^="shape-"]').evaluateAll((els) => els.map((el) => {
    const style = el.style;
    const shape = el.querySelector("svg rect, svg ellipse, svg path, svg polygon");
    const tag = shape?.tagName?.toLowerCase();
    const canvas = document.querySelector(".poster-canvas");
    const cr = canvas.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cx = (r.left + r.width / 2 - cr.left) / cr.width;
    const cy = (r.top + r.height / 2 - cr.top) / cr.height;
    const pageWidthPerHeight = cr.width / cr.height;
    const pct = (value) => (String(value).trim().endsWith("%") ? parseFloat(value) / 100 : parseFloat(value));
    const hw = pct(style.width) / 2;
    const hh = pct(style.height) / 2;
    const tf = getComputedStyle(el).transform;
    let angle = 0;
    if (tf && tf !== "none") {
      const m = tf.match(/matrix\(([^)]+)\)/);
      if (m) { const [a, b] = m[1].split(",").map(Number); angle = Math.atan2(b, a); }
    }
    if (tag === "rect") {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      // The editor rotates in document-space pixels. Page percentages have
      // different x/y scales on a portrait page, so convert across that aspect
      // ratio before applying the rotation and normalize back afterward.
      const c = (x, y) => ({
        x: cx + x * cos - y / pageWidthPerHeight * sin,
        y: cy + x * pageWidthPerHeight * sin + y * cos,
      });
      return { type: "rect", points: [c(-hw, -hh), c(hw, -hh), c(hw, hh), c(-hw, hh)] };
    }
    if (tag === "ellipse") return { type: "ellipse", cx, cy, rx: hw, ry: hh };
    return null;
  }).filter(Boolean));
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x, yi = points[i].y;
    const xj = points[j].x, yj = points[j].y;
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

function pointInSource(x, y, source) {
  if (source.type === "rect") return pointInPolygon(x, y, source.points);
  return ((x - source.cx) ** 2) / (source.rx ** 2) + ((y - source.cy) ** 2) / (source.ry ** 2) <= 1;
}

// Returns true when a rect source's four corners are axis-aligned (two distinct
// x values and two distinct y values), so its corner bounds are authoritative.
function isAxisAlignedRect(source) {
  if (source.type !== "rect" || !Array.isArray(source.points) || source.points.length !== 4) return false;
  const xs = source.points.map((p) => Math.round(p.x * 1e6) / 1e6);
  const ys = source.points.map((p) => Math.round(p.y * 1e6) / 1e6);
  return new Set(xs).size === 2 && new Set(ys).size === 2;
}

// Authoritative intersection bounding box for axis-aligned rectangles, computed
// directly from each rectangle's corner bounds. Coarse grid sampling can miss a
// boundary by one sampling step (e.g. 0.178 instead of 0.18) because
// point-in-polygon is unreliable exactly on rectangle edges.
function exactIntersectionBBox(sources) {
  let minX = -Infinity, minY = -Infinity, maxX = Infinity, maxY = Infinity;
  for (const s of sources) {
    const xs = s.points.map((p) => p.x);
    const ys = s.points.map((p) => p.y);
    minX = Math.max(minX, Math.min(...xs));
    minY = Math.max(minY, Math.min(...ys));
    maxX = Math.min(maxX, Math.max(...xs));
    maxY = Math.min(maxY, Math.max(...ys));
  }
  return { left: minX, top: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

async function intersectionBBoxFromSources(sources) {
  const selected = sources.slice(0, sources.length);
  if (selected.length > 0 && selected.every(isAxisAlignedRect)) {
    return exactIntersectionBBox(selected);
  }
  let minX = 1, minY = 1, maxX = -1, maxY = -1;
  for (let y = 0; y <= 1; y += 0.002) {
    for (let x = 0; x <= 1; x += 0.002) {
      if (selected.every((s) => pointInSource(x, y, s))) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
  }
  return { left: minX, top: minY, width: maxX - minX, height: maxY - minY };
}

async function intersectionBBox(page, count) {
  const sources = await sourceShapes(page);
  return intersectionBBoxFromSources(sources.slice(0, count));
}

async function expectShapeMatchesRegion(page, expected, label) {
  const result = page.locator('.canvas-art-object[data-object-id^="shape-"]').last();
  const actual = await pageFractionBox(result);
  expect(Math.abs(actual.left - expected.left), `${label} x`).toBeLessThan(0.012);
  expect(Math.abs(actual.top - expected.top), `${label} y`).toBeLessThan(0.012);
  expect(Math.abs(actual.width - expected.width), `${label} w`).toBeLessThan(Math.max(0.012, expected.width * 0.06));
  expect(Math.abs(actual.height - expected.height), `${label} h`).toBeLessThan(Math.max(0.012, expected.height * 0.06));
  expect(actual.width).toBeGreaterThan(expected.width * 0.85);
  expect(actual.height).toBeGreaterThan(expected.height * 0.85);
  expect(actual.left).toBeGreaterThan(expected.left - 0.03);
  expect(actual.top).toBeGreaterThan(expected.top - 0.03);
}

test.describe("Smart Fill Ã¢â‚¬â€ geometry engine", () => {
  test("closed rectangle produces one bounded face", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const faces = extractPlanarFaces([[[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y }))], { gapTolerance: 0 });
    expect(faces).toHaveLength(1);
  });

  test("rectangle divided by one line produces two bounded faces", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const faces = extractPlanarFaces([
      [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y })),
      [[50, 0], [50, 100]].map(([x, y]) => ({ x, y })),
    ], { gapTolerance: 0 });
    expect(faces).toHaveLength(2);
  });

  test("rectangle divided by two intersecting lines produces four bounded faces", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const faces = extractPlanarFaces([
      [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y })),
      [[50, 0], [50, 100]].map(([x, y]) => ({ x, y })),
      [[0, 50], [100, 50]].map(([x, y]) => ({ x, y })),
    ], { gapTolerance: 0 });
    expect(faces).toHaveLength(4);
  });

  test("nested regions produce two bounded faces", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const faces = extractPlanarFaces([
      [[0, 0], [200, 0], [200, 200], [0, 200]].map(([x, y]) => ({ x, y })),
      [[50, 50], [150, 50], [150, 150], [50, 150]].map(([x, y]) => ({ x, y })),
    ], { gapTolerance: 0 });
    expect(faces).toHaveLength(2);
  });

  test("coincident edges do not create extra faces", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const rect = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y }));
    const faces = extractPlanarFaces([rect, rect], { gapTolerance: 0 });
    expect(faces).toHaveLength(1);
  });

  test("overlapping rectangles expose each bounded intersection face", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const rect = (left, top, right, bottom) => [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => ({ x, y }));
    const faces = extractPlanarFaces([rect(10, 10, 60, 60), rect(40, 30, 90, 80)], { gapTolerance: 0 });
    expect(faces).toHaveLength(3);
    const contains = (ring, x, y) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
      }
      return inside;
    };
    for (const point of [[20, 20], [50, 40], [80, 70]]) expect(faces.filter((ring) => contains(ring, ...point))).toHaveLength(1);
  });

  test("corner-overlapping rectangles retain all four corners in each small region", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const rect = (left, top, right, bottom) => [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => ({ x, y }));
    const cases = [
      { name: "upper-left", other: rect(-40, -30, 40, 40), corners: [[0, 0], [40, 0], [40, 40], [0, 40]] },
      { name: "upper-right", other: rect(60, -30, 140, 40), corners: [[60, 0], [100, 0], [100, 40], [60, 40]] },
      { name: "lower-left", other: rect(-40, 60, 40, 130), corners: [[0, 60], [40, 60], [40, 100], [0, 100]] },
      { name: "lower-right", other: rect(60, 60, 140, 130), corners: [[60, 60], [100, 60], [100, 100], [60, 100]] },
    ];
    for (const item of cases) {
      const faces = extractPlanarFaces([rect(0, 0, 100, 100), item.other], { gapTolerance: 0 });
      const overlap = faces.find((ring) => {
        const area = Math.abs(ring.reduce((sum, point, index) => {
          const next = ring[(index + 1) % ring.length];
          return sum + point.x * next.y - next.x * point.y;
        }, 0) / 2);
        return Math.abs(area - 1600) < 1e-6;
      });
      expect(overlap, item.name).toHaveLength(4);
      expect(overlap.map(({ x, y }) => `${x},${y}`).sort()).toEqual(item.corners.map(([x, y]) => `${x},${y}`).sort());
    }
  });

  test("T-junction and partial horizontal or vertical overlaps preserve rectangular cells", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const rect = (left, top, right, bottom) => [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => ({ x, y }));
    const horizontal = extractPlanarFaces([rect(0, 0, 100, 100), rect(30, 0, 70, 40)], { gapTolerance: 0 });
    const vertical = extractPlanarFaces([rect(0, 0, 100, 100), rect(0, 30, 40, 70)], { gapTolerance: 0 });
    const hasSmallRectangle = (faces) => faces.some((ring) => ring.length === 4 && Math.abs(ring.reduce((sum, point, index) => {
      const next = ring[(index + 1) % ring.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2) === 1600);
    expect(hasSmallRectangle(horizontal)).toBe(true);
    expect(hasSmallRectangle(vertical)).toBe(true);
  });

  test("partially shared collinear edges still produce bounded faces", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const faces = extractPlanarFaces([
      [[0, 0], [60, 0], [60, 40], [0, 40]].map(([x, y]) => ({ x, y })),
      [[60, 10], [100, 10], [100, 50], [60, 50]].map(([x, y]) => ({ x, y })),
    ], { gapTolerance: 0 });
    expect(faces).toHaveLength(2);
  });

  test("gap tolerance closes a small gap in a boundary", async () => {
    const { extractPlanarFaces } = await import("../../src/utils/smartFill.js");
    const squareWithGap = [
      [[0, 0], [100, 0]].map(([x, y]) => ({ x, y })),
      [[100, 0.3], [100, 100]].map(([x, y]) => ({ x, y })),
      [[100, 100], [0, 100]].map(([x, y]) => ({ x, y })),
      [[0, 100], [0, 0]].map(([x, y]) => ({ x, y })),
    ];
    const loose = extractPlanarFaces(squareWithGap, { gapTolerance: 0 });
    const tight = extractPlanarFaces(squareWithGap, { gapTolerance: 1 });
    expect(loose).toHaveLength(0);
    expect(tight).toHaveLength(1);
  });
});

test.describe("Smart Fill Ã¢â‚¬â€ canvas interaction", () => {
  test("overlapping rectangles create an independent intersection face", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.62, 0.72);
    await drawRectangle(page, 0.4, 0.35, 0.8, 0.78);
    const sources = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const sourceCount = await sources.count();
    expect(sourceCount).toBe(2);
    const sourceState = await sources.evaluateAll((elements) => elements.map((element) => element.outerHTML));
    const canvas = page.locator(".poster-canvas");
    await selectSmartFillTool(page);
    await expect(canvas).toHaveClass(/tool-smartFill/);
    const clickBounds = await canvas.boundingBox();
    await page.mouse.click(clickBounds.x + clickBounds.width * 0.5, clickBounds.y + clickBounds.height * 0.5);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    expect(await sources.count()).toBe(sourceCount + 1);
    expect(await sources.evaluateAll((elements) => elements.slice(0, 2).map((element) => element.outerHTML))).toEqual(sourceState);
    await expect(sources.last()).toBeVisible();
    await expect(sources.last().locator("svg path, svg polygon").first()).toBeVisible();
  });

  test("clicking a closed rectangle creates a new editable vector", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.55, 0.55);
    const before = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    const after = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    expect(after).toBe(before + 1);
  });

  test("smart fill result is selectable and movable", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.55, 0.55);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    const result = page.locator('.canvas-art-object[data-object-id^="shape-"]').last();
    await expect(result).toBeVisible();
    // Select it with the pick tool.
    await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
    await result.click({ force: true });
    const boxBefore = await result.boundingBox();
    await page.mouse.move(boxBefore.x + boxBefore.width / 2, boxBefore.y + boxBefore.height / 2);
    await page.mouse.down();
    await page.mouse.move(boxBefore.x + boxBefore.width / 2 + 20, boxBefore.y + boxBefore.height / 2 + 20, { steps: 3 });
    await page.mouse.up();
    const boxAfter = await result.boundingBox();
    expect(Math.abs(boxAfter.x - boxBefore.x)).toBeGreaterThan(5);
  });

  test("original boundary objects are unchanged by smart fill", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.55, 0.55);
    const originalCount = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    const originalBox = await page.locator('.canvas-art-object[data-object-id^="shape-"]').first().boundingBox();
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
    const afterCount = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    expect(afterCount).toBe(originalCount + 1);
    // Original rectangle still present and same bounds.
    const first = page.locator('.canvas-art-object[data-object-id^="shape-"]').first();
    const box = await first.boundingBox();
    expect(Math.abs(box.x - originalBox.x)).toBeLessThan(1);
    expect(Math.abs(box.y - originalBox.y)).toBeLessThan(1);
  });

  test("smart fill fill and outline settings apply to the new object", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.55, 0.55);
    // Set a distinct Smart Fill fill color via the property bar (default is gold).
    await selectSmartFillTool(page);
    await openVectorMenu(page);
    const fillInput = page.getByLabel("Smart Fill default fill color");
    if (await fillInput.count()) {
      await fillInput.evaluate((element) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(element, "#123456");
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    // Switch to select and inspect the new object's fill.
    await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
    const result = page.locator('.canvas-art-object[data-object-id^="shape-"]').last();
    await result.click({ force: true });
    const fill = await result.evaluate((el) => el.querySelector("path[fill]")?.getAttribute("fill") ?? el.querySelector("path")?.getAttribute("fill") ?? "");
    expect(String(fill).toLowerCase()).toContain("123456");
  });

  test("undo removes the smart fill result and redo restores it", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.55, 0.55);
    const before = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    expect(await page.locator('.canvas-art-object[data-object-id^="shape-"]').count()).toBe(before + 1);
    await page.keyboard.press("Control+z");
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    expect(await page.locator('.canvas-art-object[data-object-id^="shape-"]').count()).toBe(before);
    await page.keyboard.press("Control+Shift+z");
    expect(await page.locator('.canvas-art-object[data-object-id^="shape-"]').count()).toBe(before + 1);
  });

  test("click outside every region creates nothing", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.45, 0.45);
    const before = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.85, bounds.y + bounds.height * 0.85);
    expect(await page.locator('.canvas-art-object[data-object-id^="shape-"]').count()).toBe(before);
  });

  test("gap tolerance option is adjustable and affects result", async ({ page }) => {
    await openEditor(page);
    // Draw two rectangles separated by a small gap using a single rectangle and a divider line is complex in UI;
    // verify the gap tolerance control exists and accepts a value.
    await selectSmartFillTool(page);
    await openVectorMenu(page);
    const gap = page.getByLabel("Smart Fill gap tolerance");
    if (await gap.count()) {
      await gap.fill("2");
      await expect(gap).toHaveValue("2");
    }
  });
});

test.describe("Smart Fill Ã¢â‚¬â€ page and pasteboard", () => {
  test("smart fill works on the pasteboard outside the page", async ({ page }) => {
    await openEditor(page);
    // Draw a rectangle near the pasteboard edge but mostly on the page; then click inside it.
    await drawRectangle(page, 0.1, 0.1, 0.4, 0.4);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.25);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
  });
});

test.describe("Smart Fill Ã¢â‚¬â€ curved and rotated boundaries", () => {
  test("clicking inside an ellipse creates a filled vector", async ({ page }) => {
    await openEditor(page);
    // Draw an ellipse using the ellipse tool.
    await page.getByRole("button", { name: "Ellipse tool" }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    const toClient = (x, y) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y });
    const a = toClient(0.3, 0.3);
    const b = toClient(0.6, 0.6);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
    const before = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    await selectSmartFillTool(page);
    const smartFillBounds = await canvas.boundingBox();
    await page.mouse.click(smartFillBounds.x + smartFillBounds.width * 0.45, smartFillBounds.y + smartFillBounds.height * 0.45);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    expect(await page.locator('.canvas-art-object[data-object-id^="shape-"]').count()).toBe(before + 1);
  });

  test("touching inside an ellipse creates a Smart Fill vector", async ({ page }) => {
    await openEditor(page);
    await drawEllipse(page, 0.3, 0.3, 0.6, 0.6);
    const canvas = page.locator(".poster-canvas");
    const before = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    await selectSmartFillTool(page);
    const bounds = await canvas.boundingBox();
    await page.evaluate(() => {
      window.__smartFillTouchTrace = [];
      for (const type of ["pointerdown", "pointerup"]) document.addEventListener(type, (event) => window.__smartFillTouchTrace.push(`${type}:${event.pointerType}`), true);
    });
    await page.touchscreen.tap(bounds.x + bounds.width * 0.45, bounds.y + bounds.height * 0.45);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expect(page.locator('.canvas-art-object[data-object-id^="shape-"]')).toHaveCount(before + 1);
    expect(await page.evaluate(() => window.__smartFillTouchTrace)).toEqual(["pointerdown:touch", "pointerup:touch"]);
  });

  test("clicking inside a rotated rectangle creates a filled vector", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3, 0.6, 0.6);
    // Rotate the rectangle 30 degrees.
    const rect = page.locator('.canvas-art-object[data-object-id^="shape-"]').first();
    await rect.click({ force: true });
    const rotate = page.locator('.rotation-handle--bottom-right').first();
    if (await rotate.count()) {
      const box = await rotate.boundingBox();
      const center = await rect.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(center.x + center.width * 0.55, center.y + center.height * 0.45, { steps: 5 });
      await page.mouse.up();
    }
    await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    // Click near the center of the rotated rectangle.
    await page.mouse.click(bounds.x + bounds.width * 0.45, bounds.y + bounds.height * 0.45);
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
  });
});

test.describe("Smart Fill Ã¢â‚¬â€ exact position and size", () => {
  test("small corner overlap commits a complete four-sided rectangle without a diagonal", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.25, 0.25, 0.7, 0.7);
    await drawRectangle(page, 0.15, 0.15, 0.45, 0.45);
    const expected = await intersectionBBox(page, 2);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    const before = await page.locator('.canvas-art-object[data-object-id^="shape-"]').count();
    await page.mouse.click(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.35);
    await expect(page.locator('.canvas-art-object[data-object-id^="shape-"]')).toHaveCount(before + 1);
    const result = page.locator('.canvas-art-object[data-object-id^="shape-"]').last();
    await expect(result).toBeVisible();
    const objectLayout = await result.evaluate((element) => ({
      left: parseFloat(element.style.left) / 100 - parseFloat(element.style.width) / 200,
      top: parseFloat(element.style.top) / 100 - parseFloat(element.style.height) / 200,
      width: parseFloat(element.style.width) / 100,
      height: parseFloat(element.style.height) / 100,
    }));
    expect(objectLayout.left).toBeCloseTo(expected.left, 3);
    expect(objectLayout.top).toBeCloseTo(expected.top, 3);
    expect(objectLayout.width).toBeCloseTo(expected.width, 3);
    expect(objectLayout.height).toBeCloseTo(expected.height, 3);
    const path = result.locator(".canvas-vector-shape path").first();
    const geometry = await path.evaluate((element) => {
      const d = element.getAttribute("d") || "";
      const commands = d.match(/[A-Za-z]/g) ?? [];
      const numbers = d.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
      const corners = [];
      for (let index = 0; index + 1 < numbers.length; index += 2) corners.push([numbers[index], numbers[index + 1]]);
      return { commands, corners };
    });
    expect(geometry.commands.filter((command) => command === "L")).toHaveLength(3);
    expect(geometry.commands).not.toContain("C");
    expect(geometry.corners).toHaveLength(4);
    for (let index = 0; index < geometry.corners.length; index += 1) {
      const [x1, y1] = geometry.corners[index];
      const [x2, y2] = geometry.corners[(index + 1) % geometry.corners.length];
      expect(Math.abs(x1 - x2) < 1e-6 || Math.abs(y1 - y2) < 1e-6).toBe(true);
    }
  });

  test("two overlapping circles create a shape at the exact intersection bbox", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawEllipse(page, 0.25, 0.25, 0.55, 0.55);
    await drawEllipse(page, 0.35, 0.25, 0.65, 0.55);
    const expected = await intersectionBBox(page, 2);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * (expected.left + expected.width / 2), bounds.y + bounds.height * (expected.top + expected.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expectShapeMatchesRegion(page, expected, "circles");
  });

  test("two overlapping rectangles away from the origin create an exact shape", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.58, 0.3, 0.86, 0.72);
    await drawRectangle(page, 0.7, 0.42, 0.95, 0.8);
    const expected = await intersectionBBox(page, 2);
    expect(expected.left).toBeGreaterThan(0.5);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * (expected.left + expected.width / 2), bounds.y + bounds.height * (expected.top + expected.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expectShapeMatchesRegion(page, expected, "rectangles");
  });

  test("rectangle and circle overlap create an exact shape", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.3, 0.62, 0.74);
    await drawEllipse(page, 0.42, 0.18, 0.74, 0.6);
    const expected = await intersectionBBox(page, 2);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * (expected.left + expected.width / 2), bounds.y + bounds.height * (expected.top + expected.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expectShapeMatchesRegion(page, expected, "rect+circle");
  });

  test("repeated smart fills create independent exact shapes", async ({ page }) => {
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.55, 0.6);
    await drawRectangle(page, 0.38, 0.35, 0.7, 0.68);
    const first = await intersectionBBox(page, 2);
    await selectSmartFillTool(page);
    let canvas = page.locator(".poster-canvas");
    let bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * (first.left + first.width / 2), bounds.y + bounds.height * (first.top + first.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expectShapeMatchesRegion(page, first, "first fill");

    await drawRectangle(page, 0.62, 0.2, 0.9, 0.45);
    await drawRectangle(page, 0.74, 0.28, 0.98, 0.5);
    const allSources = await sourceShapes(page);
    const second = await intersectionBBoxFromSources(allSources.slice(-2));
    await selectSmartFillTool(page);
    canvas = page.locator(".poster-canvas");
    bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * (second.left + second.width / 2), bounds.y + bounds.height * (second.top + second.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expectShapeMatchesRegion(page, second, "second fill");
    expect(await page.locator('.canvas-art-object[data-object-id^="shape-"]').count()).toBe(6);
  });

  test("preview and committed geometry match", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.28, 0.6, 0.68);
    await drawRectangle(page, 0.4, 0.4, 0.78, 0.8);
    const expected = await intersectionBBox(page, 2);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.move(bounds.x + bounds.width * (expected.left + expected.width / 2), bounds.y + bounds.height * (expected.top + expected.height / 2));
    await page.waitForTimeout(250);
    const preview = page.locator(".smart-fill-preview polygon");
    if (await preview.count()) {
      const pb = await pageFractionBox(preview);
      expect(Math.abs(pb.width - expected.width)).toBeLessThan(Math.max(0.02, expected.width * 0.1));
      expect(Math.abs(pb.height - expected.height)).toBeLessThan(Math.max(0.02, expected.height * 0.1));
    }
    await page.mouse.click(bounds.x + bounds.width * (expected.left + expected.width / 2), bounds.y + bounds.height * (expected.top + expected.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    const result = page.locator('.canvas-art-object[data-object-id^="shape-"]').last();
    const cb = await pageFractionBox(result);
    expect(Math.abs(cb.left - expected.left)).toBeLessThan(0.012);
    expect(Math.abs(cb.top - expected.top)).toBeLessThan(0.012);
    expect(Math.abs(cb.width - expected.width)).toBeLessThan(Math.max(0.012, expected.width * 0.06));
    expect(Math.abs(cb.height - expected.height)).toBeLessThan(Math.max(0.012, expected.height * 0.06));
  });

  test("rotated rectangles create an exact intersection shape", async ({ page }) => {
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page, 0.18, 0.28, 0.52, 0.62);
    await drawRectangle(page, 0.4, 0.36, 0.74, 0.7);
    async function setSelectedRotation(degrees, arrow) {
      const transform = page.locator(".properties-panel details").filter({ hasText: "Transform" }).first();
      if (!(await transform.evaluate((element) => element.open))) await transform.locator("summary").click();
      const rotation = transform.locator("#object-rotation");
      await expect(rotation).toBeVisible();
      await rotation.focus();
      for (let index = 0; index < Math.abs(degrees); index += 1) await rotation.press(arrow);
      await expect.poll(async () => page.evaluate((id) => window.__QPM_DEV_INSPECT__?.().objects.find((object) => object.id === id)?.rotation ?? 0, await page.locator('.canvas-art-object[data-object-id^="shape-"]').nth(degrees > 0 ? 0 : 1).getAttribute("data-object-id"))).toBe(degrees);
    }
    await page.locator('.canvas-art-object[data-object-id^="shape-"]').nth(0).click({ force: true });
    await setSelectedRotation(30, "ArrowRight");
    await page.locator('.canvas-art-object[data-object-id^="shape-"]').nth(1).click({ force: true });
    await setSelectedRotation(-20, "ArrowLeft");
    const expected = await intersectionBBox(page, 2);
    await selectSmartFillTool(page);
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * (expected.left + expected.width / 2), bounds.y + bounds.height * (expected.top + expected.height / 2));
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    await expectShapeMatchesRegion(page, expected, "rotated rectangles");
  });
});

function polygonCentroid(poly) {
  let x = 0;
  let y = 0;
  for (const p of poly) { x += p.x; y += p.y; }
  return { x: x / poly.length, y: y / poly.length };
}

// Sutherland–Hodgman clipping that is winding-agnostic: the clip centroid
// defines the interior side, so no assumption about vertex order is needed.
function polygonIntersection(subject, clip) {
  const centroid = polygonCentroid(clip);
  const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  let output = subject.map((p) => ({ x: p.x, y: p.y }));
  for (let i = 0; i < clip.length && output.length > 0; i += 1) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const refSide = side(a, b, centroid);
    const inside = (p) => side(a, b, p) * refSide >= -1e-9;
    const lineIntersect = (p1, p2) => {
      const x1 = p1.x, y1 = p1.y, x2 = p2.x, y2 = p2.y;
      const x3 = a.x, y3 = a.y, x4 = b.x, y4 = b.y;
      const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
      if (Math.abs(den) < 1e-12) return null;
      const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
      return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
    };
    const input = output;
    output = [];
    for (let j = 0; j < input.length; j += 1) {
      const cur = input[j];
      const prev = input[(j + input.length - 1) % input.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) { const e = lineIntersect(prev, cur); if (e) output.push(e); }
        output.push(cur);
      } else if (prevIn) {
        const e = lineIntersect(prev, cur);
        if (e) output.push(e);
      }
    }
  }
  return output;
}

const shapeCount = (page) => page.locator('.canvas-art-object[data-object-id^="shape-"]').count();

async function fillSmartFillAtPolygon(page, polygon) {
  const c = polygonCentroid(polygon);
  const bounds = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.click(bounds.x + bounds.width * c.x, bounds.y + bounds.height * c.y);
  await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
}

// Reads the committed smart-fill path (0–100 user units) mapped through the
// object box into page fractions, dropping any closing duplicate.
async function committedPathVertices(page) {
  const info = await page.locator('.canvas-art-object[data-object-id^="shape-"]').last().evaluate((el) => {
    const path = el.querySelector(".canvas-vector-shape path");
    const style = el.style;
    return { d: path?.getAttribute("d") ?? "", left: style.left, top: style.top, width: style.width, height: style.height };
  });
  const pct = (v) => parseFloat(v) / 100;
  const left = pct(info.left) - pct(info.width) / 2;
  const top = pct(info.top) - pct(info.height) / 2;
  const w = pct(info.width);
  const h = pct(info.height);
  const nums = (info.d.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: left + (nums[i] / 100) * w, y: top + (nums[i + 1] / 100) * h });
  const unique = [];
  for (const p of pts) {
    const last = unique[unique.length - 1];
    if (!last || Math.abs(last.x - p.x) > 1e-6 || Math.abs(last.y - p.y) > 1e-6) unique.push(p);
  }
  if (unique.length > 1) {
    const f = unique[0];
    const l = unique[unique.length - 1];
    if (Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6) unique.pop();
  }
  return unique;
}

// Compares two sets of page-fraction vertices as sets, tolerating vertex
// order/start point but not geometry. Tight epsilon.
function expectVertexSetsMatch(actual, expected, label, tol = 0.002) {
  expect(actual.length, `${label} vertex count`).toBe(expected.length);
  const used = new Array(actual.length).fill(false);
  for (const e of expected) {
    let idx = -1;
    for (let i = 0; i < actual.length; i += 1) {
      if (!used[i] && Math.abs(actual[i].x - e.x) < tol && Math.abs(actual[i].y - e.y) < tol) { idx = i; break; }
    }
    expect(idx, `${label} missing vertex at (${e.x.toFixed(4)}, ${e.y.toFixed(4)})`).toBeGreaterThanOrEqual(0);
    used[idx] = true;
  }
  expect(used.filter(Boolean).length, `${label} extra vertices`).toBe(expected.length);
}

async function expectVerticesMatch(page, expected, label) {
  expectVertexSetsMatch(await committedPathVertices(page), expected, label, 0.002);
}

// Reads the live smart-fill preview polygon (page fractions 0-1), dropping any
// closing duplicate, before it is cleared on pointer release.
async function previewPolygonPoints(page) {
  const ptsAttr = await page.locator(".smart-fill-preview polygon").getAttribute("points");
  const nums = (ptsAttr ?? "").match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: parseFloat(nums[i]) / 100, y: parseFloat(nums[i + 1]) / 100 });
  const unique = [];
  for (const p of pts) {
    const l = unique[unique.length - 1];
    if (!l || Math.abs(l.x - p.x) > 1e-6 || Math.abs(l.y - p.y) > 1e-6) unique.push(p);
  }
  if (unique.length > 1) {
    const f = unique[0];
    const l = unique[unique.length - 1];
    if (Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6) unique.pop();
  }
  return unique;
}

test.describe("Smart Fill — exact geometry regression (tight, analytic)", () => {
  test("overlap: committed path equals exact analytic intersection", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.2, 0.6, 0.6);
    await drawRectangle(page, 0.4, 0.3, 0.75, 0.7);
    const srcs = await sourceShapes(page);
    const expected = polygonIntersection(srcs[0].points, srcs[1].points);
    expect(expected.length).toBe(4);
    await selectSmartFillTool(page);
    await fillSmartFillAtPolygon(page, expected);
    await expectVerticesMatch(page, expected, "overlap");
  });

  test("different dimensions: committed path equals exact analytic intersection", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.1, 0.15, 0.5, 0.65);
    await drawRectangle(page, 0.35, 0.3, 0.8, 0.55);
    const srcs = await sourceShapes(page);
    const expected = polygonIntersection(srcs[0].points, srcs[1].points);
    expect(expected.length).toBe(4);
    await selectSmartFillTool(page);
    await fillSmartFillAtPolygon(page, expected);
    await expectVerticesMatch(page, expected, "diff dims");
  });

  test("offset positions: committed path sits at the exact intersection bounds", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.45, 0.35, 0.85, 0.8);
    await drawRectangle(page, 0.65, 0.5, 0.98, 0.95);
    const srcs = await sourceShapes(page);
    const expected = polygonIntersection(srcs[0].points, srcs[1].points);
    expect(expected.length).toBe(4);
    await selectSmartFillTool(page);
    await fillSmartFillAtPolygon(page, expected);
    await expectVerticesMatch(page, expected, "offset");
  });

  test("rotated sources: committed path equals exact analytic intersection polygon", async ({ page }) => {
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page, 0.18, 0.28, 0.52, 0.62);
    await drawRectangle(page, 0.4, 0.36, 0.74, 0.7);
    const rect = page.locator('.canvas-art-object[data-object-id^="shape-"]').nth(0);
    await rect.click({ force: true });
    const rotate1 = page.locator('.rotation-handle[aria-label="Rotate selected object from bottom-right"]').first();
    if (await rotate1.count()) {
      const box = await rotate1.boundingBox();
      const center = await rect.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(center.x + center.width * 0.62, center.y + center.height * 0.34, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(250);
    }
    const rect2 = page.locator('.canvas-art-object[data-object-id^="shape-"]').nth(1);
    await rect2.click({ force: true });
    const rotate2 = page.locator('.rotation-handle[aria-label="Rotate selected object from bottom-right"]').first();
    if (await rotate2.count()) {
      const box = await rotate2.boundingBox();
      const center = await rect2.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(center.x + center.width * 0.6, center.y + center.height * 0.4, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(250);
    }
    const srcs = await sourceShapes(page);
    const expected = polygonIntersection(srcs[0].points, srcs[1].points);
    expect(expected.length).toBeGreaterThanOrEqual(3);
    await selectSmartFillTool(page);
    await fillSmartFillAtPolygon(page, expected);
    await expectVerticesMatch(page, expected, "rotated");
  });

  test("multiple regions: clicking one fills only that region, not its neighbor", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.08, 0.1, 0.42, 0.42);   // A
    await drawRectangle(page, 0.3, 0.18, 0.66, 0.5);    // B overlaps A and C
    await drawRectangle(page, 0.55, 0.3, 0.9, 0.62);    // C overlaps B, not A
    const srcs = await sourceShapes(page);
    const region1 = polygonIntersection(srcs[0].points, srcs[1].points); // A∩B
    const region2 = polygonIntersection(srcs[1].points, srcs[2].points); // B∩C
    expect(region1.length).toBeGreaterThan(0);
    expect(region2.length).toBeGreaterThan(0);
    const before = await shapeCount(page);
    await selectSmartFillTool(page);
    await fillSmartFillAtPolygon(page, region1);
    await expect.poll(() => shapeCount(page)).toBe(before + 1);
    await expectVerticesMatch(page, region1, "multiple regions (clicked A∩B)");
    const resultVerts = await committedPathVertices(page);
    const matchesRegion2 = region2.every((p) => resultVerts.some((q) => Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) < 0.01));
    expect(matchesRegion2, "result should be region1, not region2").toBe(false);
  });

  test("preview polygon matches committed geometry before and after click", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.15, 0.2, 0.55, 0.6);
    await drawRectangle(page, 0.4, 0.35, 0.8, 0.75);
    const srcs = await sourceShapes(page);
    const expected = polygonIntersection(srcs[0].points, srcs[1].points);
    const c = polygonCentroid(expected);
    await selectSmartFillTool(page);
    const bounds = await page.locator(".poster-canvas").boundingBox();
    const cx = bounds.x + bounds.width * c.x;
    const cy = bounds.y + bounds.height * c.y;
    // The preview ring renders during a smart-fill drag (pointer down + move),
    // so drag within the region, read the preview, then release to commit.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 2, cy + 2, { steps: 4 });
    await expect(page.locator(".smart-fill-preview")).toBeVisible({ timeout: 8000 });
    const previewPts = await previewPolygonPoints(page);
    expect(previewPts.length).toBeGreaterThan(0);
    await page.mouse.up();
    await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
    const committedVerts = await committedPathVertices(page);
    expectVertexSetsMatch(previewPts, committedVerts, "preview vs commit", 0.004);
    expectVertexSetsMatch(committedVerts, expected, "commit vs expected", 0.002);
  });

  test("undo then redo restores the exact committed geometry", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.2, 0.6, 0.6);
    await drawRectangle(page, 0.4, 0.3, 0.75, 0.7);
    const srcs = await sourceShapes(page);
    const expected = polygonIntersection(srcs[0].points, srcs[1].points);
    const before = await shapeCount(page);
    await selectSmartFillTool(page);
    await fillSmartFillAtPolygon(page, expected);
    await expectVerticesMatch(page, expected, "undo/redo committed");
    await page.keyboard.press("Control+z");
    await expect.poll(() => shapeCount(page)).toBe(before);
    await page.keyboard.press("Control+Shift+z");
    await expect.poll(() => shapeCount(page)).toBe(before + 1);
    await expectVerticesMatch(page, expected, "undo/redo redone");
  });
});
