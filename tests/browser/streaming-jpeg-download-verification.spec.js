import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import sharp from "sharp";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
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
  const sample = "Raster · \u0627\u0631\u062f\u0648 · \u0645\u0631\u062d\u0628\u0627";
  await textInput.fill(sample);
  const fontSection = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Font$/ }) });
  if (!(await fontSection.evaluate((element) => element.open))) await fontSection.locate("summary").click();
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  await textInput.evaluate((element) => element.blur());
  await page.getByLabel("Selected text font size").fill("24");
  await page.getByLabel("Selected object X position").fill("4.14");
  await page.getByLabel("Selected object Y position").fill("5.85");
  await expect(page.locator(".canvas-art-object .canvas-text-fill").last()).toContainText(sample);
  await expect.poll(() => page.evaluate(() => document.fonts.check("28px 'Noto Nastaliq Urdu Variable'"))).toBeTruthy();
}

async function getRasterSize(page, dpi) {
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  const commandExport = page.locator('.editor-command-bar button[title="Export poster"]');
  if (await commandExport.isVisible()) await commandExport.click();
  else {
    const fileMenu = page.locator("#editor-menu-project");
    if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
    await fileMenu.getByRole("button", { name: "Export PNG", exact: true }).click();
  }
  await expect(dialog).toBeVisible();
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill(String(dpi));
  await page.keyboard.press("Escape");
  return {
    widthIn,
    heightIn,
    pixelWidth: Math.round(widthIn * dpi),
    pixelHeight: Math.round(heightIn * dpi),
  };
}

function readUint16BE(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32BE(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function parseJpeg(bytes) {
  expect(bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]), "JPEG must start with SOI");
  expect(bytes.subarray(bytes.length - 2)).toEqual(Buffer.from([0xff, 0xd9]), "JPEG must end with EOI");
  let offset = 2;
  let width = null;
  let height = null;
  let components = null;
  let jfif = null;
  let iccChunks = 0;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error(`Expected marker at offset ${offset}, got 0x${bytes[offset].toString(16)}`);
    const marker = bytes[offset + 1];
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    const length = readUint16BE(bytes, offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) throw new Error(`Truncated marker at offset ${offset}`);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      height = readUint16BE(bytes, offset + 5);
      width = readUint16BE(bytes, offset + 7);
      components = bytes[offset + 9];
    }
    if (marker === 0xe0 && length >= 16 && bytes[offset + 4] === 0x4a && bytes[offset + 5] === 0x46 && bytes[offset + 6] === 0x49 && bytes[offset + 7] === 0x46 && bytes[offset + 8] === 0) {
      jfif = { unit: bytes[offset + 11], xDensity: readUint16BE(bytes, offset + 12), yDensity: readUint16BE(bytes, offset + 14) };
    }
    if (marker === 0xe2 && bytes[offset + 4] === 0x49 && bytes[offset + 5] === 0x43 && bytes[offset + 6] === 0x43 && bytes[offset + 7] === 0x5f) iccChunks += 1;
    if (marker === 0xda) {
      let cursor = offset + 2 + length;
      while (cursor + 1 < bytes.length) {
        if (bytes[cursor] === 0xff) {
          const next = bytes[cursor + 1];
          if (next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff) { cursor += 2; continue; }
          offset = cursor;
          break;
        }
        cursor += 1;
      }
      continue;
    }
    offset += 2 + length;
  }
  return { width, height, components, jfif, iccChunks };
}

async function downloadStreamingJpeg(page, exportBg) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Streaming JPEG download timed out")), 90000);
    const handler = (download) => { clearTimeout(timeout); resolve(download); };
    page.once("download", handler);
    page.evaluate(async ({ bg }) => {
      window.__qpm_downloadPoster("jpg", bg, null, (err) => { if (err) console.error("DownloadPoster error:", err.message); });
    }, { bg: exportBg }).catch((e) => { clearTimeout(timeout); page.off("download", handler); reject(e); });
  });
}

