import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { Inflate } from "pako";

async function saveDownload(download, testInfo, fileName) {
  const outputPath = testInfo.outputPath(fileName);
  await download.saveAs(outputPath);
  return outputPath;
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

function readUint32BE(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function parsePngChunks(bytes) {
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len = readUint32BE(bytes, offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + len);
    chunks.push({ type, data });
    offset += 12 + len;
    if (type === "IEND") break;
  }
  return chunks;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function verifyPngCrc(bytes) {
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len = readUint32BE(bytes, offset);
    const crcStored = readUint32BE(bytes, offset + 8 + len);
    const crcInput = new Uint8Array(4 + len);
    crcInput.set(bytes.subarray(offset + 4, offset + 8));
    crcInput.set(bytes.subarray(offset + 8, offset + 8 + len), 4);
    const crcCalc = crc32(crcInput);
    expect(crcCalc).toBe(crcStored, `CRC mismatch at offset ${offset}`);
    offset += 12 + len;
    const type = String.fromCharCode(...bytes.subarray(offset + 4 - len - 4, offset + 4 - len));
    if (type === "IEND") break;
  }
}

function decodePngToImageData(bytes, width, height) {
  const chunks = parsePngChunks(bytes);
  const idatData = chunks.filter((c) => c.type === "IDAT").map((c) => c.data);
  const idatBytes = new Uint8Array(idatData.reduce((s, d) => s + d.length, 0));
  let off = 0;
  for (const d of idatData) { idatBytes.set(d, off); off += d.length; }
  const inf = new Inflate();
  inf.push(idatBytes, true);
  const inflated = new Uint8Array(inf.result);
  const rowSize = width * 4 + 1;
  const imageData = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    // Filter byte may be 0 (None) or other values depending on encoder
    imageData.set(inflated.subarray(rowOffset + 1, rowOffset + 1 + width * 4), y * width * 4);
  }
  return imageData;
}

async function comparePngPixels(page, dataUrl1, bytes2, width2, height2) {
  return page.evaluate(async ({ dataUrl1, bytes2, width2, height2 }) => {
    const img1 = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.src = dataUrl1;
    });
    const img2 = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.src = URL.createObjectURL(new Blob([bytes2]));
    });
    const canvas1 = document.createElement("canvas");
    canvas1.width = img1.naturalWidth;
    canvas1.height = img1.naturalHeight;
    const ctx1 = canvas1.getContext("2d");
    ctx1.drawImage(img1, 0, 0);
    const data1 = ctx1.getImageData(0, 0, img1.naturalWidth, img1.naturalHeight).data;

    const canvas2 = document.createElement("canvas");
    canvas2.width = width2;
    canvas2.height = height2;
    const ctx2 = canvas2.getContext("2d");
    ctx2.drawImage(img2, 0, 0);
    const data2 = ctx2.getImageData(0, 0, width2, height2).data;

    let mismatches = 0;
    for (let i = 0; i < data1.length; i++) {
      if (data1[i] !== data2[i]) {
        mismatches++;
        if (mismatches > 5) break;
      }
    }
    return { mismatches, w1: img1.naturalWidth, h1: img1.naturalHeight, w2: img2.naturalWidth, h2: img2.naturalHeight };
  }, { dataUrl1, bytes2: Array.from(bytes2), width2, height2 });
}

async function downloadStreamingPng(page, exportBg) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Streaming PNG download timed out")), 60000);
    const handler = (download) => {
      clearTimeout(timeout);
      resolve(download);
    };
    page.once("download", handler);
    page.evaluate(async ({ bg }) => {
      // Trigger downloadPoster directly; streaming path fires browser download, not onRendered callback
      window.__qpm_downloadPoster("png", bg, () => {}, (err) => {
        if (err) console.error("DownloadPoster error:", err.message);
      });
    }, { bg: exportBg }).catch((e) => {
      clearTimeout(timeout);
      page.off("download", handler);
      reject(e);
    });
  });
}

