import { expect, test } from "@playwright/test";
import sharp from "sharp";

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
  if (!(await fontSection.evaluate((element) => element.open))) await fontSection.locator("summary").click();
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  await textInput.evaluate((element) => element.blur());
  await page.getByLabel("Selected text font size").fill("24");
  await page.getByLabel("Selected object X position").fill("4.14");
  await page.getByLabel("Selected object Y position").fill("5.85");
  await expect(page.locator(".canvas-art-object .canvas-text-fill").last()).toContainText(sample);
  await expect.poll(() => page.evaluate(() => document.fonts.check("28px 'Noto Nastaliq Urdu Variable'"))).toBeTruthy();
}

async function comparePngDataUrls(dataUrl1, dataUrl2) {
  const b1 = Buffer.from(dataUrl1.split(",")[1], "base64");
  const b2 = Buffer.from(dataUrl2.split(",")[1], "base64");
  const [first, second] = await Promise.all([
    sharp(b1).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(b2).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  const sameDimensions = first.info.width === second.info.width && first.info.height === second.info.height;
  let mismatchedBytes = sameDimensions ? 0 : Math.max(first.data.length, second.data.length);
  let maxChannelDelta = 0;
  let differingPixels = 0;
  if (sameDimensions) {
    for (let index = 0; index < first.data.length; index += 4) {
      let pixelDiffers = false;
      for (let channel = 0; channel < 4; channel += 1) {
        const delta = Math.abs(first.data[index + channel] - second.data[index + channel]);
        if (delta > 0) mismatchedBytes += 1;
        if (delta > maxChannelDelta) maxChannelDelta = delta;
        if (delta > 0) pixelDiffers = true;
      }
      if (pixelDiffers) differingPixels += 1;
    }
  }
  return {
    bytes1: b1.length,
    bytes2: b2.length,
    width: first.info.width,
    height: first.info.height,
    mismatchedBytes,
    differingPixels,
    maxChannelDelta,
    identical: sameDimensions
      && maxChannelDelta <= 1
      && differingPixels <= Math.ceil(first.info.width * first.info.height * 0.0001),
  };
}

test("tile rendering matches full-canvas rendering (one tile = full canvas)", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Tile rendering equivalence runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
  await dpiInput.fill("150");
  const outputWidth = Math.round(widthIn * 150);
  const outputHeight = Math.round(heightIn * 150);
  await page.keyboard.press("Escape");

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

  // Full-canvas render
  const fullResult = await page.evaluate(async ({ bg }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", bg, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg });

  // One-tile render (tile covers entire canvas, bleed=0)
  const oneTileResult = await page.evaluate(async ({ bg }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", {
        ...bg,
        __tileTestMode: true,
        tileW: bg.pixelWidth,
        tileH: bg.pixelHeight,
        bleed: 0,
      }, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg });

  const comparison = await comparePngDataUrls(fullResult, oneTileResult);
  testInfo.annotations.push({ type: "description", description: `Full-canvas: ${comparison.bytes1} bytes, One-tile: ${comparison.bytes2} bytes, Identical: ${comparison.identical}` });

  // Files should be identical when one tile covers the whole canvas with no bleed
  expect(comparison.identical, `${comparison.mismatchedBytes} bytes across ${comparison.differingPixels} pixels differ; max channel delta ${comparison.maxChannelDelta}`).toBe(true);

  // Verify the output decodes correctly
  await page.evaluate(async (dataUrl) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Tile-rendered PNG decoded with empty dimensions.");
  }, fullResult);
});

test("multiple tiles assemble into complete image", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Multi-tile assembly test runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
  await dpiInput.fill("150");
  const outputWidth = Math.round(widthIn * 150);
  const outputHeight = Math.round(heightIn * 150);
  await page.keyboard.press("Escape");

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

  // Full-canvas render
  const fullResult = await page.evaluate(async ({ bg }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", bg, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg });

  // Multi-tile render with partial edge tiles and bleed
  const tileW = Math.floor(outputWidth / 3);
  const tileH = Math.floor(outputHeight / 3);
  const bleed = 8;

  const multiTileResult = await page.evaluate(async ({ bg, tileW, tileH, bleed }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", {
        ...bg,
        __tileTestMode: true,
        tileW,
        tileH,
        bleed,
      }, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg, tileW, tileH, bleed });

  const comparison = await comparePngDataUrls(fullResult, multiTileResult);
  testInfo.annotations.push({ type: "description", description: `Full-canvas: ${comparison.bytes1} bytes, Multi-tile: ${comparison.bytes2} bytes, Identical: ${comparison.identical}` });

  expect(comparison.identical, `${comparison.mismatchedBytes} bytes across ${comparison.differingPixels} pixels differ; max channel delta ${comparison.maxChannelDelta}`).toBe(true);

  // Verify decoded dimensions match
  await page.evaluate(async (dataUrl) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Full-canvas PNG decoded with empty dimensions.");
  }, fullResult);
});

