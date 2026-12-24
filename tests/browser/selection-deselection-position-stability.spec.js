import { expect, test } from "@playwright/test";

const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=",
  "base64",
);

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function inspect(page) {
  return page.evaluate(() => window.__QPM_DEV_INSPECT__());
}

async function objectById(page, id) {
  const state = await inspect(page);
  const visit = (items) => {
    for (const item of items ?? []) {
      if (item.id === id) return item;
      const nested = visit(item.children);
      if (nested) return nested;
    }
    return null;
  };
  return visit(state.objects);
}

async function drawShape(page, tool, start, end) {
  await page.getByRole("button", { name: `${tool} tool` }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  const point = ([x, y]) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y });
  await page.mouse.move(...Object.values(point(start)));
  await page.mouse.down();
  await page.mouse.move(...Object.values(point(end)), { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  const created = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(created).toBeVisible();
  return created.getAttribute("data-object-id");
}

async function addPreset(page, label) {
  await page.getByRole("button", { name: "Add shape" }).click();
  const picker = page.getByRole("dialog", { name: "Choose an Islamic shape" });
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: label, exact: true }).click();
  const state = await inspect(page);
  expect(state.selectedId).toBeTruthy();
  return state.selectedId;
}

async function addSmartFill(page) {
  await drawShape(page, "Rectangle", [0.2, 0.2], [0.72, 0.72]);
  await page.getByRole("button", { name: /Open advanced and color tools/i }).first().click();
  await page.locator(".toolbox-flyout-item", { hasText: "Smart Fill" }).getByRole("button").click();
  const canvas = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.click(canvas.x + canvas.width * 0.45, canvas.y + canvas.height * 0.45);
  await expect(page.locator(".vector-message")).toContainText("Smart Fill created");
  const state = await inspect(page);
  const object = state.objects.find((item) => item.smartFill);
  expect(object, "Smart Fill object must exist in actual application state").toBeTruthy();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  return object.id;
}

async function addFreehand(page) {
  const stateBefore = await inspect(page);
  const knownIds = new Set(stateBefore.objects.map((object) => object.id));
  await page.getByRole("button", { name: "Freehand tool" }).click();
  const bounds = await page.locator(".poster-canvas").boundingBox();
  const points = [[0.24, 0.58], [0.29, 0.51], [0.34, 0.57], [0.39, 0.48], [0.44, 0.56]]
    .map(([x, y]) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y }));
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 2 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  const stateAfter = await inspect(page);
  const created = stateAfter.objects.find((object) => !knownIds.has(object.id) && object.shape === "custom");
  expect(created, "Freehand path must exist in actual application state").toBeTruthy();
  return created.id;
}

async function addImportedSvg(page) {
  const existing = new Set((await inspect(page)).objects.map((object) => object.id));
  await page.locator('input[type="file"][accept=".svg,image/svg+xml"]').setInputFiles({
    name: "selection-stability.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M8 12H92V88H8Z" fill="#26784f" stroke="#153329" stroke-width="5"/></svg>'),
  });
  await expect.poll(async () => (await inspect(page)).objects.some((object) => !existing.has(object.id) && object.svgImported)).toBe(true);
  const created = (await inspect(page)).objects.find((object) => !existing.has(object.id) && object.svgImported);
  return created.id;
}

async function addText(page) {
  const existing = new Set((await inspect(page)).objects.map((object) => object.id));
  await page.getByRole("button", { name: "Text tool" }).click();
  const canvas = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.click(canvas.x + canvas.width * 0.62, canvas.y + canvas.height * 0.35);
  const editor = page.locator("[data-canvas-text-editor]");
  await expect(editor).toBeVisible();
  await editor.fill("Selection stays still");
  await editor.press("Escape");
  await expect.poll(async () => (await inspect(page)).objects.some((object) => !existing.has(object.id) && object.type === "text")).toBe(true);
  return (await inspect(page)).objects.find((object) => !existing.has(object.id) && object.type === "text").id;
}

