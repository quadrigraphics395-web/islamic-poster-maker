import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import zlib from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function solidPng(size = 16) {
  const raw = Buffer.alloc(size * (1 + size * 3));
  for (let y = 0; y < size; y += 1) {
    const offset = y * (1 + size * 3);
    raw[offset] = 0;
    for (let x = 0; x < size; x += 1) {
      const p = offset + 1 + x * 3;
      raw[p] = 255;
      raw[p + 1] = 0;
      raw[p + 2] = 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const redFile = { name: "red.png", mimeType: "image/png", buffer: solidPng() };

async function openEditor(page, errors) {
  if (errors) page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  await page.evaluate(() => {
    Element.prototype.setPointerCapture = function () { /* no-op for synthetic events */ };
  });
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const bounds = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.3, bounds.y + bounds.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.6);
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  return bounds;
}

async function insertRedImage(page) {
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(redFile);
  const image = page.locator('.canvas-art-object[data-object-id^="image-"]');
  await expect(image).toBeVisible();
  await expect.poll(() => image.locator("img").first().evaluate((img) => img.naturalWidth)).toBe(16);
  return image;
}

async function canvasPoint(page, xFraction, yFraction) {
  const bounds = await page.locator(".poster-canvas").boundingBox();
  return { x: bounds.x + bounds.width * xFraction, y: bounds.y + bounds.height * yFraction, bounds };
}

async function placePowerClip(page) {
  const imageControl = page.locator('.canvas-control-object[data-object-id^="image-"]').first();
  await imageControl.click({ button: "right" });
  const menu = page.locator(".object-context-menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: "PowerClip Inside" }).click();
  await expect(page.locator(".guideline-placement-status")).toContainText("click a vector shape");
  const point = await canvasPoint(page, 0.45, 0.33);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator(".canvas-powerclip-overlay")).toBeVisible();
}

async function saveQpm(page, filePath) {
  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  await download.saveAs(filePath);
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

function collectProjectObjects(list, out = []) {
  for (const object of list ?? []) {
    out.push(object);
    if (object.type === "group") collectProjectObjects(object.children, out);
  }
  return out;
}

function expectPowerClipIntegrity(objects) {
  const ids = new Set();
  for (const object of objects) {
    expect(ids.has(object.id)).toBe(false);
    ids.add(object.id);
  }
  const byId = new Map(objects.map((object) => [object.id, object]));
  for (const object of objects) {
    if (object.powerClipImageId) {
      const content = byId.get(object.powerClipImageId);
      expect(content, `content ${object.powerClipImageId} must exist`).toBeTruthy();
      expect(content.powerClipContainerId).toBe(object.id);
    }
    if (object.powerClipContainerId) {
      const container = byId.get(object.powerClipContainerId);
      expect(container, `container ${object.powerClipContainerId} must exist`).toBeTruthy();
      expect(container.powerClipImageId).toBe(object.id);
    }
  }
}

async function sampleExport(page, bytes, mime) {
  return page.evaluate(async ([base64, type]) => {
    const img = new Image();
    img.src = `data:${type};base64,${base64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const sample = (fx, fy) => Array.from(ctx.getImageData(Math.floor(canvas.width * fx), Math.floor(canvas.height * fy), 1, 1).data);
    return { inside: sample(0.5, 0.5), overflow: sample(0.64, 0.58) };
  }, [bytes.toString("base64"), mime]);
}

const isRed = ([r, g]) => r > 150 && g < 110;
const isForegroundStroke = ([r, g, b]) => r < 160 && g < 150 && b < 145;

async function sampleCanvasFractions(page, fractions, { hideControls = false } = {}) {
  const interactionLayer = page.locator(".canvas-interaction-layer");
  const originalVisibility = hideControls ? await interactionLayer.evaluate((element) => element.style.visibility) : null;
  if (hideControls) await interactionLayer.evaluate((element) => { element.style.visibility = "hidden"; });
  try {
    const shot = await page.locator(".poster-canvas").screenshot();
    return await page.evaluate(async ([base64, pts]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return pts.map(([fx, fy]) => Array.from(ctx.getImageData(
        Math.min(canvas.width - 1, Math.max(0, Math.floor(canvas.width * fx))),
        Math.min(canvas.height - 1, Math.max(0, Math.floor(canvas.height * fy))), 1, 1,
      ).data));
    }, [shot.toString("base64"), fractions]);
  } finally {
    if (hideControls) await interactionLayer.evaluate((element, visibility) => { element.style.visibility = visibility; }, originalVisibility);
  }
}

async function containerFractions(page, localPoints) {
  const canvasBox = await page.locator(".poster-canvas").boundingBox();
  const shapeBox = await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().boundingBox();
  return localPoints.map(([lx, ly]) => [
    (shapeBox.x + shapeBox.width * lx / 100 - canvasBox.x) / canvasBox.width,
    (shapeBox.y + shapeBox.height * ly / 100 - canvasBox.y) / canvasBox.height,
  ]);
}

test.describe("PowerClip", () => {
  test("places, follows container moves, edits, and removes a clipped image", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(90000);
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);

    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0);
    await expect(page.locator(".canvas-powerclip-overlay clipPath")).toHaveCount(1);
    await expect(page.locator(".guideline-placement-status")).toContainText("Editing PowerClip contents");

    const [editOutline] = await sampleCanvasFractions(page, await containerFractions(page, [[1, 50]]), { hideControls: true });
    expect(isForegroundStroke(editOutline)).toBe(true);

    const outlineStyle = await page.locator(".canvas-control-object.is-selected").first().evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outlineStyle).toBe("none");

    await page.keyboard.press("Escape");
    await expect(page.locator(".guideline-placement-status")).toHaveCount(0);

    const matrixBefore = await page.locator(".canvas-powerclip-overlay g[transform]").getAttribute("transform");
    const shapeBoxBefore = await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().boundingBox();
    expect(shapeBoxBefore).toBeTruthy();
    const start = await canvasPoint(page, 0.36, 0.385);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y + 30, { steps: 8 });
    await page.mouse.up();
    const shapeBoxAfter = await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().boundingBox();
    expect(Math.abs(shapeBoxAfter.x - shapeBoxBefore.x)).toBeGreaterThan(20);
    const matrixAfter = await page.locator(".canvas-powerclip-overlay g[transform]").getAttribute("transform");
    const parseMatrix = (value) => value.match(/-?[\d.]+(?:e[+-]?\d+)?/gi).map(Number);
    const beforeNums = parseMatrix(matrixBefore);
    const afterNums = parseMatrix(matrixAfter);
    expect(afterNums).toHaveLength(beforeNums.length);
    afterNums.forEach((num, index) => expect(Math.abs(num - beforeNums[index])).toBeLessThan(0.01));

    const editPoint = await canvasPoint(page, 0.48, 0.42);
    await page.mouse.dblclick(editPoint.x, editPoint.y);
    await expect(page.locator(".guideline-placement-status")).toContainText("Editing PowerClip contents");
    await expect(page.locator(".canvas-powerclip-overlay g[clip-path]")).toHaveCount(0);
    await page.keyboard.press("Escape");

    const containerControl = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
    const box = await containerControl.boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.08, { button: "right" });
    const menu = page.locator(".object-context-menu");
    await expect(menu).toBeVisible();
    await menu.getByRole("menuitem", { name: "Remove PowerClip" }).click();
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("blocks placing a second image into an occupied container", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    await insertRedImage(page);
    const images = page.locator('.canvas-control-object[data-object-id^="image-"]');
    await images.last().click({ button: "right" });
    const menu = page.locator(".object-context-menu");
    await menu.getByRole("menuitem", { name: "PowerClip Inside" }).click();
    const point = await canvasPoint(page, 0.45, 0.33);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator(".project-file-message")).toContainText("already has PowerClip contents");
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("exports the clipped image inside the container only", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    await page.locator('.editor-command-bar button[title="Export poster"]').click();
    const dialog = page.getByRole("dialog", { name: "Export poster" });
    await expect(dialog).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download PNG", exact: true }).click();
    const download = await downloadPromise;
    const outputPath = testInfo.outputPath("powerclip-export.png");
    await download.saveAs(outputPath);
    const bytes = await fs.readFile(outputPath);
    expect(bytes.length).toBeGreaterThan(500);

    const samples = await page.evaluate(async (base64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const sample = (fx, fy) => Array.from(ctx.getImageData(Math.floor(canvas.width * fx), Math.floor(canvas.height * fy), 1, 1).data);
      return { inside: sample(0.5, 0.5), overflow: sample(0.64, 0.58) };
    }, bytes.toString("base64"));
    expect(samples.inside[0]).toBeGreaterThan(180);
    expect(samples.inside[1]).toBeLessThan(90);
    expect(samples.overflow[0] > 180 && samples.overflow[1] < 90).toBe(false);
    expect(errors).toEqual([]);
  });

  test("Ctrl+Alt+P enters placement for a selected unclipped image", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await page.keyboard.press("Control+Alt+p");
    await expect(page.locator(".guideline-placement-status")).toContainText("click a vector shape");
    await page.keyboard.press("Escape");
    await expect(page.locator(".guideline-placement-status")).toHaveCount(0);
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("undo/redo and QPM round-trip preserve PowerClip pairing", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    page.on("dialog", (dialog) => dialog.accept());
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(1);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(page.locator(".canvas-powerclip-overlay")).toBeVisible();

    const savedPath = testInfo.outputPath("powerclip-roundtrip.qpm");
    const wrapper = await saveQpm(page, savedPath);
    expect(wrapper.format).toBe("qadri-poster-maker-project");
    const objects = collectProjectObjects(wrapper.project.objects);
    expectPowerClipIntegrity(objects);
    const container = objects.find((object) => object.powerClipImageId);
    const image = objects.find((object) => object.powerClipContainerId);
    expect(container).toBeTruthy();
    expect(image?.powerClipContainerId).toBe(container.id);

    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(savedPath);
    await expect(page.locator(".canvas-powerclip-overlay")).toBeVisible();
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("deleting the container leaves the image unclipped with no dangling reference", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    const point = await canvasPoint(page, 0.36, 0.385);
    await page.mouse.click(point.x, point.y);
    await page.keyboard.press("Delete");
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(1);

    const wrapper = await saveQpm(page, testInfo.outputPath("powerclip-delete-container.qpm"));
    const objects = collectProjectObjects(wrapper.project.objects);
    expectPowerClipIntegrity(objects);
    expect(objects.find((object) => object.type === "image")?.powerClipContainerId).toBeFalsy();
    expect(errors).toEqual([]);
  });

  test("deleting the clipped image clears the container reference", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    const editPoint = await canvasPoint(page, 0.36, 0.385);
    await page.mouse.dblclick(editPoint.x, editPoint.y);
    await expect(page.locator(".guideline-placement-status")).toContainText("Editing PowerClip contents");
    const imageBox = await page.locator('.canvas-control-object[data-object-id^="image-"]').first().boundingBox();
    await page.mouse.click(imageBox.x + imageBox.width / 2, imageBox.y + imageBox.height / 2);
    await page.keyboard.press("Delete");
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="shape-"]')).toHaveCount(1);

    const wrapper = await saveQpm(page, testInfo.outputPath("powerclip-delete-image.qpm"));
    const objects = collectProjectObjects(wrapper.project.objects);
    expectPowerClipIntegrity(objects);
    expect(objects.find((object) => object.type === "shape")?.powerClipImageId).toBeFalsy();
    expect(errors).toEqual([]);
  });

  test("copy/paste of the pair remaps IDs and duplicating the container alone stays unclipped", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");
    const pasteEditPoint = await canvasPoint(page, 0.36, 0.385);
    await page.mouse.dblclick(pasteEditPoint.x, pasteEditPoint.y);
    await expect(page.locator(".guideline-placement-status")).toContainText("Editing PowerClip contents");

    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(2);

    const wrapper = await saveQpm(page, testInfo.outputPath("powerclip-paste.qpm"));
    const objects = collectProjectObjects(wrapper.project.objects);
    expectPowerClipIntegrity(objects);
    expect(objects.filter((object) => object.powerClipContainerId)).toHaveLength(2);
    expect(objects.filter((object) => object.powerClipImageId)).toHaveLength(2);

    const point = await canvasPoint(page, 0.36, 0.385);
    await page.mouse.click(point.x, point.y);
    const editMenu = page.locator("#editor-menu-edit");
    if (!(await editMenu.evaluate((element) => element.open))) await editMenu.locator("summary").click();
    await editMenu.getByRole("button", { name: "Duplicate Selected", exact: true }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="shape-"], .canvas-art-object[data-object-id^="paste-"], .canvas-art-object[data-object-id^="copy-"]')).toHaveCount(3);
    await expect(page.locator(".canvas-powerclip-overlay")).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test("JPG export preserves clipping and PDF wraps the same clipped raster", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    await page.locator('.editor-command-bar button[title="Export poster"]').click();
    const dialog = page.getByRole("dialog", { name: "Export poster" });
    await expect(dialog).toBeVisible();
    const formatGroup = dialog.getByRole("group", { name: "Export format" });

    await formatGroup.getByRole("button", { name: "JPG", exact: true }).click();
    const jpgPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download JPG", exact: true }).click();
    const jpgDownload = await jpgPromise;
    expect(jpgDownload.suggestedFilename()).toMatch(/\.jpe?g$/i);
    const jpgPath = testInfo.outputPath("powerclip-export.jpg");
    await jpgDownload.saveAs(jpgPath);
    const jpgBytes = await fs.readFile(jpgPath);
    expect(jpgBytes.length).toBeGreaterThan(500);
    expect(jpgBytes[0]).toBe(0xff);
    expect(jpgBytes[1]).toBe(0xd8);
    const jpgSamples = await sampleExport(page, jpgBytes, "image/jpeg");
    expect(isRed(jpgSamples.inside)).toBe(true);
    expect(isRed(jpgSamples.overflow)).toBe(false);

    await formatGroup.getByRole("button", { name: "PDF", exact: true }).click();
    const pdfPromise = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download PDF", exact: true }).click();
    const pdfDownload = await pdfPromise;
    expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/i);
    const pdfPath = testInfo.outputPath("powerclip-export.pdf");
    await pdfDownload.saveAs(pdfPath);
    const pdfBytes = await fs.readFile(pdfPath);
    expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(10000);
    expect(errors).toEqual([]);
  });

  async function drawShapeTool(page, toolName) {
    await page.getByRole("button", { name: toolName }).click();
    const bounds = await page.locator(".poster-canvas").boundingBox();
    await page.mouse.move(bounds.x + bounds.width * 0.3, bounds.y + bounds.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.6);
    await page.mouse.up();
    await page.getByRole("button", { name: "Pick / Selection tool" }).click();
    return bounds;
  }

  async function expectImageCenteredOnContainer(page) {
    const shapeBox = await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().boundingBox();
    const imageBox = await page.locator('.canvas-control-object[data-object-id^="image-"]').first().boundingBox();
    expect(Math.abs((imageBox.x + imageBox.width / 2) - (shapeBox.x + shapeBox.width / 2))).toBeLessThan(2.5);
    expect(Math.abs((imageBox.y + imageBox.height / 2) - (shapeBox.y + shapeBox.height / 2))).toBeLessThan(2.5);
    return { shapeBox, imageBox };
  }

  test("placement centers the image on the container without resizing it", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    const before = await page.locator('.canvas-control-object[data-object-id^="image-"]').first().boundingBox();
    await placePowerClip(page);
    const { imageBox } = await expectImageCenteredOnContainer(page);
    expect(Math.abs(imageBox.width - before.width)).toBeLessThan(2.5);
    expect(Math.abs(imageBox.height - before.height)).toBeLessThan(2.5);
    expect(Math.abs(imageBox.width / imageBox.height - before.width / before.height)).toBeLessThan(0.02);
    expect(errors).toEqual([]);
  });

  test("placement centers the image inside ellipse and polygon containers", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawShapeTool(page, "Ellipse tool");
    await expect(page.locator('.canvas-art-object[data-object-id^="shape-"]')).toBeVisible();
    await insertRedImage(page);
    await placePowerClip(page);
    await expectImageCenteredOnContainer(page);
    expect(errors).toEqual([]);

    await page.goto("/");
    await expect(page.locator(".poster-canvas")).toBeVisible();
    const setup = page.getByRole("dialog", { name: "Page Setup" });
    if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
    await drawShapeTool(page, "Polygon tool");
    await insertRedImage(page);
    await placePowerClip(page);
    await expectImageCenteredOnContainer(page);
    expect(errors).toEqual([]);
  });

  test("placement centers the image on a rotated container", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    const rotationInput = page.getByRole("spinbutton", { name: "Selected object rotation" });
    await rotationInput.fill("30");
    await page.keyboard.press("Tab");
    await insertRedImage(page);
    await placePowerClip(page);
    await expectImageCenteredOnContainer(page);
    expect(errors).toEqual([]);
  });

  test("clipped image is locked outside edit mode and selectable inside it", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(90000);
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");

    const shapeControl = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
    const imageControl = page.locator('.canvas-control-object[data-object-id^="image-"]');
    await expect(imageControl).toHaveCount(0);
    await expect(shapeControl).toHaveClass(/is-selected/);

    const containerBefore = await shapeControl.boundingBox();
    const matrixBefore = await page.locator(".canvas-powerclip-overlay g[transform]").getAttribute("transform");
    const point = await canvasPoint(page, 0.36, 0.385);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 40, point.y + 30, { steps: 8 });
    await page.mouse.up();
    const containerAfter = await shapeControl.boundingBox();
    expect(Math.abs(containerAfter.x - containerBefore.x)).toBeGreaterThan(20);
    const matrixAfterDrag = await page.locator(".canvas-powerclip-overlay g[transform]").getAttribute("transform");
    const parseMatrix = (value) => value.match(/-?[\d.]+(?:e[+-]?\d+)?/gi).map(Number);
    parseMatrix(matrixAfterDrag).forEach((num, index) => expect(Math.abs(num - parseMatrix(matrixBefore)[index])).toBeLessThan(0.5));
    await expect(imageControl).toHaveCount(0);

    await page.keyboard.press("Control+a");
    await expect(imageControl).toHaveCount(0);
    await expect(shapeControl).toHaveClass(/is-selected/);

    const containerBox = await shapeControl.boundingBox();
    await page.mouse.dblclick(containerBox.x + containerBox.width * 0.25, containerBox.y + containerBox.height * 0.18);
    await expect(page.locator(".guideline-placement-status")).toContainText("Editing PowerClip contents");
    await expect(imageControl).toHaveCount(1);

    const imageBoxBefore = await imageControl.first().boundingBox();
    await page.mouse.move(imageBoxBefore.x + imageBoxBefore.width * 0.35, imageBoxBefore.y + imageBoxBefore.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(imageBoxBefore.x + imageBoxBefore.width * 0.35 + 25, imageBoxBefore.y + imageBoxBefore.height * 0.35 + 18, { steps: 6 });
    await page.mouse.up();
    const imageBoxAfter = await imageControl.first().boundingBox();
    expect(Math.abs(imageBoxAfter.x - imageBoxBefore.x)).toBeGreaterThan(10);
    const matrixAfterEditDrag = await page.locator(".canvas-powerclip-overlay g[transform]").getAttribute("transform");
    expect(Math.abs(parseMatrix(matrixAfterEditDrag)[5] - parseMatrix(matrixAfterDrag)[5])).toBeGreaterThan(1);

    await page.keyboard.press("Escape");
    await expect(imageControl).toHaveCount(0);
    await expect(shapeControl).toHaveClass(/is-selected/);

    await insertRedImage(page);
    const standalone = page.locator('.canvas-control-object[data-object-id^="image-"]');
    await expect(standalone).toHaveCount(1);
    await standalone.first().click();
    await expect(standalone.first()).toHaveClass(/is-selected/);
    expect(errors).toEqual([]);
  });

  test("ellipse PowerClip stays visible in normal mode with elliptical clipping and survives QPM", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(90000);
    const errors = [];
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await drawShapeTool(page, "Ellipse tool");
    await insertRedImage(page);
    await placePowerClip(page);
    await page.waitForTimeout(300);
    const [editCenter] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50]]));
    expect(isRed(editCenter)).toBe(true);

    await page.keyboard.press("Escape");
    await expect(page.locator('.canvas-control-object[data-object-id^="image-"]')).toHaveCount(0);
    await page.waitForTimeout(300);
    const [center, cornerOutside] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50], [8, 10]]));
    expect(isRed(center)).toBe(true);
    expect(isRed(cornerOutside)).toBe(false);
    const [ellipseOutline, ellipseInterior] = await sampleCanvasFractions(page, await containerFractions(page, [[1, 50], [7, 50]]), { hideControls: true });
    expect(isForegroundStroke(ellipseOutline), `ellipse perimeter pixel: ${ellipseOutline.join(",")}`).toBe(true);
    expect(isRed(ellipseInterior)).toBe(true);

    const savedPath = testInfo.outputPath("powerclip-ellipse.qpm");
    const wrapper = await saveQpm(page, savedPath);
    const objects = collectProjectObjects(wrapper.project.objects);
    expectPowerClipIntegrity(objects);
    expect(objects.find((object) => object.type === "shape")?.shape).toBe("ellipse");
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(savedPath);
    await expect(page.locator(".canvas-powerclip-overlay")).toBeVisible();
    await page.waitForTimeout(300);
    const [reopenedCenter] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50]]));
    expect(isRed(reopenedCenter)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("polygon PowerClip stays visible in normal mode with polygon clipping and survives QPM", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(90000);
    const errors = [];
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await drawShapeTool(page, "Polygon tool");
    await insertRedImage(page);
    await placePowerClip(page);
    await page.waitForTimeout(300);
    const [editCenter] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50]]));
    expect(isRed(editCenter)).toBe(true);

    await page.keyboard.press("Escape");
    await expect(page.locator('.canvas-control-object[data-object-id^="image-"]')).toHaveCount(0);
    await page.waitForTimeout(300);
    const [center, edgeOutside] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50], [80, 14]]));
    expect(isRed(center)).toBe(true);
    expect(isRed(edgeOutside)).toBe(false);
    const polygonMidpoint = await page.locator(".canvas-powerclip-overlay clipPath polygon").evaluate((polygon) => {
      const points = polygon.points;
      const first = points.getItem(0);
      const second = points.getItem(1);
      return [(first.x + second.x) / 2, (first.y + second.y) / 2];
    });
    const [polygonOutline] = await sampleCanvasFractions(page, await containerFractions(page, [polygonMidpoint]), { hideControls: true });
    expect(isForegroundStroke(polygonOutline)).toBe(true);

    const savedPath = testInfo.outputPath("powerclip-polygon.qpm");
    const wrapper = await saveQpm(page, savedPath);
    const objects = collectProjectObjects(wrapper.project.objects);
    expectPowerClipIntegrity(objects);
    expect(objects.find((object) => object.type === "shape")?.shape).toBe("polygon");
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(savedPath);
    await expect(page.locator(".canvas-powerclip-overlay")).toBeVisible();
    await page.waitForTimeout(300);
    const [reopenedCenter] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50]]));
    expect(isRed(reopenedCenter)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("rectangle PowerClip stays visible in normal mode (regression)", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await drawRectangle(page);
    await insertRedImage(page);
    await placePowerClip(page);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const [center, overflowRight] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 50], [108, 50]]));
    expect(isRed(center)).toBe(true);
    expect(isRed(overflowRight)).toBe(false);
    const [rectangleOutline] = await sampleCanvasFractions(page, await containerFractions(page, [[50, 0.4]]), { hideControls: true });
    expect(isForegroundStroke(rectangleOutline), `rectangle perimeter pixel: ${rectangleOutline.join(",")}`).toBe(true);
    expect(errors).toEqual([]);
  });
});
