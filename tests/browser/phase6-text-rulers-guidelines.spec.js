import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import { toCssPixels } from "../../src/utils/documentUnits.js";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function activateTextTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-add");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Text Tool", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Text tool", exact: true }).click();
  }
}

async function tapWorkspace(page, point) {
  if (page.viewportSize().width <= 600) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

test("Text Tool edits Urdu and English directly on the pasteboard on desktop and mobile", async ({ page }) => {
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const point = {
    x: pageBox.x - Math.min(18, (pageBox.x - wrapBox.x) * 0.6),
    y: pageBox.y + pageBox.height * 0.55,
  };
  const expectedX = (point.x - pageBox.x) / pageBox.width * 100;
  const expectedY = (point.y - pageBox.y) / pageBox.height * 100;

  await activateTextTool(page);
  await tapWorkspace(page, point);
  const editor = page.locator("[data-canvas-text-editor]");
  await expect(editor).toBeFocused();
  const editorContainer = page.locator(".canvas-text-editor-container");
  await expect.poll(() => editorContainer.evaluate((element) => Number.parseFloat(element.style.left))).toBeCloseTo(expectedX, 1);
  await expect.poll(() => editorContainer.evaluate((element) => Number.parseFloat(element.style.top))).toBeCloseTo(expectedY, 1);
  await editor.fill("خوبصورت اردو — English");
  await expect(page.locator(".canvas-text-editor-preview .canvas-text-fill")).toHaveText("خوبصورت اردو — English");
  await editor.press("Escape");

  const object = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  await expect(object.locator(".canvas-text-fill")).toHaveText("خوبصورت اردو — English");
  await expect.poll(() => object.evaluate((element) => Number.parseFloat(element.style.left))).toBeCloseTo(expectedX, 1);
  await expect.poll(() => object.locator(".canvas-text-fill").evaluate((element) => getComputedStyle(element).direction)).toBe("rtl");

  if (page.viewportSize().width <= 600) {
    const closeProperties = page.locator(".mobile-properties-close");
    if (await closeProperties.isVisible()) await closeProperties.click();
  }
  const objectBox = await object.boundingBox();
  await activateTextTool(page);
  await tapWorkspace(page, { x: objectBox.x + objectBox.width / 2, y: objectBox.y + objectBox.height / 2 });
  const existingEditor = page.locator("[data-canvas-text-editor]");
  await expect(existingEditor).toHaveValue("خوبصورت اردو — English");
  await existingEditor.fill("متن میں ترمیم — edited");
  await existingEditor.press("Escape");
  await expect(object.locator(".canvas-text-fill")).toHaveText("متن میں ترمیم — edited");
  await expect(page.locator(".canvas-wrap")).toBeVisible();
});

test("vertical ruler labels follow zoom and pan, and P centers selected guidelines", async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  });
  await openEditor(page);
  const pageSurface = page.locator(".poster-canvas");
  const verticalRuler = page.locator('[data-ruler-axis="vertical"]');
  const assertVerticalRulerAlignment = async () => {
    const pageBox = await pageSurface.boundingBox();
    const rulerLabel = await page.locator(".workspace-ruler-layout").getAttribute("aria-label");
    const unit = rulerLabel.match(/in (.+)$/)?.[1];
    expect(unit).toBeTruthy();
    const firstTick = verticalRuler.locator(".workspace-ruler-tick").first();
    const value = Number(await firstTick.getAttribute("data-ruler-tick"));
    const label = firstTick.locator("b");
    await expect(label).toHaveText(String(value));
    const tickBox = await firstTick.boundingBox();
    const labelBox = await label.boundingBox();
    const rulerBox = await verticalRuler.boundingBox();
    const expectedY = pageBox.y + value * toCssPixels(1, unit) * pageBox.height / 1123;
    expect(Math.abs(tickBox.y + tickBox.height / 2 - expectedY)).toBeLessThan(2);
    expect(Math.abs(labelBox.y + labelBox.height / 2 - (tickBox.y + tickBox.height / 2))).toBeLessThan(2);
    const labelBoxes = await verticalRuler.locator(".workspace-ruler-tick b").evaluateAll((labels) => labels
      .map((element) => {
        const bounds = element.getBoundingClientRect();
        return { x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom };
      }));
    expect(labelBoxes.length).toBeGreaterThan(1);
    for (const bounds of labelBoxes) {
      expect(bounds.x).toBeGreaterThanOrEqual(rulerBox.x);
      expect(bounds.right).toBeLessThanOrEqual(rulerBox.x + rulerBox.width);
    }
    for (let index = 1; index < labelBoxes.length; index += 1) {
      expect(labelBoxes[index].y).toBeGreaterThanOrEqual(labelBoxes[index - 1].bottom - 1);
    }
    await expect(firstTick.locator("b")).toBeVisible();
  };
  await assertVerticalRulerAlignment();
  if (testInfo.project.name === "desktop-edge") {
    await page.locator(".editor-command-actions button[aria-label='Zoom in']").click();
    await page.locator(".editor-command-actions button[aria-label='Zoom in']").click();
    await assertVerticalRulerAlignment();

    const initialPageBox = await pageSurface.boundingBox();
    const wrapBox = await page.locator(".canvas-wrap").boundingBox();
    await page.getByRole("button", { name: "Pan tool" }).click();
    await page.mouse.move(wrapBox.x + 32, wrapBox.y + 35);
    await page.mouse.down();
    await page.mouse.move(wrapBox.x + 64, wrapBox.y + 55, { steps: 4 });
    await page.mouse.up();
    const pannedPageBox = await pageSurface.boundingBox();
    expect(Math.abs(pannedPageBox.y - initialPageBox.y)).toBeGreaterThan(5);
    await assertVerticalRulerAlignment();
  }

  const placeGuide = async (axis, fraction) => {
    const viewMenu = page.locator("#editor-menu-more");
    if (!(await viewMenu.evaluate((element) => element.open))) await viewMenu.locator("summary").click();
    const label = axis === "vertical" ? "Place Vertical Guideline…" : "Place Horizontal Guideline…";
    await viewMenu.getByRole("button", { name: label, exact: true }).click();
    const pageBox = await pageSurface.boundingBox();
    const point = axis === "vertical"
      ? { x: pageBox.x + pageBox.width * fraction, y: pageBox.y + pageBox.height * 0.4 }
      : { x: pageBox.x + pageBox.width * 0.4, y: pageBox.y + pageBox.height * fraction };
    await tapWorkspace(page, point);
    return page.locator(`.page-guideline-layer [aria-label="${axis} guideline"]`).last();
  };
  const verticalGuide = await placeGuide("vertical", 0.25);
  const originalVerticalPosition = Number(await verticalGuide.getAttribute("data-guideline-position"));
  expect(originalVerticalPosition).toBeLessThan(794 / 2);
  await page.keyboard.press("p");
  await expect.poll(async () => Number(await verticalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(794 / 2, 1);
  await expect(verticalGuide).toHaveAttribute("aria-pressed", "true");

  await page.evaluate(() => {
    const textarea = document.createElement("textarea");
    textarea.setAttribute("data-guideline-shortcut-typing-test", "");
    document.body.append(textarea);
    textarea.focus();
  });
  const typingTarget = page.locator("[data-guideline-shortcut-typing-test]");
  await page.keyboard.press("p");
  await expect(typingTarget).toHaveValue("p");
  await expect.poll(async () => Number(await verticalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(794 / 2, 1);
  await typingTarget.evaluate((element) => element.remove());

  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect.poll(async () => Number(await verticalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(originalVerticalPosition, 1);
  await page.getByRole("button", { name: "Redo", exact: true }).first().click();
  await expect.poll(async () => Number(await verticalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(794 / 2, 1);

  const horizontalGuide = await placeGuide("horizontal", 0.3);
  const originalHorizontalPosition = Number(await horizontalGuide.getAttribute("data-guideline-position"));
  expect(originalHorizontalPosition).toBeLessThan(1123 / 2);
  await page.keyboard.press("p");
  await expect.poll(async () => Number(await horizontalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(1123 / 2, 1);
  await expect(horizontalGuide).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect.poll(async () => Number(await horizontalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(originalHorizontalPosition, 1);
  await page.getByRole("button", { name: "Redo", exact: true }).first().click();
  await expect.poll(async () => Number(await horizontalGuide.getAttribute("data-guideline-position"))).toBeCloseTo(1123 / 2, 1);

  if (testInfo.project.name === "desktop-edge") {
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    const projectPath = testInfo.outputPath("phase6-centered-guidelines.qpm");
    await download.saveAs(projectPath);
    const saved = JSON.parse(await fs.readFile(projectPath, "utf8"));
    expect(saved.project.guidelines).toEqual(expect.arrayContaining([
      expect.objectContaining({ axis: "vertical", position: 794 / 2 }),
      expect.objectContaining({ axis: "horizontal", position: 1123 / 2 }),
    ]));
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
    await expect(page.locator(".page-guideline-layer [aria-label='vertical guideline']")).toHaveAttribute("data-guideline-position", String(794 / 2));
    await expect(page.locator(".page-guideline-layer [aria-label='horizontal guideline']")).toHaveAttribute("data-guideline-position", String(1123 / 2));
  }
  await verticalRuler.screenshot({ path: testInfo.outputPath(`phase6-vertical-ruler-${testInfo.project.name}.png`) });
  await page.screenshot({ path: testInfo.outputPath(`phase6-ruler-shortcuts-${testInfo.project.name}.png`) });
});

test("workspace rulers drag and move shared guidelines with undo, redo, and QPM persistence", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Pointer-drag and QPM download verification run on desktop Edge.");
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  });
  await openEditor(page);
  const ruler = page.locator('[data-ruler-axis="horizontal"]');
  const rulerBox = await ruler.boundingBox();
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const initialTargetY = pageBox.y + pageBox.height * 0.32;
  const dragX = pageBox.x + pageBox.width / 2;
  await page.mouse.move(dragX, rulerBox.y + rulerBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(dragX, initialTargetY, { steps: 8 });
  await page.mouse.up();

  const guide = page.locator(".page-guideline-layer [data-guideline-id]").first();
  await expect(guide).toHaveAttribute("aria-label", "horizontal guideline");
  const originalPosition = Number(await guide.getAttribute("data-guideline-position"));
  expect(originalPosition).toBeCloseTo((initialTargetY - pageBox.y) / pageBox.height * 1123, 0);

  const expectGuideAndOriginAlignment = async () => {
    const currentPageBox = await page.locator(".poster-canvas").boundingBox();
    const currentGuideBox = await guide.boundingBox();
    const zeroTick = page.locator('[data-ruler-axis="horizontal"] [data-ruler-tick="0"]');
    const zeroTickBox = await zeroTick.boundingBox();
    const currentPosition = Number(await guide.getAttribute("data-guideline-position"));
    expect(Math.abs(currentGuideBox.y + currentGuideBox.height / 2
      - (currentPageBox.y + currentPosition / 1123 * currentPageBox.height))).toBeLessThan(2);
    expect(Math.abs(zeroTickBox.x + zeroTickBox.width / 2 - currentPageBox.x)).toBeLessThan(2);
  };
  await expectGuideAndOriginAlignment();
  await page.locator(".editor-command-actions button[aria-label='Zoom in']").click();
  await page.locator(".editor-command-actions button[aria-label='Zoom in']").click();
  await expectGuideAndOriginAlignment();
  await page.getByRole("button", { name: "Pan tool" }).click();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  await page.mouse.move(wrapBox.x + 32, wrapBox.y + 35);
  await page.mouse.down();
  await page.mouse.move(wrapBox.x + 64, wrapBox.y + 55, { steps: 4 });
  await page.mouse.up();
  await expectGuideAndOriginAlignment();

  const lineBox = await guide.boundingBox();
  await page.mouse.move(lineBox.x + lineBox.width / 2, lineBox.y + lineBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(lineBox.x + lineBox.width / 2, lineBox.y + lineBox.height / 2 + 28, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await guide.getAttribute("data-guideline-position"))).toBeGreaterThan(originalPosition);
  const movedPosition = Number(await guide.getAttribute("data-guideline-position"));

  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect.poll(async () => Number(await guide.getAttribute("data-guideline-position"))).toBeCloseTo(originalPosition, 3);
  await page.getByRole("button", { name: "Redo", exact: true }).first().click();
  await expect.poll(async () => Number(await guide.getAttribute("data-guideline-position"))).toBeCloseTo(movedPosition, 3);

  await page.locator('.editor-command-bar button[title="Export poster"]').click();
  const exportDialog = page.getByRole("dialog", { name: "Export poster" });
  const exportPromise = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Download PNG", exact: true }).click();
  const exportDownload = await exportPromise;
  const exportPath = testInfo.outputPath("phase6-page-export.png");
  await exportDownload.saveAs(exportPath);
  const exportBytes = await fs.readFile(exportPath);
  const containsGuidelineColor = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] < 80 && pixels[index + 1] > 120 && pixels[index + 2] > 140 && pixels[index + 3] > 200) return true;
    }
    return false;
  }, exportBytes.toString("base64"));
  expect(containsGuidelineColor).toBe(false);
  await page.getByRole("button", { name: "Close export settings" }).click();

  // Add Page lives in the page tabs strip in the current UI (title="Add Page").
  await page.locator('button.page-tab-add:visible').click();
  await expect(page.locator(".page-guideline-layer [data-guideline-id]")).toHaveCount(1);
  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  const projectPath = testInfo.outputPath("phase6-guidelines.qpm");
  await download.saveAs(projectPath);
  const saved = JSON.parse(await fs.readFile(projectPath, "utf8"));
  expect(saved.project.guidelines).toHaveLength(1);
  expect(saved.project.guidelines[0].axis).toBe("horizontal");

  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
  await expect(page.locator(".page-guideline-layer [data-guideline-id]")).toHaveCount(1);
  await expect(page.locator(".workspace-ruler-layout")).toHaveAttribute("aria-label", "Workspace rulers in mm");
  await page.screenshot({ path: testInfo.outputPath("phase6-desktop-guidelines.png") });
});

test("mobile View menu places a touch-positioned guideline and supports deletion", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-edge-emulated", "Touch placement runs on the mobile viewport.");
  await openEditor(page);
  const viewMenu = page.locator("#editor-menu-more");
  if (!(await viewMenu.evaluate((element) => element.open))) await viewMenu.locator("summary").click();
  await viewMenu.getByRole("button", { name: "Place Vertical Guideline…", exact: true }).click();
  await expect(page.locator(".guideline-placement-status")).toContainText("Tap or click");

  const pageBox = await page.locator(".poster-canvas").boundingBox();
  await page.touchscreen.tap(pageBox.x + pageBox.width * 0.62, pageBox.y + pageBox.height * 0.5);
  const guide = page.locator(".page-guideline-layer [data-guideline-id]").first();
  await expect(guide).toHaveAttribute("aria-label", "vertical guideline");
  await expect(page.getByRole("button", { name: "Delete selected guideline" })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath("phase6-mobile-guidelines.png") });

  await page.getByRole("button", { name: "Delete selected guideline" }).click();
  await expect(page.locator("[data-guideline-id]")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(page.locator(".page-guideline-layer [data-guideline-id]")).toHaveCount(1);
});