async function addImage(page) {
  const existing = new Set((await inspect(page)).objects.map((object) => object.id));
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
    name: "selection-stability.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await expect.poll(async () => (await inspect(page)).objects.some((object) => !existing.has(object.id) && object.type === "image")).toBe(true);
  const created = (await inspect(page)).objects.find((object) => !existing.has(object.id) && object.type === "image");
  const image = page.locator(`.canvas-art-object[data-object-id="${created.id}"] img`).first();
  await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBe(1);
  return created.id;
}

async function captureGeometry(page, ids) {
  return page.evaluate((objectIds) => {
    const state = window.__QPM_DEV_INSPECT__();
    const canvas = document.querySelector(".poster-canvas");
    const find = (items, id) => {
      for (const item of items ?? []) {
        if (item.id === id) return item;
        const nested = find(item.children, id);
        if (nested) return nested;
      }
      return null;
    };
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      const round = (value) => Math.round(value * 1e6) / 1e6;
      return { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) };
    };
    const layoutBox = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      const round = (value) => Math.round(value * 1e4) / 1e4;
      return { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) };
    };
    const rendered = objectIds.map((id) => {
      const object = find(state.objects, id);
      const art = document.querySelector(`.canvas-art-object[data-object-id="${CSS.escape(String(id))}"]`);
      const control = document.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(id))}"]`);
      if (!object || !art || !control) throw new Error(`Missing runtime object or render layer for ${id}`);
      const content = art.querySelector(".canvas-object-content");
      const visualElements = [...content.querySelectorAll("svg, svg *, .canvas-text-fill, .canvas-image, .canvas-shape")];
      return {
        object: JSON.parse(JSON.stringify(object)),
        art: {
          style: { left: art.style.left, top: art.style.top, width: art.style.width, height: art.style.height, transform: art.style.transform, transformOrigin: art.style.transformOrigin },
          contentTransform: getComputedStyle(content).transform,
          visuals: visualElements.map((element) => {
            let svgBox = null;
            if (typeof element.getBBox === "function") {
              try {
                const bounds = element.getBBox();
                svgBox = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
              } catch { /* Non-rendered SVG definition nodes have no geometry. */ }
            }
            return { tag: element.tagName.toLowerCase(), svgBox, markup: element.outerHTML };
          }),
        },
        control: {
          style: { left: control.style.left, top: control.style.top, width: control.style.width, height: control.style.height, transform: control.style.transform, transformOrigin: control.style.transformOrigin },
        },
      };
    });
    const canvasTransform = getComputedStyle(canvas).transform;
    const matrix = canvasTransform === "none" ? null : new DOMMatrix(canvasTransform);
    return {
      selectedIds: [...state.selectedIds],
      layout: {
        viewport: { width: window.innerWidth, height: window.innerHeight, clientWidth: document.documentElement.clientWidth, clientHeight: document.documentElement.clientHeight },
        workspace: layoutBox(".editor-workspace"),
        stage: layoutBox(".editor-stage"),
        wrap: layoutBox(".canvas-wrap"),
        canvas: box(canvas),
        canvasTransform,
        canvasScale: matrix?.a ?? 1,
        propertyBar: layoutBox(".editor-property-bar"),
      },
      rendered,
    };
  }, ids);
}

async function waitForStableWorkspace(page) {
  let prior = null;
  let stablePolls = 0;
  await expect.poll(async () => {
    const current = await page.locator(".poster-canvas").evaluate((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 1e4) / 1e4);
    });
    const serialized = JSON.stringify(current);
    stablePolls = serialized === prior ? stablePolls + 1 : 0;
    prior = serialized;
    return stablePolls;
  }).toBeGreaterThanOrEqual(2);
}

