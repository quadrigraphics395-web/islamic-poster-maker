import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";

const CMYK_PROFILE = process.env.QPM_TEST_CMYK_PROFILE;

test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) {
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
  }
  await expect(page.locator(".poster-canvas")).toBeVisible();
});

async function enableCmykWithProfile(page) {
  const dialog = page.getByRole("dialog", { name: "Page Setup" });
  if (!(await dialog.isVisible().catch(() => false))) {
    await page.locator(".page-setup-action").click();
  }
  await expect(dialog).toBeVisible();
  const mode = dialog.locator("#document-color-mode");
  if ((await mode.inputValue().catch(() => "rgb")) !== "cmyk") {
    await mode.selectOption("cmyk");
    await page.locator('input[type="file"][aria-label="Import CMYK ICC profile"]').setInputFiles(CMYK_PROFILE);
  }
  // Tolerate a one-time Vite dep-optimization reload on first worker load in dev.
  await expect.poll(async () => {
    if (!(await dialog.isVisible().catch(() => false))) {
      await page.locator(".page-setup-action").click().catch(() => {});
    }
    return dialog.locator(".page-setup-color-status").textContent().catch(() => "");
  }, { timeout: 30000 }).toContain("ICC soft proof ready");
  await dialog.getByRole("button", { name: "Close Page Setup" }).click();
}

async function addSelectedRectangle(page, x = 0.24, y = 0.24) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * (x + 0.18), bounds.y + bounds.height * (y + 0.16), { steps: 4 });
  await page.mouse.up();
  const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(shape).toBeVisible();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
  await shape.click();
  return shape;
}

async function openSection(page, section) {
  const details = page.locator(`details[data-docker-section="${section}"]:visible`).first();
  await expect(details).toBeVisible();
  if (!(await details.evaluate((element) => element.open))) await details.locator("summary").click();
  return details;
}

async function setNativeCmyk(page, field, values) {
  for (const [channel, value] of Object.entries(values)) {
    const input = page.getByLabel(`Native CMYK ${channel} for ${field}`);
    try {
      await input.fill(String(value), { timeout: 3000 });
    } catch {
      await input.evaluate((element, nextValue) => {
        element.scrollIntoView({ block: "center" });
        element.focus();
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(element, nextValue);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        element.blur();
      }, String(value));
    }
  }
}

async function nativeValues(page, field) {
  const values = {};
  for (const channel of ["C", "M", "Y", "K"]) {
    values[channel] = await page.getByLabel(`Native CMYK ${channel} for ${field}`).inputValue();
  }
  return values;
}

