import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

const legacyFixturePath = "test-evidence/effects-phase-4c/effects-persistence.qpm";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function loadFile(page, path) {
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(path);
}

async function saveFile(page, path) {
  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  await download.saveAs(path);
  return JSON.parse(await fs.readFile(path, "utf8")).project;
}

async function shapeSettings(page) {
  const docker = page.locator(".properties-docker");
  await docker.getByRole("tab", { name: "properties", exact: true }).click();
  const section = page.locator('[data-docker-section="shape"]');
  if (!(await section.evaluate((element) => element.open))) await section.locator("summary").click();
  return section;
}

async function setRange(locator, value) {
  await locator.evaluate((input, nextValue) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setValue.call(input, String(nextValue));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  await expect(locator).toHaveValue(String(value));
}

async function drawShape(page, tool, x = 0.25, y = 0.25) {
  await page.getByRole("button", { name: new RegExp(tool, "i") }).click();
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

async function useDownloadSave(page) {
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
}

function projectFromFile(contents) {
  const parsed = JSON.parse(contents);
  return parsed.format === "qadri-poster-maker-project" ? parsed.project : parsed;
}

test.describe("Phase 1 color metadata browser verification", () => {
  test("legacy QPM loads, saves with metadata, reopens, and preserves object paint", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "QPM round-trip verification runs on desktop Edge.");
    await useDownloadSave(page);
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const legacyDocument = JSON.parse(await fs.readFile(legacyFixturePath, "utf8"));
    delete legacyDocument.project.colorData;
    const legacyContents = JSON.stringify(legacyDocument);
    const legacyProject = projectFromFile(legacyContents);
    expect(legacyProject.colorData).toBeUndefined();
    const source = legacyProject.objects[0];

    await openEditor(page);
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
      name: "legacy-effects-persistence.qpm",
      mimeType: "application/json",
      buffer: Buffer.from(legacyContents),
    });
    const shape = page.locator(`.canvas-control-object[data-object-id="${source.id}"]`);
    await expect(shape).toBeVisible();
    await shape.click();
    const section = await shapeSettings(page);
    await expect(section.getByLabel("Shape color")).toHaveValue(source.color);
    await expect(section.getByLabel("Stroke color", { exact: true })).toHaveValue(source.strokeColor);
    await expect(section.locator("#vector-fill-opacity")).toHaveValue(String(source.fillOpacity));
    await expect(section.locator("#vector-stroke-opacity")).toHaveValue(String(source.strokeOpacity));
    const art = page.locator(`.canvas-art-object[data-object-id="${source.id}"] .canvas-vector-shape`);
    const nativePaint = art.locator(`rect[stroke="${source.strokeColor}"]`);
    await expect(nativePaint).toHaveAttribute("fill", source.color);
    await expect(nativePaint).toHaveAttribute("stroke", source.strokeColor);

    const savedPath = testInfo.outputPath("legacy-color-roundtrip.qpm");
    const saved = await saveFile(page, savedPath);
    expect(saved.colorData).toEqual({ schemaVersion: 1, representation: "hex-rgb" });
    expect(saved.version).toBe(legacyProject.version);
    expect(saved.objects.find((object) => object.id === source.id)).toMatchObject({
      color: source.color,
      strokeColor: source.strokeColor,
      fillOpacity: source.fillOpacity,
      strokeOpacity: source.strokeOpacity,
      effectStrokeColor: source.effectStrokeColor,
      effectStrokeOpacity: source.effectStrokeOpacity,
    });

    await loadFile(page, savedPath);
    const reopened = page.locator(`.canvas-control-object[data-object-id="${source.id}"]`);
    await expect(reopened).toBeVisible();
    await reopened.click();
    const reopenedSection = await shapeSettings(page);
    await expect(reopenedSection.getByLabel("Shape color")).toHaveValue(source.color);
    await expect(reopenedSection.getByLabel("Stroke color", { exact: true })).toHaveValue(source.strokeColor);
    await expect(reopenedSection.locator("#vector-fill-opacity")).toHaveValue(String(source.fillOpacity));
    await expect(reopenedSection.locator("#vector-stroke-opacity")).toHaveValue(String(source.strokeOpacity));
    const secondPath = testInfo.outputPath("legacy-color-roundtrip-again.qpm");
    const secondSave = await saveFile(page, secondPath);
    expect(secondSave.colorData).toEqual(saved.colorData);
    expect(secondSave.objects.find((object) => object.id === source.id)).toMatchObject({
      color: source.color, strokeColor: source.strokeColor,
      fillOpacity: source.fillOpacity, strokeOpacity: source.strokeOpacity,
    });
    expect(pageErrors).toEqual([]);
  });

  test("new versioned QPM preserves independent fill, outline, opacity, and text color over two round-trips", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "QPM round-trip verification runs on desktop Edge.");
    test.setTimeout(90_000);
    await useDownloadSave(page);
    await openEditor(page);

    const first = await drawShape(page, "Rectangle tool");
    const firstId = await first.getAttribute("data-object-id");
    const firstSection = await shapeSettings(page);
    await firstSection.getByLabel("Fill enabled").check();
    await firstSection.getByLabel("Stroke enabled", { exact: true }).check();
    const palette = page.locator(".desktop-color-rail .qadri-color-palette");
    await palette.getByRole("button", { name: "Fill", exact: true }).click();
    await palette.locator('input[type="color"][aria-label="Custom fill color"]').fill("#12abef");
    await expect(firstSection.getByLabel("Shape color")).toHaveValue("#12abef");
    await palette.getByRole("button", { name: "Outline", exact: true }).click();
    await palette.getByRole("button", { name: "Outline Blue" }).click({ button: "right" });
    await expect(firstSection.getByLabel("Stroke color", { exact: true })).toHaveValue("#2875d2");
    await setRange(firstSection.locator("#vector-fill-opacity"), 37);
    await setRange(firstSection.locator("#vector-stroke-opacity"), 64);

    const second = await drawShape(page, "Rectangle tool", 0.58, 0.58);
    const secondId = await second.getAttribute("data-object-id");
    const secondSection = await shapeSettings(page);
    await secondSection.getByLabel("Fill enabled").uncheck();
    await secondSection.getByLabel("Stroke enabled", { exact: true }).check();
    await secondSection.getByLabel("Stroke color", { exact: true }).fill("#123abc");

    const add = page.locator("#editor-menu-add");
    if (!(await add.evaluate((element) => element.open))) await add.locator("summary").click();
    await add.getByRole("button", { name: "Add Text", exact: true }).click();
    const text = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
    const textId = await text.getAttribute("data-object-id");
    const colorPalette = page.locator(".qadri-color-palette:visible").first();
    await colorPalette.getByRole("button", { name: "Fill", exact: true }).click();
    await colorPalette.getByRole("button", { name: "Fill Green" }).click();

    const savePath = testInfo.outputPath("versioned-color-roundtrip.qpm");
    const saved = await saveFile(page, savePath);
    expect(saved.colorData).toEqual({ schemaVersion: 1, representation: "hex-rgb" });
    expect(JSON.parse(await fs.readFile(savePath, "utf8")).formatVersion).toBe(1);
    const savedFirst = saved.objects.find((object) => object.id === firstId);
    const savedSecond = saved.objects.find((object) => object.id === secondId);
    const savedText = saved.objects.find((object) => object.id === textId);
    expect(savedFirst).toMatchObject({ color: "#12abef", strokeColor: "#2875d2", fillOpacity: 37, strokeOpacity: 64 });
    expect(savedSecond).toMatchObject({ fillEnabled: false, strokeEnabled: true, strokeColor: "#123abc" });
    expect(savedText.color).toBe("#23844a");

    await loadFile(page, savePath);
    const reopenedFirst = page.locator(`.canvas-control-object[data-object-id="${firstId}"]`);
    await expect(reopenedFirst).toBeVisible();
    await reopenedFirst.click();
    const reopenedSection = await shapeSettings(page);
    await expect(reopenedSection.getByLabel("Shape color")).toHaveValue("#12abef");
    await expect(reopenedSection.getByLabel("Stroke color", { exact: true })).toHaveValue("#2875d2");
    await expect(reopenedSection.locator("#vector-fill-opacity")).toHaveValue("37");
    await expect(reopenedSection.locator("#vector-stroke-opacity")).toHaveValue("64");
    const secondSavePath = testInfo.outputPath("versioned-color-roundtrip-again.qpm");
    const savedAgain = await saveFile(page, secondSavePath);
    expect(savedAgain.colorData).toEqual(saved.colorData);
    expect(savedAgain.objects.find((object) => object.id === firstId)).toMatchObject({
      color: "#12abef", strokeColor: "#2875d2", fillOpacity: 37, strokeOpacity: 64,
    });
    expect(savedAgain.objects.find((object) => object.id === secondId)).toMatchObject({ fillEnabled: false, strokeColor: "#123abc" });
    expect(savedAgain.objects.find((object) => object.id === textId).color).toBe("#23844a");
  });
});
