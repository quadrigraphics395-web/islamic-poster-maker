import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import sharp from "sharp";

async function exportCurrentPage(page, testInfo, format, name) {
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  if (!(await dialog.isVisible())) await page.locator('.editor-command-bar button[title="Export poster"]').click();
  await expect(dialog).toBeVisible();
  if (format === "jpg") await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  const widthIn = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
  const heightIn = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("72");
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: `Export ${format.toUpperCase()}`, exact: true }).click();
  const download = await downloadPromise;
  const outputPath = testInfo.outputPath(name);
  await download.saveAs(outputPath);
  return { bytes: await fs.readFile(outputPath), pixelWidth: Math.round(widthIn * 72), pixelHeight: Math.round(heightIn * 72) };
}

async function exportPdf(page, testInfo, name) {
  const fileMenu = page.locator("#editor-menu-project");
  if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
  await fileMenu.getByRole("button", { name: "Export PDF", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  await expect(dialog).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download PDF", exact: true }).click();
  const download = await downloadPromise;
  const outputPath = testInfo.outputPath(name);
  await download.saveAs(outputPath);
  const pdfBytes = await fs.readFile(outputPath);
  const pdfText = pdfBytes.toString("latin1");
  const pageBox = pdfText.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
  expect(pdfText).toContain("/Count 1");
  expect(pageBox).not.toBeNull();
  expect(Number(pageBox[1])).toBeCloseTo(794 * 72 / 96, 4);
  expect(Number(pageBox[2])).toBeCloseTo(1123 * 72 / 96, 4);
  const imageObject = pdfText.match(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)[\s\S]*?\/Length (\d+) >>\nstream\n/);
  expect(imageObject).not.toBeNull();
  const imageStart = imageObject.index + imageObject[0].length;
  const jpegBytes = pdfBytes.subarray(imageStart, imageStart + Number(imageObject[3]));
  expect(jpegBytes[0]).toBe(0xff);
  expect(jpegBytes[1]).toBe(0xd8);
  const decoded = await sharp(jpegBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(decoded.info.width).toBe(Number(imageObject[1]));
  expect(decoded.info.height).toBe(Number(imageObject[2]));
  expect(decoded.info.width).toBe(2481);
  expect(decoded.info.height).toBe(3509);
  const xrefOffset = Number(pdfText.match(/startxref\n(\d+)\n%%EOF/)[1]);
  expect(pdfText.slice(xrefOffset, xrefOffset + 4)).toBe("xref");
  return decoded;
}

test("PNG export applies the stored Group Clipping bounds to grouped artwork", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Group clipping byte verification runs in desktop Edge.");
  test.setTimeout(60_000);
  await page.goto("/");
  const project = {
    version: 1,
    canvasSize: "ISO A4 Portrait",
    objects: [{
      id: "clip-group",
      type: "group",
      x: 50,
      y: 50,
      width: 40,
      height: 40,
      baseBounds: { x: 50, y: 50, width: 40, height: 40 },
      clip: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      children: [{
        id: "clipped-rectangle",
        type: "shape",
        shape: "rectangle",
        x: 50,
        y: 50,
        width: 40,
        height: 40,
        color: "#00aa20",
        fillEnabled: true,
        fillOpacity: 100,
        strokeEnabled: false,
        opacity: 100,
      }],
    }],
  };
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
    name: "group-clip-export.qpm",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator('.canvas-control-object[data-object-id="clipped-rectangle"]')).toBeVisible();

  const commandExport = page.locator('.editor-command-bar button[title="Export poster"]');
  await commandExport.click();
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("72");
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();
  const download = await downloadPromise;
  const outputPath = testInfo.outputPath("group-clipping-72dpi.png");
  await download.saveAs(outputPath);
  const bytes = await fs.readFile(outputPath);
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(info.width).toBeGreaterThan(500);
  expect(info.height).toBeGreaterThan(800);
  const alphaAt = (xPercent, yPercent) => {
    const x = Math.round(info.width * xPercent / 100);
    const y = Math.round(info.height * yPercent / 100);
    return data[(y * info.width + x) * info.channels + 3];
  };
  const greenAtCenter = (xPercent, yPercent) => {
    const x = Math.round(info.width * xPercent / 100);
    const y = Math.round(info.height * yPercent / 100);
    const offset = (y * info.width + x) * info.channels;
    return data[offset + 1] > 120 && data[offset] < 80 && data[offset + 2] < 80;
  };
  expect(greenAtCenter(50, 50)).toBe(true);
  expect(alphaAt(35, 50)).toBe(0);
  expect(alphaAt(65, 50)).toBe(0);
  expect(alphaAt(50, 35)).toBe(0);
  expect(alphaAt(50, 65)).toBe(0);

  const streamedWidth = 596;
  const streamedHeight = 842;
  const streamedPath = testInfo.outputPath("group-clipping-streaming-72dpi.png");
  const streamedDownloadPromise = page.waitForEvent("download");
  const streamedCompletePromise = page.evaluate((settings) => new Promise((resolve, reject) => {
    window.__qpm_downloadPoster("png", {
      ...settings,
      __streamingPngTestMode: true,
      tileW: 128,
      tileH: 128,
      bleed: 8,
      onComplete: resolve,
    }, null, (error) => reject(new Error(error.message)));
  }), { pixelWidth: streamedWidth, pixelHeight: streamedHeight, dpi: 72, mode: "transparent", scope: "page" });
  const streamedDownload = await streamedDownloadPromise;
  expect((await streamedCompletePromise).format).toBe("png");
  await streamedDownload.saveAs(streamedPath);
  const streamedBytes = await fs.readFile(streamedPath);
  const streamed = await sharp(streamedBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect(streamed.info.width).toBe(streamedWidth);
  expect(streamed.info.height).toBe(streamedHeight);
  const centerOffset = (Math.round(streamed.info.height * 0.5) * streamed.info.width + Math.round(streamed.info.width * 0.5)) * streamed.info.channels;
  expect(streamed.data[centerOffset + 1]).toBeGreaterThan(120);
  const streamedAlphaAt = (xPercent, yPercent) => {
    const x = Math.round(streamed.info.width * xPercent / 100);
    const y = Math.round(streamed.info.height * yPercent / 100);
    return streamed.data[(y * streamed.info.width + x) * streamed.info.channels + 3];
  };
  expect(streamedAlphaAt(50, 50)).toBe(255);
  expect(streamedAlphaAt(35, 50)).toBe(0);
  expect(streamedAlphaAt(65, 50)).toBe(0);
  expect(streamedAlphaAt(50, 35)).toBe(0);
  expect(streamedAlphaAt(50, 65)).toBe(0);
});

test("actual PNG/JPEG export preserves image, shape, text and grouped document geometry", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Raster composition byte verification runs in desktop Edge.");
  test.setTimeout(120_000);
  const redImage = await sharp({ create: { width: 8, height: 4, channels: 4, background: { r: 235, g: 20, b: 30, alpha: 1 } } }).png().toBuffer();
  const image = { id: "red-image", type: "image", src: `data:image/png;base64,${redImage.toString("base64")}`, naturalWidth: 8, naturalHeight: 4, x: 25, y: 25, width: 20, color: "#fff", opacity: 100 };
  const shape = { id: "green-shape", type: "shape", shape: "rectangle", x: 50, y: 50, width: 20, height: 20, color: "#00b030", fillEnabled: true, fillOpacity: 100, strokeEnabled: false, opacity: 100 };
  const text = { id: "blue-text", type: "text", x: 75, y: 75, text: "T", fontSize: 48, color: "#1020e0", fillEnabled: true, fillOpacity: 100, opacity: 100, align: "center" };
  const cases = [
    { name: "image-only", objects: [image], hasShape: false, hasText: false },
    { name: "image-plus-shape", objects: [image, shape], hasShape: true, hasText: false },
    { name: "image-plus-text", objects: [image, text], hasShape: false, hasText: true },
    { name: "image-shape-text", objects: [image, shape, text], hasShape: true, hasText: true },
    { name: "grouped-image-shape-text", objects: [{ id: "mixed-group", type: "group", x: 50, y: 50, width: 100, height: 100, baseBounds: { x: 50, y: 50, width: 100, height: 100 }, children: [image, shape, text] }], hasShape: true, hasText: true },
  ];

  for (const item of cases) {
    await page.goto("/");
    const project = { version: 1, canvasSize: "ISO A4 Portrait", objects: item.objects };
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
      name: `${item.name}.qpm`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
    });
    await expect(page.locator('.canvas-art-object[data-object-id="red-image"] img')).toBeVisible();
    const pngExport = await exportCurrentPage(page, testInfo, "png", `${item.name}.png`);
    const png = pngExport.bytes;
    const metadata = await sharp(png).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.width).toBe(pngExport.pixelWidth);
    expect(metadata.height).toBe(pngExport.pixelHeight);
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixelAt = (xPercent, yPercent) => {
      const offset = (Math.round(info.height * yPercent / 100) * info.width + Math.round(info.width * xPercent / 100)) * info.channels;
      return [...data.subarray(offset, offset + info.channels)];
    };
    const imagePixel = pixelAt(25, 25);
    expect(imagePixel[0]).toBeGreaterThan(180);
    expect(imagePixel[1]).toBeLessThan(70);
    expect(imagePixel[3]).toBeGreaterThan(240);
    if (item.hasShape) {
      const shapePixel = pixelAt(50, 50);
      expect(shapePixel[1]).toBeGreaterThan(130);
      expect(shapePixel[0]).toBeLessThan(80);
      expect(shapePixel[3]).toBeGreaterThan(240);
    }
    if (item.hasText) {
      const hasBlueTextPixel = data.some((_, index) => {
        if (index % info.channels !== 0) return false;
        const pixelIndex = Math.floor(index / info.channels);
        const xPercent = (pixelIndex % info.width) / info.width * 100;
        const yPercent = Math.floor(pixelIndex / info.width) / info.height * 100;
        return xPercent > 71 && xPercent < 79 && yPercent > 71 && yPercent < 79
          && data[index] < 80 && data[index + 1] < 80 && data[index + 2] > 130 && data[index + 3] > 0;
      });
      expect(hasBlueTextPixel).toBe(true);
    }

    if (item.name === "image-shape-text") {
      const jpgExport = await exportCurrentPage(page, testInfo, "jpg", "mixed-document.jpg");
      const jpg = jpgExport.bytes;
      const jpgMetadata = await sharp(jpg).metadata();
      expect(jpgMetadata.format).toBe("jpeg");
      expect(jpgMetadata.width).toBe(jpgExport.pixelWidth);
      expect(jpgMetadata.height).toBe(jpgExport.pixelHeight);
    }
  }
});

