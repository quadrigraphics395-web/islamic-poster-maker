import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

const imagePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=",
  "base64",
);
const pixelFile = { name: "pixel.png", mimeType: "image/png", buffer: imagePng };
const LEGACY_RECOVERY_KEY = "qadri-poster-maker.recovery.v1";
const PROJECTS_KEY = "qadri-islamic-poster-projects";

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

async function insertPixel(page) {
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(pixelFile);
  const imageObject = page.locator('.canvas-art-object[data-object-id^="image-"]');
  await expect(imageObject.first()).toBeVisible();
  await expect.poll(() => imageObject.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);
  return imageObject;
}

function makeBmp(width, height, fillByte = 0x40) {
  const buffer = Buffer.alloc(54 + width * 3 * height);
  buffer.write("BM", 0, "ascii");
  buffer.writeUInt32LE(buffer.length, 2);
  buffer.writeUInt32LE(54, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18);
  buffer.writeInt32LE(height, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(24, 28);
  buffer.fill(fillByte, 54);
  return buffer;
}

async function readImageDatabaseCounts(page) {
  return page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("qadri-image-assets");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const getAll = (storeName) => new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const assets = await getAll("assets");
    const aliases = await getAll("aliases");
    const recoveryRows = await getAll("recovery");
    return {
      assetCount: assets.length,
      assetBytes: assets.reduce((total, record) => total + (record.blob?.size ?? record.size ?? 0), 0),
      aliasCount: aliases.length,
      recovery: recoveryRows[0]?.record ?? null,
    };
  });
}

async function waitForRecoveryRecord(page, timeout = 60_000) {
  await expect
    .poll(async () => {
      const counts = await readImageDatabaseCounts(page);
      return counts.recovery !== null
        && counts.assetCount > 0
        && JSON.stringify(counts.recovery.project).includes("asset:");
    }, { timeout })
    .toBe(true);
  return readImageDatabaseCounts(page);
}

