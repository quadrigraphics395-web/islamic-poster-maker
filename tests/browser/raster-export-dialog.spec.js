import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { instantiate as instantiateLcms } from "lcms-wasm";
import sharp from "sharp";

async function saveDownload(download, testInfo, fileName) {
  const evidenceDirectory = process.env.RASTER_EXPORT_EVIDENCE_DIR;
  if (evidenceDirectory) await fs.mkdir(evidenceDirectory, { recursive: true });
  const outputPath = evidenceDirectory ? path.join(evidenceDirectory, fileName) : testInfo.outputPath(fileName);
  await download.saveAs(outputPath);
  return outputPath;
}

function readJpegDimensions(bytes) {
  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
    }
    if (length < 2) break;
    offset += length + 2;
  }
  throw new Error("JPEG frame dimensions were not found.");
}

function readJpegComponents(bytes) {
  let offset = 2;
  while (offset + 10 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) return bytes[offset + 9];
    if (length < 2) break;
    offset += length + 2;
  }
  throw new Error("JPEG frame component count was not found.");
}

function readJpegIccProfile(bytes) {
  const segments = [];
  let expectedSegments = 0;
  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker === 0xe2 && bytes.toString("binary", offset + 4, offset + 16) === "ICC_PROFILE\0") {
      const sequence = bytes[offset + 16];
      expectedSegments = bytes[offset + 17];
      segments[sequence - 1] = bytes.subarray(offset + 18, offset + 2 + length);
    }
    if (length < 2) break;
    offset += length + 2;
  }
  if (!expectedSegments || segments.length !== expectedSegments || segments.some((segment) => !segment)) return null;
  return Buffer.concat(segments);
}

async function validateEmbeddedRgbProfile(bytes) {
  const profileBytes = readJpegIccProfile(bytes);
  expect(profileBytes).not.toBeNull();
  const lcms = await instantiateLcms();
  const profile = lcms.cmsOpenProfileFromMem(new Uint8Array(profileBytes), profileBytes.byteLength);
  expect(profile).toBeTruthy();
  try {
    expect(lcms.cmsGetColorSpaceASCII(profile)).toBe("RGB");
    expect(lcms.cmsGetProfileInfoASCII(profile, lcms.cmsInfoDescription, "en", "US")).toMatch(/sRGB/i);
  } finally {
    lcms.cmsCloseProfile(profile);
  }
}

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function openExport(page, format = "png") {
  const commandExport = page.locator('.editor-command-bar button[title="Export poster"]');
  if (await commandExport.isVisible()) await commandExport.click();
  else {
    const fileMenu = page.locator("#editor-menu-project");
    if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
    await fileMenu.getByRole("button", { name: format === "jpg" ? "Export JPG" : "Export PNG", exact: true }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  await expect(dialog).toBeVisible();
  if (format === "jpg") await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  return dialog;
}

async function addRasterSampleText(page) {
  const addMenu = page.locator("#editor-menu-add");
  if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
  await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
  const textTab = page.getByRole("tab", { name: "text" });
  if (await textTab.count() && await textTab.isVisible() && await textTab.getAttribute("aria-selected") !== "true") await textTab.click();
  const textSection = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Text$/ }) });
  if (!(await textSection.evaluate((element) => element.open))) await textSection.locator("summary").click();
  const textInput = page.locator("#poster-text");
  await expect(textInput).toBeVisible();
  const sample = "Raster · \u0627\u0631\u062f\u0648 Â· \u0645\u0631\u062d\u0628\u0627";
  await textInput.fill(sample);
  const fontSection = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Font$/ }) });
  if (!(await fontSection.evaluate((element) => element.open))) await fontSection.locator("summary").click();
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  await textInput.evaluate((element) => element.blur());
  await page.getByLabel("Selected text font size").fill("24");
  await page.getByLabel("Selected object X position").fill("4.14");
  await page.getByLabel("Selected object Y position").fill("5.85");
  await expect(page.locator(".canvas-art-object .canvas-text-fill").last()).toContainText(sample);
  await expect.poll(() => page.evaluate(() => document.fonts.check("28px 'Noto Nastaliq Urdu Variable'"))).toBeTruthy();
}

