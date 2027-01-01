import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function importProject(page, project, name) {
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
    name,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
}

async function downloadPng(page, testInfo, name, dpi = "300") {
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  if (!(await dialog.isVisible())) await page.locator('.editor-command-bar button[title="Export poster"]').click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "PNG", exact: true }).click();
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill(dpi);
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PNG", exact: true }).click();
  const download = await downloadPromise;
  const filePath = testInfo.outputPath(name);
  await download.saveAs(filePath);
  return { filePath, dialog };
}

async function decodeImage(filePath) {
  return sharp(filePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

function sample(data, info, xFraction, yFraction) {
  const x = Math.min(info.width - 1, Math.floor(info.width * xFraction));
  const y = Math.min(info.height - 1, Math.floor(info.height * yFraction));
  const offset = (y * info.width + x) * info.channels;
  return Array.from(data.subarray(offset, offset + 4));
}

test("A4 image frame stays aligned in export preview and downloaded PNG across editor zoom", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Full-size composition verification runs in desktop Edge.");
  test.setTimeout(120_000);
  await openEditor(page);
  const source = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="226"><rect width="160" height="226" fill="#1263b5"/><circle cx="80" cy="113" r="24" fill="#ffe22b"/><rect x="8" y="8" width="12" height="210" fill="#18a34a"/><rect x="140" y="8" width="12" height="210" fill="#d02040"/></svg>');
  const project = {
    version: 1,
    canvasSize: "ISO A4 Portrait",
    objects: [
      { id: "red-page", type: "shape", shape: "rectangle", x: 50, y: 50, width: 100, height: 100, color: "#d00000", fillEnabled: true, fillOpacity: 100, strokeEnabled: false, opacity: 100 },
      { id: "photo-frame", type: "image", src: `data:image/svg+xml;base64,${source.toString("base64")}`, naturalWidth: 160, naturalHeight: 226, x: 50, y: 50, width: 94, height: 94, opacity: 100 },
    ],
  };
  await importProject(page, project, "a4-photo-frame.qpm");
  await expect(page.locator('.canvas-art-object[data-object-id="photo-frame"] img.canvas-image')).toBeVisible();

  const downloaded = [];
  for (const zoomInClicks of [0, 3]) {
    for (let click = 0; click < zoomInClicks; click += 1) {
      await page.locator('.editor-command-bar button[title="Zoom in"]').click();
    }
    const { filePath, dialog } = await downloadPng(page, testInfo, `a4-photo-frame-${zoomInClicks}.png`, "300");
    const previewDataUrl = await dialog.locator(".export-preview-image").getAttribute("src");
    expect(previewDataUrl).toMatch(/^data:image\/png;base64,/);
    const preview = await sharp(Buffer.from(previewDataUrl.split(",")[1], "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const output = await decodeImage(filePath);
    expect(output.info.width).toBe(2481);
    expect(output.info.height).toBe(3509);
    expect(sample(output.data, output.info, 0.01, 0.5)[0]).toBeGreaterThan(150);
    expect(sample(output.data, output.info, 0.04, 0.5)[2]).toBeGreaterThan(100);
    expect(sample(output.data, output.info, 0.5, 0.01)[0]).toBeGreaterThan(150);
    expect(sample(output.data, output.info, 0.5, 0.04)[2]).toBeGreaterThan(100);
    expect(sample(output.data, output.info, 0.5, 0.5)[0]).toBeGreaterThan(200);
    expect(sample(output.data, output.info, 0.5, 0.5)[1]).toBeGreaterThan(170);
    const previewBytes = Buffer.from(previewDataUrl.split(",")[1], "base64");
    const reducedOutput = await sharp(filePath).resize(preview.info.width, preview.info.height, { fit: "fill" }).png().toBuffer();
    const previewDecoded = await sharp(previewBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const reducedDecoded = await sharp(reducedOutput).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let mismatch = 0;
    for (let index = 0; index < previewDecoded.data.length; index += 4) {
      const channelsDiffer = [0, 1, 2].some((channel) => Math.abs(previewDecoded.data[index + channel] - reducedDecoded.data[index + channel]) > 20);
      if (channelsDiffer) mismatch += 1;
    }
    expect(mismatch).toBeLessThan(preview.info.width * preview.info.height * 0.03);
    downloaded.push(await fs.readFile(filePath));
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  expect(downloaded[0].equals(downloaded[1])).toBe(true);
});

test("uncropped image export preserves source proportions inside a differently shaped frame", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Image aspect-ratio verification runs in desktop Edge.");
  test.setTimeout(120_000);
  await openEditor(page);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="226"><rect width="160" height="226" fill="#1263b5"/></svg>';
  const sourceAspectRatio = 160 / 226;
  await importProject(page, {
    version: 1,
    canvasSize: "ISO A4 Portrait",
    objects: [{
      id: "portrait-photo-in-wide-frame",
      type: "image",
      src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
      naturalWidth: 160,
      naturalHeight: 226,
      x: 50,
      y: 50,
      width: 70,
      height: 22,
      opacity: 100,
    }],
  }, "portrait-photo-in-wide-frame.qpm");
  await expect(page.locator('.canvas-art-object[data-object-id="portrait-photo-in-wide-frame"] img.canvas-image')).toBeVisible();
  const { filePath, dialog } = await downloadPng(page, testInfo, "portrait-photo-contained.png", "300");
  const { data, info } = await decodeImage(filePath);
  let left = info.width;
  let right = -1;
  let top = info.height;
  let bottom = -1;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      if (data[offset] < 70 && data[offset + 1] > 60 && data[offset + 2] > 140 && data[offset + 3] > 240) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  expect(right).toBeGreaterThan(left);
  expect(bottom).toBeGreaterThan(top);
  expect((right - left + 1) / (bottom - top + 1)).toBeCloseTo(sourceAspectRatio, 2);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("cropped grouped image export keeps the saved frame on portrait and landscape pages", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Grouped/cropped byte verification runs in desktop Edge.");
  test.setTimeout(120_000);
  await openEditor(page);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><rect width="160" height="100" fill="#2665b4"/><rect x="0" y="35" width="160" height="30" fill="#f0d020"/><circle cx="80" cy="50" r="18" fill="#188844"/></svg>';
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const cases = [
    { name: "portrait", canvasSize: "ISO A4 Portrait", width: 82, height: 80, crop: { x: 0.05, y: 0.25, width: 0.9, height: 0.5 } },
    { name: "landscape", canvasSize: "ISO A4 Landscape", width: 84, height: 82, crop: { x: 0.05, y: 0.25, width: 0.9, height: 0.5 } },
  ];
  for (const item of cases) {
    if (item.canvasSize === "ISO A4 Landscape") {
      page.once("dialog", (dialog) => dialog.accept());
    }
    await importProject(page, {
      version: 1,
      canvasSize: item.canvasSize,
      objects: [{
        id: "cropped-image-group",
        type: "group",
        x: 50,
        y: 50,
        width: 100,
        height: 100,
        baseBounds: { x: 50, y: 50, width: 100, height: 100 },
        children: [{ id: "cropped-photo", type: "image", src, naturalWidth: 160, naturalHeight: 100, x: 50, y: 50, width: item.width, height: item.height, crop: item.crop, opacity: 100 }],
      }],
    }, `grouped-crop-${item.name}.qpm`);
    await expect(page.getByLabel("Page size preset")).toHaveValue(item.canvasSize);
    await expect(page.locator('.canvas-control-object[data-object-id="cropped-photo"]')).toBeVisible();
    const { filePath } = await downloadPng(page, testInfo, `grouped-crop-${item.name}.png`, "300");
    const output = await decodeImage(filePath);
    expect(output.info.width).toBe(item.name === "portrait" ? 2481 : 3509);
    expect(output.info.height).toBe(item.name === "portrait" ? 3509 : 2481);
    expect(sample(output.data, output.info, 0.5, 0.5)[1]).toBeGreaterThan(100);
    await page.getByRole("dialog", { name: "Export poster" }).getByRole("button", { name: "Cancel", exact: true }).click();
  }
});

test("A4 tiled PNG downloads retain exact dimensions and DPI at 600, 900, and 1000", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "High-DPI file verification runs in desktop Edge.");
  test.setTimeout(240_000);
  await openEditor(page);
  const source = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="226"><rect width="160" height="226" fill="#1263b5"/><circle cx="80" cy="113" r="24" fill="#ffe22b"/><rect x="8" y="8" width="12" height="210" fill="#18a34a"/><rect x="140" y="8" width="12" height="210" fill="#d02040"/></svg>');
  await importProject(page, {
    version: 1,
    canvasSize: "ISO A4 Portrait",
    objects: [
      { id: "red-page", type: "shape", shape: "rectangle", x: 50, y: 50, width: 100, height: 100, color: "#d00000", fillEnabled: true, fillOpacity: 100, strokeEnabled: false, opacity: 100 },
      { id: "photo-frame", type: "image", src: `data:image/svg+xml;base64,${source.toString("base64")}`, naturalWidth: 160, naturalHeight: 226, x: 50, y: 50, width: 94, height: 94, opacity: 100 },
    ],
  }, "a4-highdpi-fidelity.qpm");

  for (const dpi of [600, 900, 1000]) {
    const { filePath, dialog } = await downloadPng(page, testInfo, `a4-artwork-${dpi}dpi.png`, String(dpi));
    const summary = await dialog.locator(".export-preview-heading span").innerText();
    const match = summary.match(/(\d+)\s×\s(\d+) px/);
    expect(match, `Export preview should show calculated dimensions at ${dpi} DPI`).not.toBeNull();
    const expectedWidth = Number(match[1]);
    const expectedHeight = Number(match[2]);
    const image = sharp(filePath);
    const metadata = await image.metadata();
    await image.stats();
    expect(metadata.format).toBe("png");
    expect(metadata.width).toBe(expectedWidth);
    expect(metadata.height).toBe(expectedHeight);
    expect(metadata.density).toBeCloseTo(dpi, 0);
    expect(metadata.channels).toBe(4);
    console.log("Verified A4 PNG at", dpi, "DPI:", metadata.width, "x", metadata.height, "density", metadata.density);
    const border = await sharp(filePath).extract({ left: Math.round(expectedWidth * 0.01), top: Math.round(expectedHeight / 2), width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    const imageArea = await sharp(filePath).extract({ left: Math.round(expectedWidth * 0.04), top: Math.round(expectedHeight / 2), width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    expect(border[0]).toBeGreaterThan(150);
    expect(imageArea[2]).toBeGreaterThan(100);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
});

test("desktop export settings and custom DPI remain reachable at laptop and desktop sizes", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-edge", "Desktop scrolling check runs in desktop Edge.");
  await openEditor(page);
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport);
    await page.locator('.editor-command-bar button[title="Export poster"]').click();
    const dialog = page.getByRole("dialog", { name: "Export poster" });
    await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
    await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
    await dialog.locator(".export-advanced summary").click();
    const panel = dialog.getByRole("complementary", { name: "Export settings" });
    const dpi = dialog.getByRole("spinbutton", { name: "Export resolution DPI" });
    await expect(panel).toBeVisible();
    await expect(dialog.getByLabel("Dimension units")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Unlock aspect ratio" })).toBeVisible();
    await expect(dialog.getByRole("spinbutton", { name: "Export scale percentage" })).toBeVisible();
    await dpi.scrollIntoViewIfNeeded();
    await expect(dpi).toBeVisible();
    const scroll = await panel.evaluate((element) => ({ top: element.scrollTop, max: element.scrollHeight - element.clientHeight }));
    if (viewport.height === 768) {
      expect(scroll.max).toBeGreaterThan(0);
      await panel.evaluate((element) => { element.scrollTop = 0; });
      const bounds = await panel.boundingBox();
      await page.mouse.move(bounds.x + 18, bounds.y + bounds.height / 2);
      await page.mouse.wheel(0, 350);
      await expect.poll(() => panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    }
    const width = Number(await dialog.getByRole("textbox", { name: "Export width" }).inputValue());
    const height = Number(await dialog.getByRole("textbox", { name: "Export height" }).inputValue());
    for (const resolution of [72, 150, 300, 600, 900, 1000, 1200, 2400]) {
      await dpi.fill(String(resolution));
      await expect(dpi).toHaveValue(String(resolution));
      const summary = dialog.locator(".export-preview-heading span");
      if (resolution === 2400) {
        await expect(panel.getByText(/^Requested output/)).toBeVisible();
      } else {
        await expect(summary).toContainText(`${Math.round(width * resolution)} × ${Math.round(height * resolution)} px`);
      }
    }
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
});

test("mobile CMYK profile import through Page Setup is available for JPEG export", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile CMYK workflow runs in mobile Edge emulation.");
  const profilePath = process.env.QPM_TEST_CMYK_PROFILE;
  test.skip(!profilePath, "Set QPM_TEST_CMYK_PROFILE to a real CMYK ICC profile for this end-to-end check.");
  test.setTimeout(120_000);
  await openEditor(page);
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  const fileMenu = page.locator("#editor-menu-project");
  await fileMenu.locator("summary").click();
  await fileMenu.getByRole("button", { name: "Export PNG", exact: true }).click();
  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByLabel("CMYK output ICC profile")).toBeEnabled();
  await expect(dialog.getByLabel("CMYK output ICC profile").locator("option", { hasText: "built-in default" })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await fileMenu.locator("summary").click();
  await fileMenu.getByRole("button", { name: "Document Properties / Page Setup", exact: true }).click();
  const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
  await expect(pageSetup).toBeVisible();
  page.once("dialog", (browserDialog) => browserDialog.accept());
  await pageSetup.locator("#document-color-mode").selectOption("cmyk");
  await page.locator('input[aria-label="Import CMYK ICC profile"]').setInputFiles(profilePath);
  const expectedProfileId = createHash("sha256").update(await fs.readFile(profilePath)).digest("hex");
  await expect(pageSetup.locator("#cmyk-icc-profile")).toHaveValue(expectedProfileId);
  await expect(page.locator(".page-setup-color-status")).not.toContainText("ICC profile import failed");
  await expect(pageSetup.locator("#cmyk-icc-profile").locator("option", { hasText: "built-in default" })).toHaveCount(1);
  await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();
  await fileMenu.locator("summary").click();
  await fileMenu.getByRole("button", { name: "Export PNG", exact: true }).click();
  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
  await expect(dialog.getByLabel("CMYK output ICC profile")).toBeEnabled();
  await expect(dialog.getByLabel("CMYK output ICC profile")).toHaveValue(expectedProfileId);
  await expect(dialog.getByRole("button", { name: "Export JPG", exact: true })).toBeEnabled();
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("72");
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const download = await downloadPromise;
  const path = testInfo.outputPath("mobile-cmyk-72dpi.jpg");
  await download.saveAs(path);
  const bytes = await fs.readFile(path);
  const decoded = await sharp(bytes).metadata();
  expect(decoded.format).toBe("jpeg");
  expect(decoded.space).toBe("cmyk");
  expect(decoded.channels).toBe(4);
  expect(decoded.width).toBeGreaterThan(500);
  expect(decoded.height).toBeGreaterThan(800);
  expect(decoded.density).toBeCloseTo(72, 0);
});