test.describe("Phase C persistent image storage", () => {
  test("large image automatic recovery survives reload through IndexedDB", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(180_000);
    const errors = [];
    let acceptRecovery = true;
    page.on("dialog", async (dialog) => {
      if (dialog.message().includes("locally recovered poster")) {
        if (acceptRecovery) await dialog.accept();
        else await dialog.dismiss();
      } else {
        await dialog.accept();
      }
    });
    await openEditor(page, errors);

    const width = 2600;
    const height = 2000;
    const buffer = makeBmp(width, height);
    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "large-recovery.bmp", mimeType: "image/bmp", buffer });
    const imageObject = page.locator('.canvas-art-object[data-object-id^="image-"]');
    const img = imageObject.locator("img").first();
    await expect(imageObject).toBeVisible();
    await expect.poll(() => img.evaluate((image) => image.naturalWidth), { timeout: 30_000 }).toBeGreaterThan(2000);

    const persisted = await waitForRecoveryRecord(page);
    expect(persisted.assetBytes).toBe(buffer.length);
    expect(persisted.recovery.project.objects.some((object) => String(object.src).startsWith("asset:"))).toBe(true);
    expect(JSON.stringify(persisted.recovery.project)).not.toContain("data:image/");
    const legacy = await page.evaluate((key) => window.localStorage.getItem(key), LEGACY_RECOVERY_KEY);
    expect(legacy).toBeNull();

    await page.reload();
    await expect(page.locator(".poster-canvas")).toBeVisible();
    const restored = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(restored).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(() => restored.locator("img").first().evaluate((image) => image.naturalWidth), { timeout: 60_000 })
      .toBeGreaterThan(400);
    expect(errors).toEqual([]);
  });

  test("library saves ref-form projects, dedupes duplicate uploads in IndexedDB, and reopens after reload", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(120_000);
    const errors = [];
    let acceptRecovery = true;
    page.on("dialog", async (dialog) => {
      if (dialog.message().includes("locally recovered poster")) {
        if (acceptRecovery) await dialog.accept();
        else await dialog.dismiss();
      } else {
        await dialog.accept();
      }
    });
    await openEditor(page, errors);
    await insertPixel(page);
    await page.locator('input[type="file"][accept="image/*"]').nth(1).setInputFiles({ ...pixelFile, name: "pixel-copy.png" });
    await expect(page.locator(".poster-background-image")).toBeVisible();
    await expect.poll(() => page.locator(".poster-background-image").evaluate((image) => image.naturalWidth)).toBe(1);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(1);

    const fileMenu = await openMenu(page, "editor-menu-project");
    await fileMenu.getByRole("button", { name: "Save to Browser Library", exact: true }).click();
    const projectDialog = page.getByRole("dialog", { name: "Save & manage projects" });
    await expect(projectDialog).toBeVisible();
    await page.locator("#project-name").fill("Phase C Library");
    await projectDialog.getByRole("button", { name: "Save project", exact: true }).click();
    await expect(page.locator(".project-card").filter({ hasText: "Phase C Library" })).toBeVisible();
    await projectDialog.getByRole("button", { name: "Done", exact: true }).click();

    const saved = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "[]"), PROJECTS_KEY);
    const record = saved.find((item) => item.name === "Phase C Library");
    expect(record).toBeTruthy();
    const imageObjects = record.project.objects.filter((object) => object.type === "image");
    expect(imageObjects).toHaveLength(1);
    expect(imageObjects[0].src).toMatch(/^asset:/);
    expect(record.project.backgroundImage).toMatch(/^asset:/);
    expect(record.project.backgroundImage).not.toBe(imageObjects[0].src);
    expect(JSON.stringify(record.project)).not.toContain("data:image/");

    await expect.poll(async () => (await readImageDatabaseCounts(page)).assetCount).toBe(1);
    const counts = await readImageDatabaseCounts(page);
    expect(counts.aliasCount).toBe(1);
    expect(counts.assetBytes).toBe(imagePng.length);

    acceptRecovery = false;
    await page.reload();
    await expect(page.locator(".poster-canvas")).toBeVisible();
    const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
    if (await pageSetup.isVisible()) await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0, { timeout: 20_000 });

    const reopenMenu = await openMenu(page, "editor-menu-project");
    await reopenMenu.getByRole("button", { name: "My Projects", exact: true }).click();
    const reopenCard = page.locator(".project-card").filter({ hasText: "Phase C Library" });
    await expect(reopenCard).toBeVisible();
    await reopenCard.getByRole("button", { name: "Open", exact: true }).click();
    const restored = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(restored).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => restored.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);
    await expect(page.locator(".poster-background-image")).toBeVisible();
    await expect.poll(() => page.locator(".poster-background-image").evaluate((image) => image.naturalWidth)).toBe(1);
    expect(errors).toEqual([]);
  });

  test("legacy localStorage recovery migrates to IndexedDB, clears the legacy key, and restores after reload", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(120_000);
    const errors = [];
    page.on("dialog", async (dialog) => { await dialog.accept(); });
    await openEditor(page, errors);
    await insertPixel(page);
    await waitForRecoveryRecord(page);

    await page.evaluate(async (legacyKey) => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open("qadri-image-assets");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const getAll = (storeName) => new Promise((resolve, reject) => {
        const request = database.transaction(storeName, "readonly").objectStore(storeName).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const recoveryRows = await getAll("recovery");
      const assetRows = await getAll("assets");
      const blobById = new Map(assetRows.map((record) => [record.id, record.blob]));
      const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      const project = structuredClone(recoveryRows[0].record.project);
      const visit = (list) => {
        for (const object of list ?? []) {
          if (object.children) visit(object.children);
        }
      };
      visit(project.objects);
      const replaceRefs = async () => {
        const lists = [project.objects, ...(project.pages ?? []).map((pageEntry) => pageEntry.objects)];
        for (const list of lists) {
          for (const object of list ?? []) {
            if (typeof object.src === "string" && object.src.startsWith("asset:")) {
              object.src = await blobToDataUrl(blobById.get(object.src.slice("asset:".length)));
            }
            if (typeof object.imageFillSrc === "string" && object.imageFillSrc.startsWith("asset:")) {
              object.imageFillSrc = await blobToDataUrl(blobById.get(object.imageFillSrc.slice("asset:".length)));
            }
          }
        }
        if (typeof project.backgroundImage === "string" && project.backgroundImage.startsWith("asset:")) {
          project.backgroundImage = await blobToDataUrl(blobById.get(project.backgroundImage.slice("asset:".length)));
        }
      };
      await replaceRefs();
      window.localStorage.setItem(legacyKey, JSON.stringify({
        version: 1,
        updatedAt: Date.now(),
        fileHandleKey: null,
        project,
      }));
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(["assets", "aliases", "recovery"], "readwrite");
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        for (const storeName of ["assets", "aliases", "recovery"]) transaction.objectStore(storeName).clear();
      });
    }, LEGACY_RECOVERY_KEY);

    await page.reload();
    await expect(page.locator(".poster-canvas")).toBeVisible();
    const restored = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(restored).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => restored.locator("img").first().evaluate((image) => image.naturalWidth), { timeout: 60_000 }).toBe(1);
    await expect
      .poll(() => page.evaluate((key) => window.localStorage.getItem(key), LEGACY_RECOVERY_KEY), { timeout: 30_000 })
      .toBeNull();
    const persisted = await readImageDatabaseCounts(page);
    expect(persisted.recovery).toBeTruthy();
    expect(persisted.assetCount).toBe(1);
    expect(errors).toEqual([]);
  });

  test("streaming QPM download fallback embeds originals and reopens after reload; legacy duplicated QPM opens", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop only.");
    test.setTimeout(120_000);
    const errors = [];
    let acceptRecovery = true;
    page.on("dialog", async (dialog) => {
      if (dialog.message().includes("locally recovered poster")) {
        if (acceptRecovery) await dialog.accept();
        else await dialog.dismiss();
      } else {
        await dialog.accept();
      }
    });
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page, errors);
    await insertPixel(page);

    const savedPath = testInfo.outputPath("phasec-streaming.qpm");
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    await download.saveAs(savedPath);
    const wrapper = JSON.parse(await fs.readFile(savedPath, "utf8"));
    expect(wrapper.format).toBe("qadri-poster-maker-project");
    expect(wrapper.formatVersion).toBe(1);
    const savedImage = wrapper.project.objects.find((object) => object.type === "image");
    expect(savedImage?.src).toBe(`data:image/png;base64,${imagePng.toString("base64")}`);
    const currentPage = wrapper.project.pages.find((entry) => String(entry.id) === String(wrapper.project.currentPageId));
    expect(currentPage?.objects).toEqual([]);

    acceptRecovery = false;
    await page.reload();
    await expect(page.locator(".poster-canvas")).toBeVisible();
    const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
    if (await pageSetup.isVisible()) await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0, { timeout: 20_000 });

    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(savedPath);
    const restored = page.locator('.canvas-art-object[data-object-id^="image-"]');
    await expect(restored).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => restored.locator("img").first().evaluate((image) => image.naturalWidth)).toBe(1);

    const legacyProject = structuredClone(wrapper.project);
    legacyProject.pages = legacyProject.pages.map((entry) => (
      String(entry.id) === String(legacyProject.currentPageId)
        ? { ...entry, objects: structuredClone(legacyProject.objects) }
        : entry
    ));
    const legacyPath = testInfo.outputPath("phasec-legacy-duplicated.qpm");
    await fs.writeFile(legacyPath, JSON.stringify({ format: "qadri-poster-maker-project", formatVersion: 1, project: legacyProject }, null, 2));
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(legacyPath);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
    await expect.poll(() => page.locator('.canvas-art-object[data-object-id^="image-"] img').first().evaluate((image) => image.naturalWidth)).toBe(1);
    expect(errors).toEqual([]);
  });
});