async function saveDownload(download, testInfo, fileName) {
  const outputPath = testInfo.outputPath(fileName);
  await download.saveAs(outputPath);
  return outputPath;
}

async function fullCanvasDataUrl(page, exportBg) {
  return page.evaluate(async ({ bg }) => new Promise((resolve) => {
    window.__qpm_downloadPoster("jpg", bg, (canvas) => resolve(canvas.toDataURL("image/png")), null, true);
  }), { bg: exportBg });
}

async function compareJpegToReference(jpegPath, referenceDataUrl) {
  const refBuffer = Buffer.from(referenceDataUrl.split(",")[1], "base64");
  const [jpegMeta, refMeta, jpegRaw, refRaw] = await Promise.all([
    sharp(jpegPath).metadata(),
    sharp(refBuffer).metadata(),
    sharp(jpegPath).ensureAlpha().raw().toBuffer(),
    sharp(refBuffer).ensureAlpha().raw().toBuffer(),
  ]);
  if (jpegMeta.width !== refMeta.width || jpegMeta.height !== refMeta.height) {
    return {
      width: jpegMeta.width,
      height: jpegMeta.height,
      pixels: jpegMeta.width * jpegMeta.height,
      mismatch: jpegMeta.width * jpegMeta.height,
      overTolerance: jpegMeta.width * jpegMeta.height * 3,
      maxDiff: 255,
      meanAbs: 255,
    };
  }
  const len = jpegRaw.length;
  let mismatch = 0;
  let maxDiff = 0;
  let sumAbs = 0;
  let overTolerance = 0;
  const tolerance = 48;
  for (let i = 0; i < len; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      const diff = Math.abs(jpegRaw[i + c] - refRaw[i + c]);
      sumAbs += diff;
      if (diff > maxDiff) maxDiff = diff;
      if (diff > tolerance) overTolerance += 1;
    }
    if (Math.abs(jpegRaw[i] - refRaw[i]) > tolerance || Math.abs(jpegRaw[i + 1] - refRaw[i + 1]) > tolerance || Math.abs(jpegRaw[i + 2] - refRaw[i + 2]) > tolerance) mismatch += 1;
  }
  return {
    width: jpegMeta.width,
    height: jpegMeta.height,
    pixels: jpegMeta.width * jpegMeta.height,
    mismatch,
    overTolerance,
    maxDiff,
    meanAbs: sumAbs / (len / 4 * 3),
  };
}

test("streaming JPEG download is a valid RGB file with correct dimensions and DPI metadata", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "JPEG download verification runs in desktop Edge only.");
  test.setTimeout(120000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dpi = 300;
  const { pixelWidth, pixelHeight } = await getRasterSize(page, dpi);

  const exportBg = {
    pixelWidth,
    pixelHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.92,
    qualityKey: "high",
    dpi,
    __streamingJpegTestMode: true,
    tileW: pixelWidth,
    tileH: pixelHeight,
    bleed: 0,
  };

  const download = await downloadStreamingJpeg(page, exportBg);
  const filePath = await saveDownload(download, testInfo, "streaming-jpeg-300dpi.jpg");
  const bytes = await fs.readFile(filePath);

  expect(bytes.length).toBeGreaterThan(1000);
  const structure = parseJpeg(bytes);
  expect(structure.width).toBe(pixelWidth);
  expect(structure.height).toBe(pixelHeight);
  expect(structure.components).toBe(3);
  expect(structure.jfif).not.toBeNull();
  expect(structure.jfif.unit).toBe(1);
  expect(structure.jfif.xDensity).toBe(dpi);
  expect(structure.jfif.yDensity).toBe(dpi);

  const meta = await sharp(bytes).metadata();
  expect(meta.width).toBe(pixelWidth);
  expect(meta.height).toBe(pixelHeight);
  expect(meta.channels).toBe(3);
  expect(meta.hasAlpha).toBe(false);

  testInfo.annotations.push({ type: "description", description: `Streaming JPEG: ${pixelWidth}x${pixelHeight} @ ${dpi} DPI, ${bytes.length} bytes, RGB` });
});

