import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const imagePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=",
  "base64",
);
const pixelFile = { name: "pixel.png", mimeType: "image/png", buffer: imagePng };

async function openEditor(page, errors) {
  if (errors) page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  await expect(page.locator(".poster-canvas")).toBeVisible();
  const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
  if (await pageSetup.isVisible()) await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function openMenu(page, menuId) {
  const menu = page.locator(`#${menuId}`);
  if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
  return menu;
}

async function insertImage(page) {
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(pixelFile);
  const imageObject = page.locator('.canvas-art-object[data-object-id^="image-"]');
  await expect(imageObject).toBeVisible();
  await expect.poll(() => imageObject.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);
  return imageObject;
}

async function expectBlobImage(imageObject) {
  const src = await imageObject.locator("img").first().getAttribute("src");
  expect(src).toMatch(/^blob:/);
}

async function saveQpm(page, filePath) {
  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  await download.saveAs(filePath);
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function loadQpm(page, filePath) {
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(filePath);
}

test.describe("Phase A image asset store", () => {
  test("inserted image renders from a blob asset and clipboard paste restores it", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    const imageObject = await insertImage(page);
    await expectBlobImage(imageObject);

    const editMenu = await openMenu(page, "editor-menu-edit");
    await editMenu.getByRole("button", { name: "Copy", exact: true }).click();
    const menuAfterCopy = await openMenu(page, "editor-menu-edit");
    await menuAfterCopy.getByRole("button", { name: "Delete Selected", exact: true }).click();
    await expect(imageObject).toHaveCount(0);
    const menuAfterDelete = await openMenu(page, "editor-menu-edit");
    await menuAfterDelete.getByRole("button", { name: "Paste", exact: true }).click();
    const pastedImage = page.locator('.canvas-art-object img.canvas-image').first();
    await expect(pastedImage).toBeVisible();
    await expect.poll(() => pastedImage.evaluate((image) => image.naturalWidth)).toBe(1);
    expect(await pastedImage.getAttribute("src")).toMatch(/^blob:/);
    expect(errors).toEqual([]);
  });

  test("background upload renders from a blob asset", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await page.locator('input[type="file"][accept="image/*"]').nth(1).setInputFiles(pixelFile);
    const background = page.locator(".poster-background-image");
    await expect(background).toBeVisible();
    await expect.poll(() => background.evaluate((image) => image.naturalWidth)).toBe(1);
    expect(await background.getAttribute("src")).toMatch(/^blob:/);
    expect(errors).toEqual([]);
  });

  test("crop dialog opens the blob asset and applies", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    const imageObject = await insertImage(page);
    const editMenu = await openMenu(page, "editor-menu-edit");
    await editMenu.getByRole("button", { name: "Crop Image", exact: true }).click();
    const dialog = page.locator(".crop-dialog");
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.locator(".crop-source-image").evaluate((image) => image.naturalWidth)).toBe(1);
    await dialog.getByRole("button", { name: "Apply crop", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(imageObject).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("background remover apply stores the edited PNG as a blob asset", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    await insertImage(page);
    const editMenu = await openMenu(page, "editor-menu-edit");
    await editMenu.getByRole("button", { name: "Edit Image / Background Remover", exact: true }).click();
    const applyButton = page.locator(".background-remover-apply");
    await expect(applyButton).toBeVisible();
    await expect(applyButton).toBeEnabled({ timeout: 30_000 });
    await applyButton.click();
    await expect(applyButton).toHaveCount(0, { timeout: 30_000 });
    const imageObject = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(imageObject).toBeVisible();
    await expect.poll(() => imageObject.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);
    await expectBlobImage(imageObject.first());
    expect(errors).toEqual([]);
  });

  test("named library save and reopen restores the image asset", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    page.on("dialog", (dialog) => dialog.accept());
    await openEditor(page, errors);
    await insertImage(page);

    const fileMenu = await openMenu(page, "editor-menu-project");
    await fileMenu.getByRole("button", { name: "Save to Browser Library", exact: true }).click();
    const projectDialog = page.getByRole("dialog", { name: "Save & manage projects" });
    await expect(projectDialog).toBeVisible();
    await page.locator("#project-name").fill("Phase A Asset Library");
    await projectDialog.getByRole("button", { name: "Save project", exact: true }).click();
    const savedCard = page.locator(".project-card").filter({ hasText: "Phase A Asset Library" });
    await expect(savedCard).toBeVisible();
    await projectDialog.getByRole("button", { name: "Done", exact: true }).click();

    const editMenu = await openMenu(page, "editor-menu-edit");
    await editMenu.getByRole("button", { name: "Delete Selected", exact: true }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0);

    const reopenMenu = await openMenu(page, "editor-menu-project");
    await reopenMenu.getByRole("button", { name: "My Projects", exact: true }).click();
    const reopenCard = page.locator(".project-card").filter({ hasText: "Phase A Asset Library" });
    await expect(reopenCard).toBeVisible();
    await reopenCard.getByRole("button", { name: "Open", exact: true }).click();
    const restored = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(restored).toBeVisible();
    await expect.poll(() => restored.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);
    await expectBlobImage(restored.first());
    expect(errors).toEqual([]);
  });

  test("QPM save embeds data URLs with deduped current page and reopening restores assets, legacy duplicated pages and text image fills included", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    page.on("dialog", (dialog) => dialog.accept());
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);

    const imageObject = await insertImage(page);
    await page.locator('input[type="file"][accept="image/*"]').nth(1).setInputFiles(pixelFile);
    await expect(page.locator(".poster-background-image")).toBeVisible();

    const savedPath = testInfo.outputPath("phasea-assets.qpm");
    const wrapper = await saveQpm(page, savedPath);
    expect(wrapper.format).toBe("qadri-poster-maker-project");
    const savedProject = wrapper.project;
    const savedImage = savedProject.objects.find((object) => object.type === "image");
    expect(savedImage?.src).toMatch(/^data:image\/png;base64,/);
    expect(savedProject.backgroundImage).toMatch(/^data:image\/png;base64,/);
    const currentPage = savedProject.pages.find((pageEntry) => String(pageEntry.id) === String(savedProject.currentPageId));
    expect(currentPage?.objects).toEqual([]);

    const deleteMenu = await openMenu(page, "editor-menu-edit");
    await deleteMenu.getByRole("button", { name: "Delete Selected", exact: true }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0);
    await loadQpm(page, savedPath);
    const restored = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(restored).toBeVisible();
    await expect.poll(() => restored.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);
    await expectBlobImage(restored.first());
    await expect(page.locator(".poster-background-image")).toBeVisible();

    const legacyProject = structuredClone(savedProject);
    legacyProject.pages = legacyProject.pages.map((pageEntry) => (
      String(pageEntry.id) === String(legacyProject.currentPageId)
        ? { ...pageEntry, objects: structuredClone(legacyProject.objects) }
        : pageEntry
    ));
    const legacyPath = testInfo.outputPath("phasea-assets-legacy.qpm");
    await fs.writeFile(legacyPath, JSON.stringify({ format: "qadri-poster-maker-project", formatVersion: 1, project: legacyProject }));
    await loadQpm(page, legacyPath);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
    await expect.poll(() => page.locator('.canvas-art-object[data-object-id^="image-"] img').first().evaluate((image) => image.naturalWidth)).toBe(1);

    const addMenu = await openMenu(page, "editor-menu-add");
    await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="text-"]')).toBeVisible();
    const textSavePath = testInfo.outputPath("phasea-text-source.qpm");
    const textWrapper = await saveQpm(page, textSavePath);
    const textProject = textWrapper.project;
    const textObject = textProject.objects.find((object) => object.type === "text");
    expect(textObject).toBeTruthy();
    textObject.fillMode = "image";
    textObject.imageFillSrc = `data:image/png;base64,${imagePng.toString("base64")}`;
    if (Array.isArray(textProject.pages)) {
      textProject.pages = textProject.pages.map((pageEntry) => (
        String(pageEntry.id) === String(textProject.currentPageId)
          ? { ...pageEntry, objects: structuredClone(textProject.objects) }
          : pageEntry
      ));
    }
    const textFillPath = path.join(path.dirname(textSavePath), "phasea-text-fill.qpm");
    await fs.writeFile(textFillPath, JSON.stringify({ format: "qadri-poster-maker-project", formatVersion: 1, project: textProject }));
    await loadQpm(page, textFillPath);
    const fillLayer = page.locator('.canvas-art-object[data-object-id^="text-"] .canvas-text-fill').first();
    await expect(fillLayer).toBeVisible();
    await expect.poll(() => fillLayer.evaluate((element) => element.style.backgroundImage)).toContain("blob:");
    expect(errors).toEqual([]);
  });

  test("raster over 5MP switches editor display to the working proxy while QPM save keeps the original bytes", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(180_000);
    const errors = [];
    page.on("dialog", (dialog) => dialog.accept());
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);

    const width = 2600;
    const height = 2000;
    const buffer = Buffer.alloc(54 + width * 3 * height);
    buffer.write("BM", 0, "ascii");
    buffer.writeUInt32LE(buffer.length, 2);
    buffer.writeUInt32LE(54, 10);
    buffer.writeUInt32LE(40, 14);
    buffer.writeInt32LE(width, 18);
    buffer.writeInt32LE(height, 22);
    buffer.writeUInt16LE(1, 26);
    buffer.writeUInt16LE(24, 28);
    buffer.fill(0x40, 54);

    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "large.bmp", mimeType: "image/bmp", buffer });
    const imageObject = page.locator('.canvas-art-object[data-object-id^="image-"]');
    const img = imageObject.locator("img").first();
    await expect(imageObject).toBeVisible();
    await expect.poll(() => img.evaluate((image) => image.naturalWidth), { timeout: 30_000 }).toBe(width);

    const proxyWidth = Math.floor(width * Math.sqrt(5_000_000 / (width * height)));
    const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true }).first();
    for (let index = 0; index < 12; index += 1) await zoomIn.click();
    await expect.poll(() => img.evaluate((image) => image.naturalWidth), { timeout: 60_000 }).toBe(proxyWidth);
    expect(await img.getAttribute("src")).toMatch(/^blob:/);

    const savedPath = testInfo.outputPath("phaseb-proxy-original.qpm");
    const wrapper = await saveQpm(page, savedPath);
    const savedImage = wrapper.project.objects.find((object) => object.type === "image");
    expect(savedImage?.src).toMatch(/^data:image\/bmp;base64,/);
    const decoded = Buffer.from(savedImage.src.split(",")[1], "base64");
    expect(decoded.length).toBe(buffer.length);
    expect(decoded.readInt32LE(18)).toBe(width);
    expect(decoded.readInt32LE(22)).toBe(height);
    expect(errors).toEqual([]);
  });

  test("SVG image renders from the original vector source without a proxy", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    const errors = [];
    await openEditor(page, errors);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#336699"/></svg>';
    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "shape.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
    const imageObject = page.locator('.canvas-art-object[data-object-id^="image-"]');
    const img = imageObject.locator("img").first();
    await expect(imageObject).toBeVisible();
    await expect.poll(() => img.evaluate((image) => image.naturalWidth), { timeout: 15_000 }).toBe(640);
    const srcBefore = await img.getAttribute("src");
    expect(srcBefore).toMatch(/^blob:/);
    await page.waitForTimeout(1500);
    await expect.poll(() => img.evaluate((image) => image.naturalWidth)).toBe(640);
    expect(await img.getAttribute("src")).toBe(srcBefore);
    expect(errors).toEqual([]);
  });
});