test("raster export dialog previews artwork, switches format controls, converts units, and validates limits", async ({ page }, testInfo) => {
  await openEditor(page);
  const dialog = await openExport(page);
  await expect(dialog.getByRole("img", { name: "Preview of the poster artwork to export" })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Preserve transparency" })).toBeVisible();
  const stage = dialog.locator(".export-preview-stage");
  const editorZoom = page.locator(".zoom-readout:visible, .command-zoom-value:visible").first();
  const editorZoomBefore = await editorZoom.textContent();
  const stageBounds = await stage.boundingBox();
  const pointer = { x: stageBounds.x + stageBounds.width * 0.2, y: stageBounds.y + stageBounds.height * 0.3 };
  const artworkPointAtPointer = async () => stage.evaluate((element, point) => {
    const rect = element.getBoundingClientRect();
    const zoom = Number(element.dataset.previewZoom) / 100;
    return {
      x: (point.x - rect.left - rect.width / 2 - Number(element.dataset.previewPanX)) / zoom,
      y: (point.y - rect.top - rect.height / 2 - Number(element.dataset.previewPanY)) / zoom,
    };
  }, pointer);
  const anchoredPointBefore = await artworkPointAtPointer();
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.wheel(0, -100);
  await expect(stage).toHaveAttribute("data-preview-zoom", "120");
  await expect(dialog.locator(".export-preview-tools span")).toContainText("120%");
  const anchoredPointAfter = await artworkPointAtPointer();
  expect(anchoredPointAfter.x).toBeCloseTo(anchoredPointBefore.x, 0);
  expect(anchoredPointAfter.y).toBeCloseTo(anchoredPointBefore.y, 0);
  expect(Math.abs(Number(await stage.getAttribute("data-preview-pan-x")))).toBeGreaterThan(1);
  await page.mouse.wheel(0, 100);
  await expect(stage).toHaveAttribute("data-preview-zoom", "100");
  await expect(dialog.locator(".export-preview-tools span")).toContainText("100%");
  await expect(editorZoom).toHaveText(editorZoomBefore);
  await dialog.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(stage).toHaveAttribute("data-preview-zoom", "120");
  await dialog.getByRole("button", { name: "Fit preview", exact: true }).click();
  await expect(stage).toHaveAttribute("data-preview-pan-x", "0");
  const dragStart = await stage.boundingBox();
  await page.mouse.move(dragStart.x + dragStart.width / 2, dragStart.y + dragStart.height / 2);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + dragStart.width / 2 + 24, dragStart.y + dragStart.height / 2 + 12);
  await page.mouse.up();
  expect(Number(await stage.getAttribute("data-preview-pan-x"))).toBeCloseTo(24, 0);
  await dialog.getByRole("button", { name: "Fit preview", exact: true }).click();

  const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
  await expect(dpiInput).toHaveValue("300");
  await expect(dialog.locator(".export-presets")).toHaveCount(0);
  await dpiInput.fill("200");
  await expect(dialog.locator(".export-preview-heading span")).toContainText("1654 × 2340 px");
  await dpiInput.fill("900");
  await expect(dpiInput).toHaveValue("900");
  const widthAt900 = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightAt900 = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  await expect(dialog.locator(".export-preview-heading span")).toContainText(`${Math.round(widthAt900 * 900)} × ${Math.round(heightAt900 * 900)} px`);
  await expect(dialog.locator(".export-validation")).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Export PNG", exact: true })).toBeEnabled();
  await dpiInput.fill("200");

  const exportButton = dialog.getByRole("button", { name: "Export PNG", exact: true });
  const exportButtonReceivesTap = await exportButton.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const topmost = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return button === topmost || button.contains(topmost);
  });
  expect(exportButtonReceivesTap).toBe(true);
  await stage.scrollIntoViewIfNeeded();
  const stageScrollContainer = dialog.locator(".export-settings-panel");
  const scrollBeforePreviewWheel = await stageScrollContainer.evaluate((element) => element.scrollTop);
  const zoomShotBounds = await stage.boundingBox();
  await page.mouse.move(zoomShotBounds.x + zoomShotBounds.width * 0.75, zoomShotBounds.y + zoomShotBounds.height * 0.7);
  await page.mouse.wheel(0, -100);
  await expect(stage).toHaveAttribute("data-preview-zoom", "120");
  await expect(dialog.locator(".export-preview-tools span")).toContainText("120%");
  await expect(stageScrollContainer).toHaveJSProperty("scrollTop", scrollBeforePreviewWheel);
  await page.screenshot({ path: testInfo.outputPath("raster-export-dialog.png"), fullPage: true });
  await dialog.getByRole("button", { name: "Fit preview", exact: true }).click();
  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  await expect(dialog.getByRole("slider", { name: "JPEG quality" })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Preserve transparency" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "PNG", exact: true }).click();

  const width = dialog.getByRole("textbox", { name: "Export width" });
  const height = dialog.getByRole("textbox", { name: "Export height" });
  const documentWidth = await width.inputValue();
  const documentHeight = await height.inputValue();
  await width.fill("10");
  const linkedHeight = String(Number((Number(documentHeight) * 10 / Number(documentWidth)).toFixed(4)));
  await expect(height).toHaveValue(linkedHeight);
  await dialog.getByRole("button", { name: "Unlock aspect ratio" }).click();
  await width.fill("11");
  await expect(height).toHaveValue(linkedHeight);
  await width.fill("10");
  await dialog.getByRole("button", { name: "Lock aspect ratio" }).click();
  await dialog.getByLabel("Dimension units").selectOption("cm");
  await expect(width).toHaveValue("25.4");
  await dialog.getByLabel("Dimension units").selectOption("in");
  await dialog.getByRole("spinbutton", { name: "Export scale percentage" }).fill("50");
  await expect(width).toHaveValue(String(Number((Number(documentWidth) / 2).toFixed(4))));
  await dialog.getByRole("button", { name: "Original size · 100%" }).click();
  await expect(width).toHaveValue(documentWidth);
  await width.fill("20");
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("600");
  await expect(dialog.getByRole("alert")).toContainText("200,000,000 pixel");
  await expect(dialog.getByRole("alert")).toContainText("32,768 px per-side");
  await expect(dialog.getByRole("alert")).toContainText("pixels exceeds the 200,000,000 pixel memory guard");
  await expect(dialog.getByRole("button", { name: "Export PNG", exact: true })).toBeDisabled();
  await width.fill(documentWidth);
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("300");
  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByLabel("CMYK output ICC profile")).toHaveValue(/.+/);
  await expect(dialog.getByLabel("CMYK output ICC profile").locator("option", { hasText: "built-in default" })).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Export JPG", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "PNG", exact: true }).click();
  await expect(dialog.getByLabel("JPEG color mode")).toHaveCount(0);
  await expect(dialog.locator(".export-setting-group").filter({ hasText: "standard sRGB" })).toBeVisible();
});

