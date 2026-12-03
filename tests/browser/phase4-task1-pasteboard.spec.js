import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function activateRectangleTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-vector");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Rectangle", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Rectangle tool" }).click();
  }
}

async function activateSelectionTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-vector");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Select", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  }
}

async function drawOnPasteboard(page) {
  await activateRectangleTool(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const leftMargin = pageBox.x - wrapBox.x;
  expect(leftMargin).toBeGreaterThan(12);
  const usableLeftMargin = Math.max(0, leftMargin - 22);
  const start = { x: pageBox.x - Math.min(20, usableLeftMargin * 0.65), y: pageBox.y + pageBox.height * 0.5 };
  expect(start.x).toBeGreaterThan(wrapBox.x + 22);
  const end = { x: pageBox.x - 3, y: start.y + 16 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();

  const object = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(object).toBeVisible();
  await expect(object.locator(".resize-handle")).toHaveCount(8);
  await expect.poll(() => object.evaluate((element) => Number.parseFloat(element.style.left))).toBeLessThan(0);
  return { object, pageBox };
}

test("desktop and mobile expose a centered page on an editable pasteboard", async ({ page }) => {
  await openEditor(page);
  const wrap = page.locator(".canvas-wrap");
  const plane = page.locator(".workspace-plane");
  const pageSurface = page.locator(".poster-canvas");
  await expect(plane).toHaveAttribute("data-workspace-extent", "5");
  await expect(plane).toHaveAttribute("aria-label", "Pasteboard workspace");
  await expect.poll(() => wrap.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(255, 255, 255)");

  const wrapBox = await wrap.boundingBox();
  const pageBox = await pageSurface.boundingBox();
  const rulerBox = await page.locator(".workspace-ruler-layout").boundingBox();
  expect(pageBox.x).toBeGreaterThan(wrapBox.x);
  expect(pageBox.y).toBeGreaterThan(wrapBox.y);
  expect(pageBox.x + pageBox.width).toBeLessThan(wrapBox.x + wrapBox.width);
  expect(pageBox.y + pageBox.height).toBeLessThan(wrapBox.y + wrapBox.height);
  expect(Math.abs(pageBox.width / pageBox.height - 794 / 1123)).toBeLessThan(0.01);
  expect(Math.abs(rulerBox.x - wrapBox.x)).toBeLessThan(1);
  expect(Math.abs(rulerBox.y - wrapBox.y)).toBeLessThan(1);

  const { object } = await drawOnPasteboard(page);
  const beforeResize = await object.evaluate((element) => Number.parseFloat(element.style.width));
  const handle = await object.locator(".resize-handle--bottom-right .resize-handle-visual").boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 12, handle.y + handle.height / 2 + 12);
  await page.mouse.up();
  await expect.poll(() => object.evaluate((element) => Number.parseFloat(element.style.width))).toBeGreaterThan(beforeResize);

  await activateSelectionTool(page);
  const objectBox = await object.boundingBox();
  await page.mouse.move(objectBox.x + objectBox.width / 2, objectBox.y + objectBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(objectBox.x + objectBox.width / 2 + pageBox.width * 0.18, objectBox.y + objectBox.height / 2);
  await page.mouse.up();
  await expect.poll(() => object.evaluate((element) => Number.parseFloat(element.style.left))).toBeGreaterThan(0);
});

test("desktop Pan tool moves the page through the pasteboard and wheel zoom remains available", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop Pan tool drag workflow.");
  await openEditor(page);
  const wrap = page.locator(".canvas-wrap");
  const pageSurface = page.locator(".poster-canvas");
  const wrapBox = await wrap.boundingBox();
  const before = await pageSurface.boundingBox();
  const start = { x: before.x + before.width + 12, y: before.y + before.height / 2 };
  expect(start.x).toBeLessThan(wrapBox.x + wrapBox.width - 6);

  await page.getByRole("button", { name: "Pan tool" }).click();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 56, start.y + 24);
  await page.mouse.up();
  const afterPan = await pageSurface.boundingBox();
  expect(afterPan.x).toBeLessThan(before.x - 40);
  expect(afterPan.y).toBeGreaterThan(before.y + 10);

  const zoomBefore = Number((await page.locator(".zoom-readout").textContent()).replace("%", ""));
  await page.mouse.move(start.x - 56, start.y + 24);
  await page.mouse.wheel(0, -120);
  await expect.poll(async () => Number((await page.locator(".zoom-readout").textContent()).replace("%", ""))).toBeGreaterThan(zoomBefore);
});

test("off-page text remains editable and exports remain clipped to the page", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Page-only export pixel check runs on desktop Edge.");
  await openEditor(page);
  await drawOnPasteboard(page);

  const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await page.getByLabel("Selected object color").fill("#ff00ff");
  await page.getByLabel("Selected object X position").fill("130");
  await page.getByLabel("Selected object X position").blur();
  await expect.poll(() => shape.evaluate((element) => Number.parseFloat(element.style.left))).toBe(130);

  const addMenu = page.locator("#editor-menu-add");
  if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
  await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
  await page.getByLabel("Selected object X position").fill("-18");
  const textSection = page.locator(".properties-panel details.text-section").filter({
    has: page.locator("summary").filter({ hasText: /^Text$/ }),
  });
  if (!(await textSection.evaluate((element) => element.open))) await textSection.locator("summary").click();
  const editor = page.locator("#poster-text");
  await editor.fill("خوبصورت اردو خطاطی");
  const fontSection = page.locator(".properties-panel details.text-section").filter({
    has: page.locator("summary").filter({ hasText: /^Font$/ }),
  });
  if (!(await fontSection.evaluate((element) => element.open))) await fontSection.locator("summary").click();
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  const textObject = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  await expect(textObject).toBeVisible();
  await expect(textObject.locator(".canvas-text-fill")).toHaveText("خوبصورت اردو خطاطی");
  await expect.poll(() => textObject.locator(".canvas-text-fill").evaluate((element) => getComputedStyle(element).direction)).toBe("rtl");
  await expect.poll(() => textObject.evaluate((element) => Number.parseFloat(element.style.left))).toBeLessThan(0);

  await page.locator('.editor-command-bar button[title="Export poster"]').click();
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download PNG", exact: true }).click();
  const download = await downloadPromise;
  const outputPath = testInfo.outputPath("pasteboard-page-export.png");
  await download.saveAs(outputPath);
  const bytes = await fs.readFile(outputPath);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const hasMagenta = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] > 245 && pixels[index + 1] < 8 && pixels[index + 2] > 245 && pixels[index + 3] > 245) return true;
    }
    return false;
  }, bytes.toString("base64"));
  expect(hasMagenta).toBe(false);
});
