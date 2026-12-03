import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

async function startEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function importSvgMarkup(page, markup, addedObjects = 1) {
  const expectedCount = await page.locator(".canvas-control-object[data-object-id^='svg-']").count() + addedObjects;
  await page.locator('input[accept=".svg,image/svg+xml"]').setInputFiles({
    name: `boolean-input-${expectedCount}.svg`,
    mimeType: "image/svg+xml",
    buffer: Buffer.from(markup),
  });
  await expect(page.locator(".canvas-control-object[data-object-id^='svg-']")).toHaveCount(expectedCount);
  const notice = page.locator(".svg-import-notice");
  if (await notice.isVisible()) await notice.getByRole("button", { name: "Dismiss SVG import message" }).click();
}

async function importPath(page, pathData, fill, attributes = "") {
  await importSvgMarkup(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${pathData}" fill="${fill}" ${attributes}/></svg>`);
}

async function selectImportedPaths(page) {
  const imported = page.locator(".canvas-control-object[data-object-id^='svg-']");
  const ids = await imported.evaluateAll((items) => items.map((item) => item.getAttribute("data-object-id")));
  const arrange = page.locator("#editor-menu-arrange");
  if (!(await arrange.evaluate((element) => element.open))) await arrange.locator("summary").click();
  await page.locator("#toolbar-canvas-layers").selectOption(ids);

  const vector = page.locator("#editor-menu-vector");
  if (!(await vector.evaluate((element) => element.open))) await vector.locator("summary").click();
  return { ids, imported, vector };
}

async function dragPointer(page, start, end) {
  if (page.viewportSize().width <= 600) {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
    await page.waitForTimeout(80);
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, id: 1 }] });
    await page.waitForTimeout(80);
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: end.x, y: end.y, id: 1 }] });
    await page.waitForTimeout(80);
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
    return;
  }
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
}

async function drawPrimitive(page, shape, start, end) {
  const toolbox = page.getByRole("complementary", { name: "Drawing and editing tools" });
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-vector");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: shape, exact: true }).click();
  } else {
    await toolbox.getByRole("button", { name: `${shape} tool` }).click();
  }
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await dragPointer(page,
    { x: bounds.x + bounds.width * start.x, y: bounds.y + bounds.height * start.y },
    { x: bounds.x + bounds.width * end.x, y: bounds.y + bounds.height * end.y });
  const object = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(object.locator(".canvas-primitive-vector")).toBeAttached();
}

async function selectDrawnShapes(page) {
  const imported = page.locator('.canvas-control-object[data-object-id^="shape-"]');
  const ids = await imported.evaluateAll((items) => items.map((item) => item.dataset.objectId));
  const arrange = page.locator("#editor-menu-arrange");
  if (!(await arrange.evaluate((element) => element.open))) await arrange.locator("summary").click();
  await page.locator("#toolbar-canvas-layers").selectOption(ids);
  const vector = page.locator("#editor-menu-vector");
  if (!(await vector.evaluate((element) => element.open))) await vector.locator("summary").click();
  return vector;
}