test("downloaded PNG and JPEG bytes contain real format, dimensions, alpha mode and requested DPI", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "File byte verification runs in desktop Edge only.");
  test.setTimeout(90_000);
  await openEditor(page);
  await addRasterSampleText(page);
  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  const ordinaryPngDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();
  const ordinaryPngDownload = await ordinaryPngDownloadPromise;
  const ordinaryPngPath = await saveDownload(ordinaryPngDownload, testInfo, "raster-export-png-300.png");
  const ordinaryPng = await fs.readFile(ordinaryPngPath);
  expect(ordinaryPng.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(ordinaryPng.readUInt32BE(16)).toBe(Math.round(widthIn * 300));
  expect(ordinaryPng.readUInt32BE(20)).toBe(Math.round(heightIn * 300));
  const ordinaryPhys = ordinaryPng.indexOf(Buffer.from("pHYs"));
  expect(ordinaryPhys).toBeGreaterThan(0);
  expect(ordinaryPng.readUInt32BE(ordinaryPhys + 4)).toBe(Math.round(300 / 0.0254));
  expect(ordinaryPng.includes(Buffer.from("iCCP"))).toBe(false);
  expect(ordinaryPng.includes(Buffer.from("sRGB"))).toBe(true);
  await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Downloaded PNG decoded with empty dimensions.");
  }, ordinaryPng.toString("base64"));

  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("200");
  const pngDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();
  const pngDownload = await pngDownloadPromise;
  const pngPath = await saveDownload(pngDownload, testInfo, "raster-export-png-200-transparent.png");
  const png = await fs.readFile(pngPath);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const pngWidth = png.readUInt32BE(16);
  const pngHeight = png.readUInt32BE(20);
  expect(pngWidth).toBe(Math.round(widthIn * 200));
  expect(pngHeight).toBe(Math.round(heightIn * 200));
  const phys = png.indexOf(Buffer.from("pHYs"));
  expect(phys).toBeGreaterThan(0);
  expect(png.readUInt32BE(phys + 4)).toBe(Math.round(200 / 0.0254));
  const cornerAlpha = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, 1, 1).data[3];
  }, png.toString("base64"));
  expect(cornerAlpha).toBe(0);
  const visibleArtworkPixels = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let visible = 0;
    for (let index = 3; index < pixels.length; index += 4) if (pixels[index] > 0) visible += 1;
    return visible;
  }, png.toString("base64"));
  expect(visibleArtworkPixels).toBeGreaterThan(500);

  await dialog.getByRole("checkbox", { name: "Preserve transparency" }).uncheck();
  await dialog.getByLabel("PNG matte color").fill("#ff0000");
  const opaquePngDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();
  const opaquePngDownload = await opaquePngDownloadPromise;
  const opaquePngPath = await saveDownload(opaquePngDownload, testInfo, "raster-export-png-200-matte.png");
  const opaquePng = await fs.readFile(opaquePngPath);
  const opaqueCornerAlpha = await page.evaluate(async (base64) => {
    const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  }, opaquePng.toString("base64"));
  expect(opaqueCornerAlpha[3]).toBe(255);
  expect(opaqueCornerAlpha[0]).toBeGreaterThan(245);
  expect(opaqueCornerAlpha[1]).toBeLessThan(10);
  expect(opaqueCornerAlpha[2]).toBeLessThan(10);
  await expect(dialog.getByRole("button", { name: "JPEG", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  await dialog.getByRole("slider", { name: "JPEG quality" }).fill("100");
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("300");
  const ordinaryJpgDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const ordinaryJpgDownload = await ordinaryJpgDownloadPromise;
  const ordinaryJpgPath = await saveDownload(ordinaryJpgDownload, testInfo, "raster-export-jpeg-300.jpg");
  const ordinaryJpg = await fs.readFile(ordinaryJpgPath);
  expect(ordinaryJpg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(readJpegComponents(ordinaryJpg)).toBe(3);
  const ordinaryJfif = ordinaryJpg.indexOf(Buffer.from("JFIF\0", "binary"));
  expect(ordinaryJfif).toBeGreaterThan(0);
  expect(ordinaryJpg.readUInt16BE(ordinaryJfif + 8)).toBe(300);
  expect(readJpegDimensions(ordinaryJpg)).toEqual({ width: Math.round(widthIn * 300), height: Math.round(heightIn * 300) });
  await validateEmbeddedRgbProfile(ordinaryJpg);
  await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${base64}`;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Downloaded JPEG decoded with empty dimensions.");
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixel = Array.from(context.getImageData(0, 0, 1, 1).data);
    if (pixel[0] < 180 || pixel[1] > 70 || pixel[2] > 70) throw new Error(`JPEG matte pixel is not red: ${pixel.join(",")}`);
  }, ordinaryJpg.toString("base64"));

  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("200");
  await dialog.getByRole("slider", { name: "JPEG quality" }).fill("100");
  const highQualityDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const highQualityDownload = await highQualityDownloadPromise;
  const highQualityPath = await saveDownload(highQualityDownload, testInfo, "raster-export-jpeg-200-quality-100.jpg");
  const highQualityJpg = await fs.readFile(highQualityPath);
  expect(readJpegComponents(highQualityJpg)).toBe(3);
  await validateEmbeddedRgbProfile(highQualityJpg);

  await expect(dialog.getByRole("button", { name: "JPEG", exact: true })).toBeEnabled();
  await dialog.getByRole("slider", { name: "JPEG quality" }).fill("60");
  const jpgDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const jpgDownload = await jpgDownloadPromise;
  const jpgPath = await saveDownload(jpgDownload, testInfo, "raster-export-jpeg-200-quality-60.jpg");
  const jpg = await fs.readFile(jpgPath);
  expect(jpg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(readJpegComponents(jpg)).toBe(3);
  const jfif = jpg.indexOf(Buffer.from("JFIF\0", "binary"));
  expect(jfif).toBeGreaterThan(0);
  expect(jpg[jfif + 7]).toBe(1);
  expect(jpg.readUInt16BE(jfif + 8)).toBe(200);
  expect(jpg.length).toBeGreaterThan(100);
  expect(readJpegDimensions(jpg)).toEqual({ width: pngWidth, height: pngHeight });
  expect(highQualityJpg.length).toBeGreaterThan(jpg.length);
  await validateEmbeddedRgbProfile(jpg);
  await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${base64}`;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Downloaded JPEG decoded with empty dimensions.");
  }, jpg.toString("base64"));
});