test("streaming JPEG tiling is pixel-identical to single-tile streaming (no seams or reordering)", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Tiling equivalence runs in desktop Edge only.");
  test.setTimeout(180000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dpi = 150;
  const { pixelWidth, pixelHeight } = await getRasterSize(page, dpi);

  const baseBg = {
    pixelWidth,
    pixelHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.92,
    qualityKey: "high",
    dpi,
  };

  const singleBg = { ...baseBg, __streamingJpegTestMode: true, tileW: pixelWidth, tileH: pixelHeight, bleed: 8 };
  const tiledBg = { ...baseBg, __streamingJpegTestMode: true, tileW: Math.floor(pixelWidth / 3), tileH: Math.floor(pixelHeight / 3), bleed: 8 };

  const singleDownload = await downloadStreamingJpeg(page, singleBg);
  const singlePath = await saveDownload(singleDownload, testInfo, "streaming-jpeg-single-tile.jpg");
  const tiledDownload = await downloadStreamingJpeg(page, tiledBg);
  const tiledPath = await saveDownload(tiledDownload, testInfo, "streaming-jpeg-tiled.jpg");

  const singleBytes = await fs.readFile(singlePath);
  const tiledBytes = await fs.readFile(tiledPath);

  expect(parseJpeg(tiledBytes).width).toBe(pixelWidth);
  expect(parseJpeg(tiledBytes).height).toBe(pixelHeight);

  const singleInfo = await sharp(singleBytes).raw().toBuffer({ resolveWithObject: true });
  const tiledInfo = await sharp(tiledBytes).raw().toBuffer({ resolveWithObject: true });
  expect(tiledInfo.info.width).toBe(singleInfo.info.width);
  expect(tiledInfo.info.height).toBe(singleInfo.info.height);

  let mismatches = 0;
  let maxDiff = 0;
  const tiled = tiledInfo.data;
  const single = singleInfo.data;
  for (let i = 0; i < tiled.length; i += 1) {
    const diff = Math.abs(tiled[i] - single[i]);
    if (diff > 0) mismatches += 1;
    if (diff > maxDiff) maxDiff = diff;
  }
  expect(mismatches, `Tiled streaming differs from single-tile streaming at ${mismatches} samples (max diff ${maxDiff})`).toBe(0);
  expect(Buffer.compare(tiledBytes, singleBytes)).toBe(0, "Tiled and single-tile JPEGs should be byte-identical when the raster pixels match");

  testInfo.annotations.push({ type: "description", description: `Tiling equivalence: single vs tiled ${pixelWidth}x${pixelHeight} @ ${dpi} DPI byte-identical` });
});

test("streaming JPEG matches the full-canvas render within JPEG tolerance", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Full-canvas equivalence runs in desktop Edge only.");
  test.setTimeout(180000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dpi = 150;
  const { pixelWidth, pixelHeight } = await getRasterSize(page, dpi);

  const exportBg = {
    pixelWidth,
    pixelHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.92,
    qualityKey: "high",
    dpi,
    __streamingJpegTestMode: true,
    tileW: Math.floor(pixelWidth / 2),
    tileH: Math.floor(pixelHeight / 2),
    bleed: 8,
  };

  const referenceBg = { ...exportBg, __streamingJpegTestMode: false };
  const reference = await fullCanvasDataUrl(page, referenceBg);
  const download = await downloadStreamingJpeg(page, exportBg);
  const filePath = await saveDownload(download, testInfo, "streaming-jpeg-equivalence.jpg");

  const comparison = await compareJpegToReference(filePath, reference);
  expect(comparison.width).toBe(pixelWidth);
  expect(comparison.height).toBe(pixelHeight);
  expect(comparison.mismatch, `Pixels beyond JPEG tolerance: ${comparison.mismatch}/${comparison.pixels}`).toBeLessThan(comparison.pixels * 0.02);
  expect(comparison.maxDiff).toBeLessThan(255);

  testInfo.annotations.push({ type: "description", description: `Full-canvas equivalence: ${comparison.width}x${comparison.height}, over-tolerance pixels ${comparison.overTolerance}, maxDiff ${comparison.maxDiff}` });
});