test("Intersect preserves imported sources and creates an independently editable vector", async ({ page }, testInfo) => {
  if (testInfo.project.name === "desktop-edge") {
    await page.addInitScript(() => {
      Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
    });
  }
  await startEditor(page);
  await importPath(page, "M10 10 L90 10 L90 90 L10 90 Z", "#17352c");
  await importPath(page, "M50 0 L100 50 L50 100 Z", "#d5ad62", 'fill-opacity="0.25" stroke="#123456" stroke-opacity="0.4" stroke-linejoin="miter"');
  const { vector } = await selectImportedPaths(page);
  const sourceSnapshot = await page.locator(".canvas-control-object[data-object-id^='svg-']").evaluateAll((items) => items.map((item) => ({
    id: item.dataset.objectId,
    left: item.style.left,
    top: item.style.top,
    width: item.style.width,
    height: item.style.height,
    transform: item.style.transform,
    path: item.querySelector(".canvas-custom-vector path")?.getAttribute("d"),
    fill: item.querySelector(".canvas-custom-vector path")?.getAttribute("fill"),
    fillOpacity: item.querySelector(".canvas-custom-vector path")?.getAttribute("fill-opacity"),
    stroke: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke"),
    strokeOpacity: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke-opacity"),
    strokeWidth: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke-width"),
    strokeLinejoin: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke-linejoin"),
  })));
  const intersect = vector.getByRole("button", { name: "Intersect", exact: true });
  await expect(intersect).toBeEnabled();
  await intersect.click();
  const result = page.locator(".canvas-control-object[data-object-id^='boolean-']");
  await expect(result).toHaveCount(1);
  await expect(page.locator(".canvas-control-object[data-object-id^='svg-']")).toHaveCount(2);
  const currentSources = await page.locator(".canvas-control-object[data-object-id^='svg-']").evaluateAll((items) => items.map((item) => ({
    id: item.dataset.objectId,
    left: item.style.left,
    top: item.style.top,
    width: item.style.width,
    height: item.style.height,
    transform: item.style.transform,
    path: item.querySelector(".canvas-custom-vector path")?.getAttribute("d"),
    fill: item.querySelector(".canvas-custom-vector path")?.getAttribute("fill"),
    fillOpacity: item.querySelector(".canvas-custom-vector path")?.getAttribute("fill-opacity"),
    stroke: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke"),
    strokeOpacity: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke-opacity"),
    strokeWidth: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke-width"),
    strokeLinejoin: item.querySelector(".canvas-custom-vector path")?.getAttribute("stroke-linejoin"),
  })));
  expect(currentSources).toEqual(sourceSnapshot);
  const stackIds = await page.locator(".canvas-control-object").evaluateAll((items) => items.map((item) => item.dataset.objectId));
  const resultId = await result.getAttribute("data-object-id");
  expect(stackIds.indexOf(resultId)).toBeGreaterThan(Math.max(...sourceSnapshot.map((source) => stackIds.indexOf(source.id))));
  const resultPath = result.locator(".canvas-custom-vector path");
  await expect(resultPath).toHaveCount(1);
  await expect(resultPath).toHaveAttribute("fill-opacity", "0.25");
  await expect(resultPath).toHaveAttribute("stroke-opacity", "0.4");
  await expect(resultPath).toHaveAttribute("stroke-linejoin", "miter");
  await page.screenshot({ path: testInfo.outputPath(`phase5-intersect-${testInfo.project.name}.png`), fullPage: true });

  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(result).toHaveCount(0);
  await expect(page.locator(".canvas-control-object[data-object-id^='svg-']")).toHaveCount(2);
  await page.getByRole("button", { name: "Redo", exact: true }).first().click();
  await expect(result).toHaveCount(1);
  const beforeMove = await result.getAttribute("style");
  const box = await result.boundingBox();
  expect(box).not.toBeNull();
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (page.viewportSize().width <= 600) await page.touchscreen.tap(start.x, start.y);
  await expect(result).toHaveClass(/is-selected/);
  await dragPointer(page, start, { x: start.x + 32, y: start.y + 18 });
  await expect.poll(() => result.getAttribute("style")).not.toBe(beforeMove);
  await page.screenshot({ path: testInfo.outputPath(`phase5-intersect-moved-${testInfo.project.name}.png`), fullPage: true });
  expect(await page.locator(".canvas-control-object[data-object-id^='svg-']").evaluateAll((items) => items.map((item) => ({
    id: item.dataset.objectId,
    left: item.style.left,
    top: item.style.top,
    path: item.querySelector(".canvas-custom-vector path")?.getAttribute("d"),
  })))).toEqual(sourceSnapshot.map(({ id, left, top, path }) => ({ id, left, top, path })));
  if (testInfo.project.name === "desktop-edge") {
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    const projectPath = testInfo.outputPath("intersect-sources-and-result.qpm");
    await download.saveAs(projectPath);
    const saved = JSON.parse(await fs.readFile(projectPath, "utf8"));
    const savedObjects = saved.project.objects;
    expect(savedObjects.filter((object) => sourceSnapshot.some((source) => source.id === object.id))).toHaveLength(2);
    expect(savedObjects.find((object) => object.id === resultId)?.shape).toBe("custom");
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
    await expect(page.locator(".canvas-control-object[data-object-id^='svg-']")).toHaveCount(2);
    await expect(page.locator(".canvas-control-object[data-object-id^='boolean-']")).toHaveCount(1);
  }
});