async function recoveryNativeValues(page, objectId) {
  return page.evaluate(async (id) => {
    const request = indexedDB.open("qadri-image-assets", 1);
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("recovery", "readonly");
    const row = await new Promise((resolve, reject) => {
      const get = tx.objectStore("recovery").get("current");
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
    db.close();
    const object = row?.record?.project?.objects?.find((item) => item.id === id);
    return object?.colorSpaces?.color?.cmyk ?? null;
  }, objectId);
}

async function saveQpmProject(page, path) {
  await page.evaluate(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  await download.saveAs(path);
  return JSON.parse(await fs.readFile(path, "utf8")).project;
}

async function openQpmProject(page, path) {
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(path);
  await expect(page.locator(".editor-page")).toBeVisible();
}

test("RGB documents do not show native CMYK fields", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop docker workflow test.");
  await addSelectedRectangle(page);
  await openSection(page, "shape");
  await expect(page.getByRole("button", { name: "Assign CMYK values" })).toHaveCount(0);
});

test("shape fill native CMYK: assign, edit, ICC display, undo/redo, reload persistence", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop docker workflow test.");
  test.skip(!CMYK_PROFILE, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run this test.");
  await enableCmykWithProfile(page);
  const shape = await addSelectedRectangle(page);
  await openSection(page, "shape");
  await page.getByLabel("Fill enabled", { exact: true }).check();

  await page.getByRole("button", { name: "Assign CMYK values" }).first().click();
  await expect(page.getByLabel("Native CMYK C for color")).toBeVisible();
  await setNativeCmyk(page, "color", { C: 0, M: 100, Y: 0, K: 0 });
  await expect(page.locator(".native-cmyk-fields").first()).toContainText("HEX preview #ff00ff");

  await expect.poll(async () => shape.evaluate((root) => {
    const fills = [...root.querySelectorAll("rect, path, circle, polygon")].map((node) => node.getAttribute("fill") || "").filter((fill) => /^#[0-9a-f]{6}$/i.test(fill));
    return fills.find((fill) => fill.toLowerCase() !== "#ff00ff")?.toLowerCase() ?? "";
  }), { timeout: 10000 }).toMatch(/^#[0-9a-f]{6}$/);

  await page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 8; i++) {
    if (await page.getByRole("button", { name: "Assign CMYK values" }).first().isVisible().catch(() => false)) break;
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(250);
  }
  await expect(page.getByRole("button", { name: "Assign CMYK values" }).first()).toBeVisible();

  for (let i = 0; i < 8; i++) {
    if (await page.getByLabel("Native CMYK M for color").isVisible().catch(() => false)) break;
    await page.keyboard.press("Control+Shift+z");
    await page.waitForTimeout(250);
  }
  await expect.poll(() => nativeValues(page, "color")).toEqual({ C: "0", M: "100", Y: "0", K: "0" });

  await expect.poll(() => recoveryNativeValues(page, "shape-1"), { timeout: 15000 }).toEqual({ c: 0, m: 100, y: 0, k: 0 });

  await page.reload();
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) {
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
  }
  const restoredShape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(restoredShape).toBeVisible();
  await restoredShape.click();
  await openSection(page, "shape");
  await expect.poll(() => nativeValues(page, "color")).toEqual({ C: "0", M: "100", Y: "0", K: "0" });

  const firstQpmPath = testInfo.outputPath("native-cmyk-first.qpm");
  const firstProject = await saveQpmProject(page, firstQpmPath);
  expect(firstProject.objects[0].colorSpaces.color.cmyk).toEqual({ c: 0, m: 100, y: 0, k: 0 });
  await openQpmProject(page, firstQpmPath);
  const firstReopenedShape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await firstReopenedShape.click();
  await openSection(page, "shape");
  await expect.poll(() => nativeValues(page, "color")).toEqual({ C: "0", M: "100", Y: "0", K: "0" });

  const secondQpmPath = testInfo.outputPath("native-cmyk-second.qpm");
  const secondProject = await saveQpmProject(page, secondQpmPath);
  expect(secondProject.objects[0].colorSpaces.color.cmyk).toEqual({ c: 0, m: 100, y: 0, k: 0 });
  await openQpmProject(page, secondQpmPath);
  const secondReopenedShape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await secondReopenedShape.click();
  await openSection(page, "shape");
  await expect.poll(() => nativeValues(page, "color")).toEqual({ C: "0", M: "100", Y: "0", K: "0" });
});

test("native CMYK shape fills survive repeated QPM save/open for channel matrix and mixed RGB artwork", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  test.skip(testInfo.project.name !== "desktop-edge", "QPM native CMYK round-trip runs on desktop Edge.");
  test.skip(!CMYK_PROFILE, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run this test.");
  await enableCmykWithProfile(page);
  const rgbShape = await addSelectedRectangle(page, 0.70, 0.70);
  const rgbShapeId = await rgbShape.getAttribute("data-object-id");
  const values = [{ c: 0, m: 100, y: 0, k: 0 }, { c: 0, m: 0, y: 0, k: 100 }];
  const nativeShapes = [];
  const positions = [[0.07, 0.07], [0.36, 0.07]];
  for (let index = 0; index < values.length; index += 1) {
    const shape = await addSelectedRectangle(page, ...positions[index]);
    const shapeId = await shape.getAttribute("data-object-id");
    await openSection(page, "shape");
    await page.getByRole("button", { name: "Assign CMYK values" }).first().click();
    const expected = values[index];
    await setNativeCmyk(page, "color", { C: expected.c, M: expected.m, Y: expected.y, K: expected.k });
    nativeShapes.push({ id: shapeId, expected });
  }

  const path = testInfo.outputPath("native-cmyk-matrix.qpm");
  const project = await saveQpmProject(page, path);
  for (const { id, expected } of nativeShapes) {
    const savedNative = project.objects.find((object) => object.id === id);
    expect(savedNative.colorSpaces.color.cmyk).toEqual({ c: expected.c, m: expected.m, y: expected.y, k: expected.k });
  }
  const savedRgb = project.objects.find((object) => object.id === rgbShapeId);
  expect(savedRgb.colorSpaces?.color).toBeUndefined();
  await openQpmProject(page, path);

  for (const { id, expected } of nativeShapes) {
    await page.locator(`.canvas-control-object[data-object-id="${id}"]`).click();
    await openSection(page, "shape");
    await expect.poll(() => nativeValues(page, "color")).toEqual({ C: String(expected.c), M: String(expected.m), Y: String(expected.y), K: String(expected.k) });
    const model = await page.evaluate((id) => window.__QPM_DEV_INSPECT__?.().objects.find((object) => object.id === id), id);
    expect(model.colorSpaces.color.cmyk).toEqual({ c: expected.c, m: expected.m, y: expected.y, k: expected.k });
  }
  await page.locator(`.canvas-control-object[data-object-id="${rgbShapeId}"]`).click();
  await expect(page.getByRole("button", { name: "Assign CMYK values" }).first()).toBeVisible();
  const rgbModel = await page.evaluate((id) => window.__QPM_DEV_INSPECT__?.().objects.find((object) => object.id === id), rgbShapeId);
  expect(rgbModel.colorSpaces?.color).toBeUndefined();
});

test("text fill and outline native CMYK assignment", async ({ page }, testInfo) => {
  test.setTimeout(90000);
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop docker workflow test.");
  test.skip(!CMYK_PROFILE, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run this test.");
  await enableCmykWithProfile(page);

  const menu = page.locator("#editor-menu-add");
  if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
  await menu.getByRole("button", { name: "Add Text", exact: true }).click();
  const textTab = page.getByRole("tab", { name: "text" });
  if (await textTab.isVisible().catch(() => false) && (await textTab.getAttribute("aria-selected")) !== "true") await textTab.click();
  const textAccordion = page.locator(".properties-panel details.text-section").filter({
    has: page.locator("summary").filter({ hasText: /^Text$/ }),
  });
  if (!(await textAccordion.evaluate((element) => element.open))) await textAccordion.locator("summary").click();
  await page.locator("#poster-text").fill("Qadri");
  await page.getByRole("tab", { name: "fill" }).click();

  await openSection(page, "fill");
  await page.getByRole("button", { name: "Assign CMYK values" }).first().click();
  await setNativeCmyk(page, "color", { C: 0, M: 0, Y: 0, K: 100 });
  await expect(page.locator('[data-docker-section="fill"] .native-cmyk-fields').first()).toContainText("HEX preview #000000");

  await page.getByRole("tab", { name: "outline" }).click();
  await openSection(page, "outline");
  await page.getByLabel("Enable outline", { exact: true }).check().catch(async () => {
    await page.locator('[data-docker-section="outline"] label.effect-toggle').first().click();
  });
  await openSection(page, "outline");
  await page.getByRole("button", { name: "Assign CMYK values" }).click();
  await setNativeCmyk(page, "strokeColor", { C: 100, M: 0, Y: 0, K: 0 });
  await expect(page.locator('[data-docker-section="outline"] .native-cmyk-fields').first()).toContainText("HEX preview #00ffff");
});