async function findEmptyWorkspacePoint(page) {
  const point = await page.evaluate(() => {
    const wrap = document.querySelector(".canvas-wrap");
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    const fractions = [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92];
    for (const fy of fractions) {
      for (const fx of fractions) {
        const x = rect.left + rect.width * fx;
        const y = rect.top + rect.height * fy;
        const hit = document.elementFromPoint(x, y);
        if (!hit || !wrap.contains(hit)) continue;
        if (hit.closest(".canvas-art-object, .canvas-control-object, .selection-overlay, .selection-handles, .rotation-handle, .canvas-view-controls")) continue;
        return {
          x,
          y,
          hit: { tag: hit.tagName.toLowerCase(), id: hit.id, className: typeof hit.className === "string" ? hit.className : "" },
        };
      }
    }
    return null;
  });
  expect(point, "a visible empty workspace hit target must be available for deselection").toBeTruthy();
  return point;
}

async function expectThreeStableCycles(page, ids) {
  await waitForStableWorkspace(page);
  const selected = await captureGeometry(page, ids);
  expect(selected.selectedIds).toEqual(ids);
  const stableGeometry = selected.rendered;
  const stableLayout = selected.layout;
  for (let cycle = 0; cycle < 3; cycle += 1) {
    const emptyPoint = await findEmptyWorkspacePoint(page);
    console.info(`SELECTION_DESELECT_HIT ${JSON.stringify({ cycle: cycle + 1, ...emptyPoint })}`);
    await page.mouse.click(emptyPoint.x, emptyPoint.y);
    await expect.poll(async () => (await inspect(page)).selectedIds).toEqual([]);
    await waitForStableWorkspace(page);
    const deselected = await captureGeometry(page, ids);
    console.info(`SELECTION_LAYOUT_FRAME ${JSON.stringify({ cycle: cycle + 1, selected: selected.layout, deselected: deselected.layout })}`);
    expect(deselected.layout, `workspace and canvas frame changed while deselecting, cycle ${cycle + 1}`).toEqual(stableLayout);
    expect(deselected.rendered, `document and rendered geometry changed while deselecting, cycle ${cycle + 1}`).toEqual(stableGeometry);
    for (const [index, id] of ids.entries()) {
      if (index > 0) await page.keyboard.down("Shift");
      await page.locator(`.canvas-control-object[data-object-id="${id}"]`).click();
      if (index > 0) await page.keyboard.up("Shift");
    }
    await expect.poll(async () => (await inspect(page)).selectedIds).toEqual(ids);
    await waitForStableWorkspace(page);
    const reselected = await captureGeometry(page, ids);
    expect(reselected.layout, `workspace and canvas frame changed while reselecting, cycle ${cycle + 1}`).toEqual(stableLayout);
    expect(reselected.rendered, `document and rendered geometry changed while reselecting, cycle ${cycle + 1}`).toEqual(stableGeometry);
  }
}