test("Weld preserves the exposed circle curve in an editable vector result", async ({ page }, testInfo) => {
  await startEditor(page);
  await drawPrimitive(page, "Rectangle", { x: 0.3, y: 0.4 }, { x: 0.7, y: 0.68 });
  await drawPrimitive(page, "Ellipse", { x: 0.41, y: 0.27 }, { x: 0.59, y: 0.45 });
  const vector = await selectDrawnShapes(page);

  await vector.getByRole("button", { name: "Weld", exact: true }).click();
  const result = page.locator(".canvas-control-object[data-object-id^='boolean-']");
  await expect(result).toHaveCount(1);
  await expect(page.locator('.canvas-control-object[data-object-id^="shape-"]')).toHaveCount(0);
  const resultPath = result.locator(".canvas-custom-vector path");
  await expect(resultPath).toHaveCount(1);
  await expect.poll(() => resultPath.getAttribute("d")).toMatch(/ C /);
  await page.screenshot({ path: testInfo.outputPath(`phase5-weld-curve-${testInfo.project.name}.png`), fullPage: true });
});

test("Weld accepts imported SVG curves and keeps them as editable Bézier paths", async ({ page }) => {
  await startEditor(page);
  await importPath(page, "M50 0 A50 50 0 1 0 50 100 A50 50 0 1 0 50 0 Z", "#17352c");
  await importPath(page, "M50 0 L100 100 L0 100 Z", "#d5ad62");
  const { vector } = await selectImportedPaths(page);
  await vector.getByRole("button", { name: "Weld", exact: true }).click();
  const result = page.locator(".canvas-control-object[data-object-id^='boolean-']");
  await expect(result).toHaveCount(1);
  await expect(result.locator(".canvas-custom-vector path")).toHaveAttribute("d", / C /);
});

test("non-overlapping Intersect leaves both source shapes intact and creates no result", async ({ page }) => {
  await startEditor(page);
  await drawPrimitive(page, "Rectangle", { x: 0.12, y: 0.2 }, { x: 0.3, y: 0.38 });
  await drawPrimitive(page, "Ellipse", { x: 0.62, y: 0.6 }, { x: 0.8, y: 0.78 });
  const vector = await selectDrawnShapes(page);
  const shapes = page.locator('.canvas-control-object[data-object-id^="shape-"]');
  const original = await shapes.evaluateAll((items) => items.map((item) => ({
    id: item.dataset.objectId,
    style: item.getAttribute("style"),
    path: item.querySelector("path")?.getAttribute("d"),
    shape: item.querySelector("rect,ellipse")?.outerHTML,
  })));
  await vector.getByRole("button", { name: "Intersect", exact: true }).click();
  await expect(shapes).toHaveCount(2);
  await expect(page.locator(".canvas-control-object[data-object-id^='boolean-']")).toHaveCount(0);
  expect(await shapes.evaluateAll((items) => items.map((item) => ({
    id: item.dataset.objectId,
    style: item.getAttribute("style"),
    path: item.querySelector("path")?.getAttribute("d"),
    shape: item.querySelector("rect,ellipse")?.outerHTML,
  })))).toEqual(original);
});

test("Trim keeps every selected cutter when Keep cutter is enabled", async ({ page }) => {
  await startEditor(page);
  await importPath(page, "M10 10 L90 10 L90 90 L10 90 Z", "#17352c");
  await importPath(page, "M20 20 L50 20 L35 50 Z", "#d5ad62");
  await importPath(page, "M55 50 L85 50 L70 80 Z", "#8d6a32");
  const { ids, vector } = await selectImportedPaths(page);
  await page.getByRole("checkbox", { name: "Keep cutter after Trim" }).check();
  await vector.getByRole("button", { name: "Trim", exact: true }).click();

  const remainingIds = await page.locator(".canvas-control-object").evaluateAll((items) => items.map((item) => item.getAttribute("data-object-id")));
  expect(remainingIds).toHaveLength(3);
  expect(remainingIds).not.toContain(ids[0]);
  expect(remainingIds).toContain(ids[1]);
  expect(remainingIds).toContain(ids[2]);
  expect(remainingIds.filter((id) => id.startsWith("boolean-"))).toHaveLength(1);
});
