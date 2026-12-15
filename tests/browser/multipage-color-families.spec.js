import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

test("original palette order and desktop footer render correctly", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop page rail workflow.");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".poster-canvas")).toBeVisible();

  const tabs = page.locator(".workspace-page-tabs .page-tabs");
  await expect(tabs).toBeVisible();
  await expect(tabs.locator(".page-tab")).toHaveCount(1);
  await expect(tabs.locator(".page-tab-add")).toBeVisible();
  expect(await tabs.evaluate((element) => element.closest(".editor-workspace-footer")?.previousElementSibling?.classList.contains("editor-workspace"))).toBe(true);
  await expect(page.locator(".document-used-colors")).toBeVisible();

  const swatches = page.locator(".desktop-color-rail .palette-swatches > .palette-swatch:not(.palette-swatch-none)");
  await expect(swatches).toHaveCount(32);
  expect(await swatches.evaluateAll((elements) => elements.every((element) => element instanceof HTMLButtonElement && !element.disabled))).toBe(true);
  expect(await swatches.evaluateAll((elements) => elements.some((element) => element.closest(".palette-family")))).toBe(false);
  await swatches.first().click();
  expect(errors).toEqual([]);
});

test("desktop keeps page creation at the footer and selected properties on one row", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop workspace layout.");
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/");
  await expect(page.locator(".poster-canvas")).toBeVisible();

  const tabs = page.locator(".workspace-page-tabs .page-tabs");
  const addPage = tabs.getByRole("button", { name: "Add Page" });
  await expect(addPage).toBeVisible();
  await expect(page.locator("#command-add-page")).toHaveCount(0);
  await expect(page.locator(".mobile-page-add")).toBeHidden();
  for (const pageName of ["Page 2", "Page 3", "Page 4"]) {
    await addPage.click();
    await expect(tabs.getByRole("tab", { name: pageName })).toHaveAttribute("aria-selected", "true");
  }
  await expect(addPage).toBeVisible();

  await page.getByRole("button", { name: /Rectangle tool/ }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4, { steps: 4 });
  await page.mouse.up();
  const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(shape).toBeVisible();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
  await shape.click();
  const toolbar = page.locator(".editor-context-toolbar");
  await expect(toolbar.getByRole("spinbutton", { name: "Selected object X position" })).toBeVisible();
  await expect(toolbar.getByRole("spinbutton", { name: "Selected object width" })).toBeVisible();
  const measurements = await toolbar.evaluate((element) => ({
    wrap: getComputedStyle(element).flexWrap,
    height: element.getBoundingClientRect().height,
    scrollHeight: element.scrollHeight,
    children: [...element.children].filter((child) => child.getBoundingClientRect().width > 0).map((child) => {
      const rect = child.getBoundingClientRect();
      return rect.y + rect.height / 2;
    }),
  }));
  expect(measurements.wrap).toBe("nowrap");
  expect(measurements.scrollHeight).toBeLessThanOrEqual(measurements.height + 1);
  expect(Math.max(...measurements.children) - Math.min(...measurements.children)).toBeLessThanOrEqual(1);
  await toolbar.getByRole("spinbutton", { name: "Selected object X position" }).fill("12");
  await expect(toolbar.getByRole("spinbutton", { name: "Selected object X position" })).toHaveValue("12");
  await page.screenshot({ path: "test-evidence/ui-refinement-after.png" });

  async function expectSingleRow() {
    await expect.poll(() => toolbar.evaluate((element) => {
      const centers = [...element.children].filter((child) => child.getBoundingClientRect().width > 0).map((child) => {
        const rect = child.getBoundingClientRect();
        return rect.y + rect.height / 2;
      });
      return Math.max(...centers) - Math.min(...centers);
    })).toBeLessThanOrEqual(1);
    expect(await toolbar.evaluate((element) => getComputedStyle(element).flexWrap)).toBe("nowrap");
  }

  await page.getByRole("button", { name: /Ellipse tool/ }).click();
  await page.mouse.move(bounds.x + bounds.width * 0.55, bounds.y + bounds.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height * 0.4, { steps: 4 });
  await page.mouse.up();
  const ellipse = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
  await ellipse.click();
  await expect(toolbar.getByRole("spinbutton", { name: "Selected object rotation" })).toBeVisible();
  await expectSingleRow();

  const addMenu = page.locator("#editor-menu-add");
  if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
  await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
  const textTab = page.getByRole("tab", { name: "text" });
  if (await textTab.count() && await textTab.getAttribute("aria-selected") !== "true") await textTab.click();
  const textAccordion = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Text$/ }) });
  if (await textAccordion.count() && !(await textAccordion.evaluate((element) => element.open))) await textAccordion.locator("summary").click();
  const textInput = page.locator("#poster-text");
  await expect(textInput).toBeVisible();
  await textInput.fill("Toolbar text");
  await page.locator(".canvas-control-object").last().click();
  await expect(toolbar.getByRole("combobox", { name: "Selected text font" })).toBeVisible();
  await expectSingleRow();

  const imagePng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=", "base64");
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "toolbar-test.png", mimeType: "image/png", buffer: imagePng });
  const image = page.locator('.canvas-control-object[data-object-id^="image-"]').last();
  await expect(image).toBeVisible();
  await image.click();
  await expect(toolbar.getByRole("button", { name: "Crop" })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "Image Settings" })).toBeVisible();
  await expectSingleRow();
});