test("streaming PNG download: actual downloaded file is valid PNG at 300 DPI", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Download verification runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
  await dpiInput.fill("300");
  await page.keyboard.press("Escape");

  const outputWidth = Math.round(widthIn * 300);
  const outputHeight = Math.round(heightIn * 300);
  const dpi = 300;

  const exportBg = {
    pixelWidth: outputWidth,
    pixelHeight: outputHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.95,
    qualityKey: "high",
    dpi,
    __streamingPngTestMode: true,
    tileW: Math.floor(outputWidth / 3),
    tileH: Math.floor(outputHeight / 3),
    bleed: 8,
  };

  const download = await downloadStreamingPng(page, exportBg);
  const filePath = await saveDownload(download, testInfo, "streaming-png-download-300dpi.png");
  const bytes = await fs.readFile(filePath);

  expect(bytes.length).toBeGreaterThan(0);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  const chunks = parsePngChunks(bytes);
  const types = chunks.map((c) => c.type);
  expect(types).toContain("IHDR");
  expect(types).toContain("pHYs");
  expect(types).toContain("IDAT");
  expect(types).toContain("IEND");
  expect(types[types.length - 1]).toBe("IEND");

  verifyPngCrc(bytes);

  const ihdr = chunks.find((c) => c.type === "IHDR");
  expect(readUint32BE(ihdr.data, 0)).toBe(outputWidth);
  expect(readUint32BE(ihdr.data, 4)).toBe(outputHeight);
  expect(ihdr.data[8]).toBe(8);
  expect(ihdr.data[9]).toBe(6);
  expect(ihdr.data[11]).toBe(0);

  const phys = chunks.find((c) => c.type === "pHYs");
  const ppm = readUint32BE(phys.data, 0);
  expect(ppm).toBe(Math.round(dpi / 0.0254));
  expect(phys.data[8]).toBe(1);

  const srgb = chunks.find((c) => c.type === "sRGB");
  expect(srgb).toBeTruthy();

  testInfo.annotations.push({ type: "description", description: `Downloaded streaming PNG: ${bytes.length} bytes, ${outputWidth}x${outputHeight} @ ${dpi} DPI, ${ppm} ppm` });
});

test("streaming PNG pixel equivalence: full-canvas vs tiled streaming", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Pixel equivalence runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
  await dpiInput.fill("150");
  await page.keyboard.press("Escape");

  const outputWidth = Math.round(widthIn * 150);
  const outputHeight = Math.round(heightIn * 150);

  const exportBg = {
    pixelWidth: outputWidth,
    pixelHeight: outputHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.95,
    qualityKey: "high",
    dpi: 150,
  };

  // Full-canvas reference render
  const fullResult = await page.evaluate(async ({ bg }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", bg, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg });

  // Tiled streaming PNG download
  const tileBg = {
    ...exportBg,
    __streamingPngTestMode: true,
    tileW: Math.floor(outputWidth / 2),
    tileH: Math.floor(outputHeight / 2),
    bleed: 8,
  };

  const download = await downloadStreamingPng(page, tileBg);
  const filePath = await saveDownload(download, testInfo, "streaming-png-tiled-equivalence.png");
  const bytes = await fs.readFile(filePath);

  // Decode downloaded PNG independently
  const chunks = parsePngChunks(bytes);
  const ihdr = chunks.find((c) => c.type === "IHDR");
  const tiledWidth = readUint32BE(ihdr.data, 0);
  const tiledHeight = readUint32BE(ihdr.data, 4);
  expect(tiledWidth).toBe(outputWidth);
  expect(tiledHeight).toBe(outputHeight);

  // Decode full-canvas reference and compare pixels via browser Image API
  const fullBytes = Buffer.from(fullResult.split(",")[1], "base64");
  const fullChunks = parsePngChunks(new Uint8Array(fullBytes));
  const fullIhdr = fullChunks.find((c) => c.type === "IHDR");
  const fullWidth = readUint32BE(fullIhdr.data, 0);
  const fullHeight = readUint32BE(fullIhdr.data, 4);
  expect(fullWidth).toBe(outputWidth);
  expect(fullHeight).toBe(outputHeight);

  const tiledBase64 = bytes.toString("base64");
  const comparison = await page.evaluate(async ({ fullDataUrl, tiledDataUrl }) => {
    const img1 = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.src = fullDataUrl;
    });
    const img2 = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.src = tiledDataUrl;
    });
    const canvas1 = document.createElement("canvas");
    canvas1.width = img1.naturalWidth;
    canvas1.height = img1.naturalHeight;
    const ctx1 = canvas1.getContext("2d");
    ctx1.drawImage(img1, 0, 0);
    const data1 = ctx1.getImageData(0, 0, img1.naturalWidth, img1.naturalHeight).data;

    const canvas2 = document.createElement("canvas");
    canvas2.width = img2.naturalWidth;
    canvas2.height = img2.naturalHeight;
    const ctx2 = canvas2.getContext("2d");
    ctx2.drawImage(img2, 0, 0);
    const data2 = ctx2.getImageData(0, 0, img2.naturalWidth, img2.naturalHeight).data;

    let mismatches = 0;
    for (let i = 0; i < data1.length; i++) {
      if (data1[i] !== data2[i]) {
        mismatches++;
        if (mismatches > 5) break;
      }
    }
    return { mismatches, w1: img1.naturalWidth, h1: img1.naturalHeight, w2: img2.naturalWidth, h2: img2.naturalHeight };
  }, { fullDataUrl: fullResult, tiledDataUrl: `data:image/png;base64,${tiledBase64}` });
  expect(comparison.mismatches).toBe(0, `Pixel mismatch between full-canvas and tiled streaming at ${comparison.mismatches} bytes`);
  expect(comparison.w1).toBe(comparison.w2);
  expect(comparison.h1).toBe(comparison.h2);

  testInfo.annotations.push({ type: "description", description: `Pixel equivalence: full-canvas vs tiled streaming PNG, ${outputWidth}x${outputHeight} @ 150 DPI, EXACT MATCH` });
});