test("streaming JPEG DPI metadata at multiple DPI values", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "DPI metadata verification runs in desktop Edge only.");
  test.setTimeout(180000);

  await openEditor(page);

  // 600/1000 DPI exceed the 18 MP guard on the default page and are rejected by the
  // "Tiled raster encoding is not available" guard (covered by the PNG DPI test).
  for (const dpi of [72, 150, 300]) {
    const { pixelWidth, pixelHeight } = await getRasterSize(page, dpi);
    const exportBg = {
      pixelWidth,
      pixelHeight,
      scope: "page",
      mode: "poster",
      colorMode: "rgb",
      quality: 0.92,
      qualityKey: "high",
      dpi,
      __streamingJpegTestMode: true,
      tileW: pixelWidth,
      tileH: pixelHeight,
      bleed: 0,
    };
    const download = await downloadStreamingJpeg(page, exportBg);
    const filePath = await saveDownload(download, testInfo, `streaming-jpeg-dpi-${dpi}.jpg`);
    const bytes = await fs.readFile(filePath);
    const structure = parseJpeg(bytes);
    expect(structure.width, `DPI ${dpi} width`).toBe(pixelWidth);
    expect(structure.height, `DPI ${dpi} height`).toBe(pixelHeight);
    expect(structure.components).toBe(3);
    expect(structure.jfif).not.toBeNull();
    expect(structure.jfif.unit).toBe(1);
    expect(structure.jfif.xDensity).toBe(dpi);
    expect(structure.jfif.yDensity).toBe(dpi);
    const meta = await sharp(bytes).metadata();
    expect(meta.width).toBe(pixelWidth);
    expect(meta.height).toBe(pixelHeight);
  }
});

test("streaming JPEG composites transparent artwork over the export background", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Transparency compositing runs in desktop Edge only.");
  test.setTimeout(180000);

  await openEditor(page);
  const dpi = 150;
  const { pixelWidth, pixelHeight } = await getRasterSize(page, dpi);

  // Add a genuinely semi-transparent shape so the comparison exercises alpha
  // compositing over the export background rather than an opaque scene.
  const rectTool = page.getByRole("button", { name: "Rectangle tool" });
  if (await rectTool.count()) await rectTool.first().click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.58, bounds.y + bounds.height * 0.28);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.82, bounds.y + bounds.height * 0.56);
  await page.mouse.up();
  const shapeOpacity = page.getByLabel("Selected object opacity");
  if (await shapeOpacity.count()) {
    await shapeOpacity.first().fill("40");
    await page.waitForTimeout(150);
  }
  await page.keyboard.press("Escape");

  const exportBg = {
    pixelWidth,
    pixelHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.92,
    qualityKey: "high",
    dpi,
    __streamingJpegTestMode: true,
    tileW: Math.floor(pixelWidth / 2),
    tileH: Math.floor(pixelHeight / 2),
    bleed: 8,
  };

  const referenceBg = { ...exportBg, __streamingJpegTestMode: false };
  const reference = await fullCanvasDataUrl(page, referenceBg);
  const download = await downloadStreamingJpeg(page, exportBg);
  const filePath = await saveDownload(download, testInfo, "streaming-jpeg-transparency.jpg");
  const comparison = await compareJpegToReference(filePath, reference);
  expect(comparison.width).toBe(pixelWidth);
  expect(comparison.height).toBe(pixelHeight);
  expect(comparison.mismatch).toBeLessThan(comparison.pixels * 0.02);

  testInfo.annotations.push({ type: "description", description: `Transparency compositing: ${comparison.width}x${comparison.height}, over-tolerance pixels ${comparison.overTolerance}` });
});