test("page tabs keep independent text through switching and QPM save/open", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop page rail workflow.");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
    window.confirm = () => true;
  });
  await page.goto("/");
  await expect(page.locator(".poster-canvas")).toBeVisible();

  const tabs = page.locator(".workspace-page-tabs .page-tabs");
  await expect(tabs).toBeVisible();

  async function addText(value) {
    const addMenu = page.locator("#editor-menu-add");
    if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
    await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
    const textTab = page.getByRole("tab", { name: "text" });
    if (await textTab.count() && await textTab.getAttribute("aria-selected") !== "true") await textTab.click();
    const textAccordion = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Text$/ }) });
    if (await textAccordion.count() && !(await textAccordion.evaluate((element) => element.open))) await textAccordion.locator("summary").click();
    const input = page.locator("#poster-text");
    await expect(input).toBeVisible();
    await input.fill(value);
    await expect(page.locator(".canvas-text-fill").last()).toHaveText(value);
    return page.locator(".canvas-art-object").count();
  }

  await addText("First page artwork");
  await tabs.getByRole("button", { name: "Add Page" }).click();
  await expect(tabs.locator(".page-tab")).toHaveCount(2);
  await expect(tabs.locator('.page-tab[aria-selected="true"]')).toHaveAccessibleName("Page 2");
  await expect(page.locator(".canvas-art-object")).toHaveCount(0);
  await expect(page.locator('.editor-command-bar button[aria-label="Undo"]')).toBeDisabled();
  await addText("Second page artwork");
  await expect(page.locator(".canvas-art-object")).toHaveCount(1);

  await tabs.getByRole("tab", { name: "Page 1" }).click();
  await expect(page.locator(".canvas-text-fill").last()).toHaveText("First page artwork");
  await page.locator('.editor-command-bar button[aria-label="Undo"]').click();
  await expect(page.locator(".canvas-text-fill").last()).not.toHaveText("First page artwork");
  await expect(page.locator('.editor-command-bar button[aria-label="Redo"]')).toBeEnabled();
  await page.locator('.editor-command-bar button[aria-label="Redo"]').click();
  await expect(page.locator(".canvas-text-fill").last()).toHaveText("First page artwork");
  await tabs.getByRole("tab", { name: "Page 2" }).click();
  await expect(page.locator(".canvas-text-fill").last()).toHaveText("Second page artwork");

  const savePromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await savePromise;
  const projectPath = testInfo.outputPath("multipage-roundtrip.qpm");
  await download.saveAs(projectPath);
  const wrapper = JSON.parse(await fs.readFile(projectPath, "utf8"));
  expect(wrapper.format).toBe("qadri-poster-maker-project");
  expect(wrapper.project.pages).toHaveLength(2);
  expect(wrapper.project.objects.map((object) => object.text)).toContain("Second page artwork");
  expect(wrapper.project.pages.find((entry) => String(entry.id) === String(wrapper.project.currentPageId))?.objects).toEqual([]);
  expect(wrapper.project.pages.map((entry) => entry.objects.map((object) => object.text).filter(Boolean))).toContainEqual(["First page artwork"]);

  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
  await expect(page.locator(".canvas-text-fill").last()).toHaveText("Second page artwork");
  expect(errors).toEqual([]);
});

test("mobile Add Page tab is tappable above the fixed bottom menu bar", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile tap verification.");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();

  const tabs = page.locator(".workspace-page-tabs .page-tabs");
  await expect(tabs.locator(".page-tab")).toHaveCount(1);
  const addPage = tabs.locator(".page-tab-add:visible");
  await expect(addPage).toBeVisible();

  // The button center must hit the button itself, not the fixed bottom menu bar.
  const hitIsButton = await addPage.evaluate((element) => {
    const r = element.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit === element || element.contains(hit);
  });
  expect(hitIsButton).toBe(true);

  await addPage.tap();
  await expect(tabs.locator(".page-tab")).toHaveCount(2);
  await expect(tabs.getByRole("tab", { name: "Page 2" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});