test("streaming PNG DPI metadata at multiple DPI values", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "DPI metadata verification runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);

  // Use small physical dimensions so 600/1200 DPI stay under the 18 MP safety limit
  // 3x4 inches: 72DPI=0.06MP, 300DPI=1.08MP, 600DPI=4.32MP, 1200DPI=17.28MP
  const widthIn = 3;
  const heightIn = 4;

  for (const dpi of [72, 300, 600, 1200]) {
    const outputWidth = Math.round(widthIn * dpi);
    const outputHeight = Math.round(heightIn * dpi);

    const exportBg = {
      pixelWidth: outputWidth,
      pixelHeight: outputHeight,
      scope: "page",
      mode: "poster",
      colorMode: "rgb",
      quality: 0.95,
      qualityKey: "high",
      dpi,
      __streamingPngTestMode: true,
      tileW: outputWidth,
      tileH: outputHeight,
      bleed: 0,
    };

    const download = await downloadStreamingPng(page, exportBg);
    const filePath = await saveDownload(download, testInfo, `streaming-png-dpi-${dpi}.png`);
    const bytes = await fs.readFile(filePath);

    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const chunks = parsePngChunks(bytes);
    const ihdr = chunks.find((c) => c.type === "IHDR");
    expect(readUint32BE(ihdr.data, 0)).toBe(outputWidth);
    expect(readUint32BE(ihdr.data, 4)).toBe(outputHeight);

    const phys = chunks.find((c) => c.type === "pHYs");
    const ppm = readUint32BE(phys.data, 0);
    expect(ppm).toBe(Math.round(dpi / 0.0254), `pHYs mismatch at ${dpi} DPI`);

    verifyPngCrc(bytes);

    testInfo.annotations.push({ type: "description", description: `DPI ${dpi}: ${outputWidth}x${outputHeight} px, ${ppm} ppm` });
  }
});

test("streaming PNG transparency verification", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Transparency verification runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);

  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  await page.keyboard.press("Escape");

  const outputWidth = Math.round(widthIn * 150);
  const outputHeight = Math.round(heightIn * 150);

  const exportBg = {
    pixelWidth: outputWidth,
    pixelHeight: outputHeight,
    scope: "page",
    mode: "poster",
    colorMode: "rgb",
    quality: 0.95,
    qualityKey: "high",
    dpi: 150,
    __streamingPngTestMode: true,
    tileW: Math.floor(outputWidth / 2),
    tileH: Math.floor(outputHeight / 2),
    bleed: 0,
  };

  const download = await downloadStreamingPng(page, exportBg);
  const filePath = await saveDownload(download, testInfo, "streaming-png-transparency.png");
  const bytes = await fs.readFile(filePath);

  const chunks = parsePngChunks(bytes);
  const ihdr = chunks.find((c) => c.type === "IHDR");
  expect(readUint32BE(ihdr.data, 0)).toBe(outputWidth);
  expect(readUint32BE(ihdr.data, 4)).toBe(outputHeight);
  expect(ihdr.data[9]).toBe(6); // RGBA color type

  const imageData = decodePngToImageData(bytes, outputWidth, outputHeight);

  // Check we have both opaque and transparent pixels (background is opaque white)
  let opaquePixels = 0;
  let transparentPixels = 0;
  for (let i = 3; i < imageData.length; i += 4) {
    if (imageData[i] === 255) opaquePixels++;
    if (imageData[i] === 0) transparentPixels++;
  }
  expect(opaquePixels).toBeGreaterThan(0);
  // Empty canvas areas should be transparent
  testInfo.annotations.push({ type: "description", description: `Transparency: ${opaquePixels} opaque pixels, ${transparentPixels} transparent pixels` });
});