test("A3 at 300 DPI downloads full-size PNG and JPEG with requested DPI metadata", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Large file byte verification runs in desktop Edge only.");
  test.setTimeout(120_000);
  await openEditor(page);
  await addRasterSampleText(page);
  const dialog = await openExport(page, "png");
  await dialog.getByLabel("Dimension units").selectOption("mm");
  await dialog.getByRole("button", { name: "Unlock aspect ratio" }).click();
  await dialog.getByRole("textbox", { name: "Export width" }).fill("297");
  await dialog.getByRole("textbox", { name: "Export height" }).fill("420");
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("300");
  const expected = { width: Math.round(297 / 25.4 * 300), height: Math.round(420 / 25.4 * 300) };

  const pngDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();
  const pngDownload = await pngDownloadPromise;
  const pngPath = await saveDownload(pngDownload, testInfo, "raster-export-a3-300.png");
  const png = await fs.readFile(pngPath);
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual(expected);
  const phys = png.indexOf(Buffer.from("pHYs"));
  expect(phys).toBeGreaterThan(0);
  expect(png.readUInt32BE(phys + 4)).toBe(Math.round(300 / 0.0254));
  expect(await sharp(png).metadata()).toMatchObject({ format: "png", width: expected.width, height: expected.height });

  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  const jpgDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const jpgDownload = await jpgDownloadPromise;
  const jpgPath = await saveDownload(jpgDownload, testInfo, "raster-export-a3-300.jpg");
  const jpg = await fs.readFile(jpgPath);
  expect(jpg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(readJpegComponents(jpg)).toBe(3);
  expect(readJpegDimensions(jpg)).toEqual(expected);
  const jfif = jpg.indexOf(Buffer.from("JFIF\0", "binary"));
  expect(jfif).toBeGreaterThan(0);
  expect(jpg.readUInt16BE(jfif + 8)).toBe(300);
  expect(await sharp(jpg).metadata()).toMatchObject({ format: "jpeg", width: expected.width, height: expected.height });
});
test("downloaded CMYK JPEG is four-channel, LittleCMS-managed and embeds the selected profile", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "CMYK byte verification runs in desktop Edge only.");
  const profilePath = process.env.QPM_TEST_CMYK_PROFILE;
  test.skip(!profilePath, "Set QPM_TEST_CMYK_PROFILE to a locally available CMYK ICC profile.");
  test.setTimeout(120_000);
  await openEditor(page);
  await addRasterSampleText(page);
  await page.locator("#command-page-setup").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#document-color-mode").selectOption("cmyk");
  const profileBytes = await fs.readFile(profilePath);
  await page.locator('input[aria-label="Import CMYK ICC profile"]').setInputFiles(profilePath);
  await expect(page.locator(".page-setup-color-status")).not.toContainText("profile import failed");
  const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
  if (await pageSetup.isVisible()) await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();

  const dialog = await openExport(page, "jpg");
  await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
  await expect(dialog.getByLabel("CMYK output ICC profile")).toHaveValue(/.+/);
  await expect(dialog.locator(".export-preview-image")).toBeVisible();
  await expect(dialog.getByRole("status", { name: "Rendering previewâ€¦" })).toHaveCount(0);
  await expect(dialog.getByText("CMYK soft proof on sRGB display", { exact: true })).toBeVisible();
  await dialog.getByLabel("JPEG matte color").fill("#00ff00");
  await dialog.getByRole("slider", { name: "JPEG quality" }).fill("100");
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("72");
  const relativeDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const relativeDownload = await relativeDownloadPromise;
  const relativePath = await saveDownload(relativeDownload, testInfo, "genuine-cmyk-relative.jpg");
  const relativeBytes = await fs.readFile(relativePath);
  expect(relativeBytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(readJpegComponents(relativeBytes)).toBe(4);
  expect(readJpegDimensions(relativeBytes)).toEqual({ width: 595, height: 842 });
  const jfif = relativeBytes.indexOf(Buffer.from("JFIF\0", "binary"));
  expect(jfif).toBeGreaterThan(0);
  expect(relativeBytes.readUInt16BE(jfif + 8)).toBe(72);
  const embeddedProfile = readJpegIccProfile(relativeBytes);
  expect(embeddedProfile).not.toBeNull();
  expect(embeddedProfile.equals(profileBytes)).toBe(true);
  const lcms = await instantiateLcms();
  const profile = lcms.cmsOpenProfileFromMem(new Uint8Array(embeddedProfile), embeddedProfile.byteLength);
  expect(profile).toBeTruthy();
  try { expect(lcms.cmsGetColorSpaceASCII(profile)).toBe("CMYK"); }
  finally { lcms.cmsCloseProfile(profile); }
  const decoded = await sharp(relativeBytes).metadata();
  expect(decoded.format).toBe("jpeg");
  expect(decoded.space).toBe("cmyk");
  expect(decoded.channels).toBe(4);
  expect(decoded.width).toBe(595);
  expect(decoded.height).toBe(842);
  const raw = await sharp(relativeBytes).toColourspace("cmyk").raw().toBuffer({ resolveWithObject: true });
  expect(raw.info.channels).toBe(4);
  expect(new Set(raw.data.subarray(0, 4)).size).toBeGreaterThan(1);
  const decodedSrgb = await sharp(relativeBytes).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  let greenMattePixels = 0;
  for (let index = 0; index < decodedSrgb.data.length; index += 3) {
    if (decodedSrgb.data[index + 1] > 140 && decodedSrgb.data[index + 1] > decodedSrgb.data[index] * 1.6) greenMattePixels += 1;
  }
  expect(greenMattePixels).toBeGreaterThan(decodedSrgb.info.width * decodedSrgb.info.height * 0.7);

  await dialog.getByText("Advanced color controls", { exact: true }).click();
  await dialog.getByLabel("Export rendering intent").selectOption("perceptual");
  const perceptualDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const perceptualDownload = await perceptualDownloadPromise;
  const perceptualPath = await saveDownload(perceptualDownload, testInfo, "genuine-cmyk-perceptual.jpg");
  const perceptualBytes = await fs.readFile(perceptualPath);
  expect(readJpegComponents(perceptualBytes)).toBe(4);
  expect(readJpegIccProfile(perceptualBytes).equals(profileBytes)).toBe(true);
  const perceptualRaw = await sharp(perceptualBytes).toColourspace("cmyk").raw().toBuffer();
  expect(perceptualRaw.length).toBe(raw.data.length);
  expect(perceptualRaw.some((channel) => channel > 0)).toBe(true);
  const intentSamples = await page.evaluate(async (profileArray) => {
    const { createCmykRasterClient } = await import("/src/utils/cmykRasterClient.js");
    const client = createCmykRasterClient();
    try {
      await client.request("init");
      const pixels = Uint8ClampedArray.from([255,0,0,255, 0,255,0,255, 0,0,255,255, 0,255,255,255, 255,0,255,255, 255,255,0,255, 128,128,128,255, 40,120,200,255]);
      const samples = {};
      for (const renderingIntent of ["perceptual", "relative", "saturation", "absolute"]) {
        const result = await client.request("encode-cmyk-jpeg", { bytes: Uint8Array.from(profileArray).buffer, pixels, width: 8, height: 1, renderingIntent, blackPointCompensation: true, quality: 100 });
        samples[renderingIntent] = result.cmykSamples;
      }
      return samples;
    } finally { client.terminate(); }
  }, Array.from(profileBytes));
  expect(Object.values(intentSamples).every((samples) => samples.length === 32)).toBe(true);
  expect(new Set(Object.values(intentSamples).map((samples) => samples.join(","))).size).toBeGreaterThan(1);
  await dialog.getByRole("slider", { name: "JPEG quality" }).fill("60");
  const lowerQualityDownloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const lowerQualityDownload = await lowerQualityDownloadPromise;
  const lowerQualityPath = await saveDownload(lowerQualityDownload, testInfo, "genuine-cmyk-quality-60.jpg");
  const lowerQualityBytes = await fs.readFile(lowerQualityPath);
  expect(readJpegComponents(lowerQualityBytes)).toBe(4);
  expect(readJpegIccProfile(lowerQualityBytes).equals(profileBytes)).toBe(true);
  expect(lowerQualityBytes.length).toBeLessThan(perceptualBytes.length);
});