test("streaming CMYK JPEG matches the production CMYK export when a profile is available", async ({ page }, testInfo) => {
  page.on("dialog", (dialog) => dialog.accept());
  const profilePath = process.env.QPM_TEST_CMYK_PROFILE;
  test.skip(!profilePath, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run the CMYK streaming test.");
  test.skip(testInfo.project.name !== "desktop-edge", "CMYK streaming verification runs in desktop Edge only.");
  test.setTimeout(180000);

  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (!(await setup.isVisible().catch(() => false))) {
    if (page.viewportSize().width <= 600) {
      const fileMenu = page.locator("#editor-menu-project");
      if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
      await fileMenu.getByRole("button", { name: "Document Properties / Page Setup" }).click();
    } else await page.locator(".page-setup-action").click();
  }
  await expect(setup).toBeVisible();
  await setup.locator("#document-color-mode").selectOption("cmyk");
  await setup.locator('input[type="file"][aria-label="Import CMYK ICC profile"]').setInputFiles(profilePath);
  await expect(setup.locator(".page-setup-color-status")).toContainText("ICC soft proof ready", { timeout: 20000 });
  const profileId = await setup.locator("#cmyk-icc-profile").inputValue();
  expect(profileId).toBeTruthy();
  await setup.getByRole("button", { name: "Close Page Setup" }).click();

  const dpi = 150;
  const { pixelWidth, pixelHeight } = await getRasterSize(page, dpi);

  const baseBg = {
    pixelWidth,
    pixelHeight,
    scope: "page",
    mode: "poster",
    colorMode: "cmyk",
    profileId,
    quality: 0.92,
    qualityKey: "high",
    dpi,
    renderingIntent: "relative",
    blackPointCompensation: true,
  };

  const productionDownload = await downloadStreamingJpeg(page, baseBg);
  const productionPath = await saveDownload(productionDownload, testInfo, "cmyk-jpeg-production.jpg");
  const streamingBg = { ...baseBg, __streamingJpegTestMode: true, tileW: Math.floor(pixelWidth / 3), tileH: Math.floor(pixelHeight / 3), bleed: 8 };
  const streamingDownload = await downloadStreamingJpeg(page, streamingBg);
  const streamingPath = await saveDownload(streamingDownload, testInfo, "cmyk-jpeg-streaming.jpg");

  const productionBytes = await fs.readFile(productionPath);
  const streamingBytes = await fs.readFile(streamingPath);

  const productionStructure = parseJpeg(productionBytes);
  const streamingStructure = parseJpeg(streamingBytes);
  expect(streamingStructure.components).toBe(4);
  expect(streamingStructure.width).toBe(pixelWidth);
  expect(streamingStructure.height).toBe(pixelHeight);
  expect(streamingStructure.iccChunks).toBeGreaterThan(0);

  const productionMeta = await sharp(productionBytes).metadata();
  const streamingMeta = await sharp(streamingBytes).metadata();
  expect(streamingMeta.width).toBe(pixelWidth);
  expect(streamingMeta.height).toBe(pixelHeight);
  expect(streamingMeta.channels).toBe(4);

  const productionRaw = await sharp(productionBytes).raw().toBuffer({ resolveWithObject: true });
  const streamingRaw = await sharp(streamingBytes).raw().toBuffer({ resolveWithObject: true });
  let mismatches = 0;
  let maxDiff = 0;
  for (let i = 0; i < streamingRaw.data.length; i += 1) {
    const diff = Math.abs(streamingRaw.data[i] - productionRaw.data[i]);
    if (diff > 0) mismatches += 1;
    if (diff > maxDiff) maxDiff = diff;
  }
  expect(mismatches, `Streaming CMYK differs from production CMYK at ${mismatches}/${streamingRaw.data.length} samples (max diff ${maxDiff})`).toBe(0);
  expect(Buffer.compare(streamingBytes, productionBytes)).toBe(0);

  testInfo.annotations.push({ type: "description", description: `Streaming CMYK matches production: ${pixelWidth}x${pixelHeight}, 4 components, ICC embedded, byte-identical` });
});