test("tile rendering with bleed produces no seams at tile boundaries", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Seam detection test runs in desktop Edge only.");
  test.setTimeout(120_000);

  await openEditor(page);
  await addRasterSampleText(page);

  const dialog = await openExport(page, "png");
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  const dpiInput = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
  await dpiInput.fill("150");
  const outputWidth = Math.round(widthIn * 150);
  const outputHeight = Math.round(heightIn * 150);
  await page.keyboard.press("Escape");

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

  const fullResult = await page.evaluate(async ({ bg }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", bg, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg });

  // Non-square tiles, partial right/bottom edges, generous bleed
  const tileW = Math.floor(outputWidth / 2.5);
  const tileH = Math.floor(outputHeight / 1.7);
  const bleed = 16;

  const tileResult = await page.evaluate(async ({ bg, tileW, tileH, bleed }) => {
    return new Promise((resolve) => {
      window.__qpm_downloadPoster("png", {
        ...bg,
        __tileTestMode: true,
        tileW,
        tileH,
        bleed,
      }, (canvas) => {
        resolve(canvas.toDataURL("image/png"));
      }, null, true);
    });
  }, { bg: exportBg, tileW, tileH, bleed });

  const comparison = await comparePngDataUrls(fullResult, tileResult);
  testInfo.annotations.push({ type: "description", description: `Full-canvas: ${comparison.bytes1} bytes, Tiled: ${comparison.bytes2} bytes, Identical: ${comparison.identical}` });

  expect(comparison.identical, `${comparison.mismatchedBytes} bytes across ${comparison.differingPixels} pixels differ; max channel delta ${comparison.maxChannelDelta}`).toBe(true);
});

test("automatically calculated tile bleed preserves large text shadows and glow across seams", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Effect bleed verification runs in desktop Edge only.");
  test.setTimeout(120_000);
  await openEditor(page);
  const project = {
    version: 1,
    canvasSize: "ISO A4 Portrait",
    objects: [{
      id: "seam-effect-text",
      type: "text",
      text: "رمضان كريم",
      x: 50,
      y: 50,
      width: 140,
      height: 18,
      fontSize: 30,
      color: "#ffffff",
      fillEnabled: true,
      fillOpacity: 100,
      opacity: 100,
      align: "center",
      direction: "rtl",
      shadowEnabled: true,
      shadowColor: "#000000",
      shadowOpacity: 75,
      shadowBlur: 34,
      shadowOffsetX: 12,
      shadowOffsetY: 8,
      glowEnabled: true,
      glowColor: "#e5a630",
      glowOpacity: 65,
      glowBlur: 22,
    }],
  };
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
    name: "tile-effect-bleed.qpm",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator('.canvas-art-object[data-object-id="seam-effect-text"] .canvas-text-fill')).toContainText("رمضان كريم");

  const exportBg = { pixelWidth: 1800, pixelHeight: 2600, dpi: 150, mode: "transparent", scope: "page" };
  const render = async (options) => page.evaluate((bg) => new Promise((resolve) => {
    window.__qpm_downloadPoster("png", bg, (canvas) => resolve(canvas.toDataURL("image/png")), null, true);
  }), options);
  const full = await render(exportBg);
  const tiled = await render({ ...exportBg, __tileTestMode: true, tileW: 900, tileH: 1300 });
  const comparison = await comparePngDataUrls(full, tiled);
  testInfo.annotations.push({ type: "description", description: `Large effect bleed comparison: ${comparison.bytes1} bytes full, ${comparison.bytes2} bytes tiled, identical ${comparison.identical}` });
  expect(comparison.identical, `${comparison.mismatchedBytes} bytes across ${comparison.differingPixels} pixels differ; max channel delta ${comparison.maxChannelDelta}`).toBe(true);
});