test("malformed CMYK ICC imports are rejected without replacing the selected valid profile", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "ICC file import byte checks run in desktop Edge only.");
  const profilePath = process.env.QPM_TEST_CMYK_PROFILE;
  test.skip(!profilePath, "Set QPM_TEST_CMYK_PROFILE to a locally available CMYK ICC profile.");
  await openEditor(page);
  await page.locator("#command-page-setup").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#document-color-mode").selectOption("cmyk");
  const profileInput = page.locator('input[aria-label="Import CMYK ICC profile"]');
  await profileInput.setInputFiles(profilePath);
  const profileSelect = page.locator("#cmyk-icc-profile");
  const expectedProfileId = createHash("sha256").update(await fs.readFile(profilePath)).digest("hex");
  await expect(profileSelect).toHaveValue(expectedProfileId);
  const selectedProfileId = await profileSelect.inputValue();

  const malformed = Buffer.alloc(128);
  malformed.write("CMYK", 16, "ascii");
  malformed.write("acsp", 36, "ascii");
  await profileInput.setInputFiles({ name: "truncated-cmyk.icc", mimeType: "application/vnd.iccprofile", buffer: malformed });
  await expect(page.locator(".page-setup-color-status")).toContainText("ICC profile import failed");
  await expect(profileSelect).toHaveValue(selectedProfileId);
});