test("PDF export raster preserves image, text, shape, and Group Clipping", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "PDF rendering byte verification runs in desktop Edge.");
  test.setTimeout(120_000);
  const redImage = await sharp({ create: { width: 8, height: 4, channels: 4, background: { r: 235, g: 20, b: 30, alpha: 1 } } }).png().toBuffer();
  const project = {
    version: 1,
    canvasSize: "ISO A4 Portrait",
    objects: [{
      id: "pdf-clip-group",
      type: "group",
      x: 50,
      y: 50,
      width: 100,
      height: 100,
      baseBounds: { x: 50, y: 50, width: 100, height: 100 },
      clip: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      children: [
        { id: "pdf-red-image", type: "image", src: `data:image/png;base64,${redImage.toString("base64")}`, naturalWidth: 8, naturalHeight: 4, x: 40, y: 40, width: 12, color: "#fff", opacity: 100 },
        { id: "pdf-green-shape", type: "shape", shape: "rectangle", x: 55, y: 55, width: 12, height: 12, color: "#00b030", fillEnabled: true, fillOpacity: 100, strokeEnabled: false, opacity: 100 },
        { id: "pdf-blue-text", type: "text", x: 65, y: 65, text: "T", fontSize: 48, color: "#1020e0", fillEnabled: true, fillOpacity: 100, opacity: 100, align: "center" },
      ],
    }],
  };
  await page.goto("/");
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
    name: "pdf-group-clipping.qpm",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator('.canvas-control-object[data-object-id="pdf-red-image"]')).toBeVisible();
  const decoded = await exportPdf(page, testInfo, "group-clipping-mixed-poster.pdf");
  const { data, info } = decoded;
  const pixelAt = (xPercent, yPercent) => {
    const offset = (Math.round(info.height * yPercent / 100) * info.width + Math.round(info.width * xPercent / 100)) * info.channels;
    return [...data.subarray(offset, offset + info.channels)];
  };
  const imagePixel = pixelAt(40, 40);
  expect(imagePixel[0]).toBeGreaterThan(150);
  expect(imagePixel[0]).toBeGreaterThan(imagePixel[1] * 1.5);
  const shapePixel = pixelAt(55, 55);
  expect(shapePixel[1]).toBeGreaterThan(130);
  expect(shapePixel[1]).toBeGreaterThan(shapePixel[0] * 1.5);
  let blueTextPixelFound = false;
  for (let y = Math.round(info.height * 0.60); y < Math.round(info.height * 0.72); y += 1) {
    for (let x = Math.round(info.width * 0.60); x < Math.round(info.width * 0.72); x += 1) {
      const offset = (y * info.width + x) * info.channels;
      if (data[offset] < 100 && data[offset + 1] < 110 && data[offset + 2] > 130) blueTextPixelFound = true;
    }
  }
  expect(blueTextPixelFound).toBe(true);
  const outsideClip = pixelAt(15, 50);
  expect(outsideClip[0]).toBeGreaterThan(245);
  expect(outsideClip[1]).toBeGreaterThan(245);
  expect(outsideClip[2]).toBeGreaterThan(245);
});