async function setZoomNear(page, targetPercent) {
  const readZoom = async () => Number((await page.locator(".editor-command-bar .command-zoom-value").textContent()).replace("%", ""));
  for (let step = 0; step < 8; step += 1) {
    const current = await readZoom();
    if (Math.abs(current - targetPercent) <= 1) return current;
    const deltaY = Math.max(-200, Math.min(200, -100 * Math.log(targetPercent / current) / Math.log(1.2)));
    const selectedId = (await inspect(page)).selectedIds[0];
    const selectedBox = await page.locator(`.canvas-art-object[data-object-id="${selectedId}"]`).boundingBox();
    expect(selectedBox, "selected object must remain rendered while changing zoom").toBeTruthy();
    await page.mouse.move(selectedBox.x + selectedBox.width / 2, selectedBox.y + selectedBox.height / 2);
    await page.mouse.wheel(0, deltaY);
    let priorTransform = "";
    let stableTransforms = 0;
    await expect.poll(async () => {
      const transform = await page.locator(".poster-canvas").evaluate((canvas) => getComputedStyle(canvas).transform);
      stableTransforms = transform === priorTransform ? stableTransforms + 1 : 0;
      priorTransform = transform;
      return stableTransforms;
    }, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    await expect.poll(readZoom).not.toBe(current);
  }
  throw new Error(`Could not reach a zoom near ${targetPercent}%; current zoom is ${await readZoom()}%.`);
}

test.describe("Selection and deselection position stability", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Document geometry verification uses the desktop editor workspace.");
    await openEditor(page);
  });

  for (const entry of [
    { name: "rectangle", create: (page) => drawShape(page, "Rectangle", [0.18, 0.18], [0.34, 0.34]) },
    { name: "ellipse", create: (page) => drawShape(page, "Ellipse", [0.18, 0.18], [0.34, 0.34]) },
    { name: "polygon", create: (page) => drawShape(page, "Polygon", [0.18, 0.18], [0.34, 0.34]) },
    { name: "predefined star", create: (page) => addPreset(page, "Star · ستارہ") },
    { name: "8 point predefined star", create: (page) => addPreset(page, "8 Point Islamic Star") },
    { name: "freehand vector", create: addFreehand },
    { name: "Smart Fill vector", create: addSmartFill },
    { name: "imported SVG vector", create: addImportedSvg },
    { name: "text object", create: addText },
    { name: "raster image", create: addImage },
  ]) {
    test(`${entry.name} stays geometrically stable through three selection cycles`, async ({ page }) => {
      const id = await entry.create(page);
      await page.getByRole("button", { name: "Pick / Selection tool" }).click();
      const object = page.locator(`.canvas-control-object[data-object-id="${id}"]`);
      await expect(object).toBeVisible();
      await object.click();
      await expect.poll(async () => (await inspect(page)).selectedIds).toEqual([id]);
      await expectThreeStableCycles(page, [id]);
    });
  }

  test("geometry stays stable at 50%, 100%, 200%, and 400% zoom", async ({ page }) => {
    test.setTimeout(120_000);
    const id = await drawShape(page, "Rectangle", [0.2, 0.2], [0.4, 0.4]);
    const object = page.locator(`.canvas-control-object[data-object-id="${id}"]`);
    await object.click();
    const measuredZooms = [];
    for (const target of [50, 100, 200, 400]) {
      const measured = await setZoomNear(page, target);
      measuredZooms.push(measured);
      expect(Math.abs(measured - target), `zoom target ${target}% was not reached closely`).toBeLessThanOrEqual(1);
      await expectThreeStableCycles(page, [id]);
    }
    console.info(`SELECTION_STABILITY_ZOOM_READOUTS ${JSON.stringify(measuredZooms)}`);
  });

  test("multi-selection keeps each object's geometry unchanged", async ({ page }) => {
    test.setTimeout(60_000);
    const firstId = await drawShape(page, "Rectangle", [0.14, 0.2], [0.28, 0.34]);
    const secondId = await drawShape(page, "Ellipse", [0.62, 0.58], [0.78, 0.76]);
    const first = page.locator(`.canvas-control-object[data-object-id="${firstId}"]`);
    const second = page.locator(`.canvas-control-object[data-object-id="${secondId}"]`);
    await first.click();
    await page.keyboard.down("Shift");
    await second.click();
    await page.keyboard.up("Shift");
    await expect.poll(async () => (await inspect(page)).selectedIds).toEqual([firstId, secondId]);
    await expectThreeStableCycles(page, [firstId, secondId]);
  });

  test("canvas panning leaves selected and deselected document geometry unchanged", async ({ page }) => {
    const id = await drawShape(page, "Rectangle", [0.2, 0.2], [0.4, 0.4]);
    const canvas = await page.locator(".poster-canvas").boundingBox();
    await page.getByRole("button", { name: "Pan tool" }).click();
    await page.mouse.move(canvas.x + canvas.width * 0.92, canvas.y + canvas.height * 0.9);
    await page.mouse.down();
    await page.mouse.move(canvas.x + canvas.width * 0.92 + 32, canvas.y + canvas.height * 0.9 + 18, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Pick / Selection tool" }).click();
    const object = page.locator(`.canvas-control-object[data-object-id="${id}"]`);
    await object.click();
    await expect.poll(async () => (await inspect(page)).selectedIds).toEqual([id]);
    await expectThreeStableCycles(page, [id]);
  });
});