const laptopViewports = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
];

for (const vp of laptopViewports) {
  test(`export dialog shows DPI input and all settings at ${vp.width}×${vp.height} laptop viewport`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await openEditor(page);
    const dialog = await openExport(page);
    const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
    await expect(dpiInput).toBeVisible();
    await expect(dpiInput).toHaveValue("300");
    const settingsPanel = dialog.locator(".export-settings-panel");
    await expect(settingsPanel).toBeVisible();
    await settingsPanel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const colorManagement = dialog.locator(".export-setting-group").filter({ hasText: "Color management" });
    await expect(colorManagement).toBeVisible();
    const exportButton = dialog.getByRole("button", { name: "Export PNG", exact: true });
    await expect(exportButton).toBeVisible();
    await expect(exportButton).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  });
}

for (const vp of laptopViewports) {
  test(`export settings panel scrolls independently at ${vp.width}×${vp.height}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await openEditor(page);
    const dialog = await openExport(page);
    const settingsPanel = dialog.locator(".export-settings-panel");

    // Panel must be a scroll container
    const scrollMetrics = await settingsPanel.evaluate((el) => ({
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop,
      overflow: getComputedStyle(el).overflow,
    }));
    expect(scrollMetrics.overflow).toBe("auto");

    // Record scrollTop at top
    await settingsPanel.evaluate((el) => { el.scrollTop = 0; });
    const scrollTopAtZero = await settingsPanel.evaluate((el) => el.scrollTop);
    expect(scrollTopAtZero).toBe(0);

    // Only assert scrollable overflow when content exceeds viewport (1366x768)
    if (scrollMetrics.scrollHeight > scrollMetrics.clientHeight) {
      // Scroll to bottom
      await settingsPanel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const scrollTopAtBottom = await settingsPanel.evaluate((el) => el.scrollTop);
      expect(scrollTopAtBottom).toBeGreaterThan(0);
    }

    // Header remains visible
    const header = dialog.locator(".export-dialog-header");
    await expect(header).toBeVisible();

    // Footer remains accessible
    const exportButton = dialog.getByRole("button", { name: "Export PNG", exact: true });
    await expect(exportButton).toBeVisible();
    await expect(exportButton).toBeEnabled();

    // DPI input reachable after scrolling back to top
    await settingsPanel.evaluate((el) => { el.scrollTop = 0; });
    const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
    await expect(dpiInput).toBeVisible();
    await expect(dpiInput).toHaveValue("300");

    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  });
}
