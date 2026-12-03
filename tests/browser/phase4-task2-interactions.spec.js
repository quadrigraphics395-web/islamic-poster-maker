import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function openObjectMenu(page) {
  const menu = page.locator("#editor-menu-add");
  if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
  return menu;
}

async function activateTextTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = await openObjectMenu(page);
    await menu.getByRole("button", { name: "Text Tool", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Text tool", exact: true }).click();
  }
}

async function activateRectangleTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-vector");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Rectangle", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Rectangle tool" }).click();
  }
}

async function tapWorkspace(page, point) {
  if (page.viewportSize().width <= 600) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

async function openTextAccordion(page, title) {
  const section = page.locator(".properties-panel details.text-section").filter({
    has: page.locator("summary").filter({ hasText: new RegExp(`^${title}$`) }),
  });
  if (!(await section.evaluate((element) => element.open))) await section.locator("summary").click();
}

test("Text Tool creates and edits Urdu text at the clicked pasteboard position", async ({ page }) => {
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const point = {
    x: pageBox.x - Math.min(18, (pageBox.x - wrapBox.x) * 0.6),
    y: pageBox.y + pageBox.height * 0.55,
  };
  expect(point.x).toBeGreaterThan(wrapBox.x + 5);
  const expectedX = (point.x - pageBox.x) / pageBox.width * 100;
  const expectedY = (point.y - pageBox.y) / pageBox.height * 100;

  await activateTextTool(page);
  await tapWorkspace(page, point);
  const editor = page.locator("[data-canvas-text-editor]");
  await expect(editor).toBeVisible();
  const editorContainer = page.locator(".canvas-text-editor-container");
  await expect.poll(() => editorContainer.evaluate((element) => Number.parseFloat(element.style.left))).toBeCloseTo(expectedX, 1);
  await expect.poll(() => editorContainer.evaluate((element) => Number.parseFloat(element.style.top))).toBeCloseTo(expectedY, 1);
  await expect(editor).toBeVisible();
  await editor.fill("خوبصورت اردو خطاطی");
  await editor.press("Escape");
  const object = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  await expect(object).toBeVisible();
  await expect.poll(() => object.evaluate((element) => Number.parseFloat(element.style.left))).toBeCloseTo(expectedX, 1);
  await expect.poll(() => object.evaluate((element) => Number.parseFloat(element.style.top))).toBeCloseTo(expectedY, 1);
  await openTextAccordion(page, "Font");
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  await expect(object.locator(".canvas-text-fill")).toHaveText("خوبصورت اردو خطاطی");
  await expect.poll(() => object.locator(".canvas-text-fill").evaluate((element) => getComputedStyle(element).direction)).toBe("rtl");

  await openTextAccordion(page, "Text");
  await page.locator("#poster-text").fill("English pasteboard text");
  await expect(object.locator(".canvas-text-fill")).toHaveText("English pasteboard text");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("image and editable SVG drops use their actual pasteboard coordinates", async ({ page }) => {
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const imagePoint = {
    x: pageBox.x - Math.min(18, (pageBox.x - wrapBox.x) * 0.6),
    y: pageBox.y + pageBox.height * 0.55,
  };
  const imageDrop = await page.evaluate(({ x, y }) => new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    canvas.toBlob((blob) => {
      const pageRect = document.querySelector(".poster-canvas").getBoundingClientRect();
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([blob], "pasteboard.png", { type: "image/png" }));
      const event = new DragEvent("drop", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer });
      document.querySelector(".canvas-wrap").dispatchEvent(event);
      resolve({ handled: event.defaultPrevented, expectedX: (event.clientX - pageRect.left) / pageRect.width * 100 });
    }, "image/png");
  }), imagePoint);
  expect(imageDrop.handled).toBe(true);

  const image = page.locator('.canvas-art-object[data-object-id^="image-"]').last();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => Number.parseFloat(element.style.left))).toBeCloseTo(imageDrop.expectedX, 2);
  await expect.poll(() => image.locator("img").evaluate((element) => element.naturalWidth)).toBe(1);

  const svgPoint = {
    x: pageBox.x + pageBox.width * 0.55,
    y: pageBox.y - Math.min(18, (pageBox.y - wrapBox.y) * 0.6),
  };
  const svgDrop = await page.evaluate(({ x, y }) => {
    const pageRect = document.querySelector(".poster-canvas").getBoundingClientRect();
    const source = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" fill="#d5ad62"/></svg>';
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([source], "pasteboard.svg", { type: "image/svg+xml" }));
    const event = new DragEvent("drop", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer });
    document.querySelector(".canvas-wrap").dispatchEvent(event);
    return { handled: event.defaultPrevented, expectedY: (event.clientY - pageRect.top) / pageRect.height * 100 };
  }, svgPoint);
  expect(svgDrop.handled).toBe(true);

  const vector = page.locator('.canvas-art-object[data-object-id^="svg-"]').last();
  await expect(vector).toBeVisible();
  await expect.poll(() => vector.evaluate((element) => Number.parseFloat(element.style.top))).toBeCloseTo(svgDrop.expectedY, 2);
});

test("duplicate, copy, and paste preserve off-page coordinates and undo history", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Keyboard editing regression runs on desktop Edge.");
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const start = { x: pageBox.x - Math.min(20, (pageBox.x - wrapBox.x) * 0.6), y: pageBox.y + pageBox.height * 0.5 };
  const end = { x: pageBox.x - 3, y: start.y + 18 };
  await activateRectangleTool(page);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();

  const original = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(original).toBeVisible();
  await page.getByLabel("Selected object X position").fill("130");
  await page.getByLabel("Selected object X position").blur();
  await expect.poll(() => original.evaluate((element) => Number.parseFloat(element.style.left))).toBe(130);

  const editMenu = page.locator("#editor-menu-edit");
  if (!(await editMenu.evaluate((element) => element.open))) await editMenu.locator("summary").click();
  await editMenu.getByRole("button", { name: "Duplicate Selected", exact: true }).click();
  const duplicateObject = page.locator('.canvas-control-object[data-object-id^="copy-"]').last();
  await expect(duplicateObject).toBeVisible();
  await expect.poll(() => duplicateObject.evaluate((element) => Number.parseFloat(element.style.left))).toBe(135);

  await page.keyboard.press("Control+C");
  await page.keyboard.press("Control+V");
  const pastedObject = page.locator('.canvas-control-object[data-object-id^="paste-"]').last();
  await expect(pastedObject).toBeVisible();
  await expect.poll(() => pastedObject.evaluate((element) => Number.parseFloat(element.style.left))).toBe(140);
  await page.keyboard.press("Control+Z");
  await expect(pastedObject).toHaveCount(0);
  await page.keyboard.press("Control+Y");
  await expect(pastedObject).toBeVisible();
  await expect.poll(() => pastedObject.evaluate((element) => Number.parseFloat(element.style.left))).toBe(140);
});

test("QPM save and reopen keep pasteboard text editable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "QPM download and reopen workflow runs on desktop Edge.");
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  });
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const point = { x: pageBox.x - Math.min(18, (pageBox.x - wrapBox.x) * 0.6), y: pageBox.y + pageBox.height * 0.6 };
  await activateTextTool(page);
  await tapWorkspace(page, point);
  const editor = page.locator("[data-canvas-text-editor]");
  await editor.fill("QPM pasteboard text");
  await editor.press("Escape");

  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.qpm$/i);
  const projectPath = testInfo.outputPath("pasteboard.qpm");
  await download.saveAs(projectPath);
  const saved = JSON.parse(await fs.readFile(projectPath, "utf8"));
  const savedText = saved.project.objects.find((object) => object.type === "text" && object.text === "QPM pasteboard text");
  expect(savedText.x).toBeLessThan(0);

  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
  const reopened = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  await expect(reopened).toBeVisible();
  await expect(reopened.locator(".canvas-text-fill")).toHaveText("QPM pasteboard text");
  expect(Number.parseFloat(await reopened.evaluate((element) => element.style.left))).toBeLessThan(0);
  await reopened.click();
  await openTextAccordion(page, "Text");
  await page.locator("#poster-text").fill("Edited after QPM reopen");
  await expect(reopened.locator(".canvas-text-fill")).toHaveText("Edited after QPM reopen");
});

test("local recovery restores an editable off-page object after refresh", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Local recovery prompt regression runs on desktop Edge.");
  await openEditor(page);
  await page.evaluate(() => localStorage.removeItem("qadri-poster-maker.recovery.v1"));
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const point = { x: pageBox.x - Math.min(18, (pageBox.x - wrapBox.x) * 0.6), y: pageBox.y + pageBox.height * 0.6 };
  await activateTextTool(page);
  await tapWorkspace(page, point);
  const editor = page.locator("[data-canvas-text-editor]");
  await editor.fill("Recovered pasteboard text");
  await editor.press("Escape");
  await expect.poll(() => page.evaluate(() => {
    const record = JSON.parse(localStorage.getItem("qadri-poster-maker.recovery.v1") ?? "null");
    const hasText = (objects = []) => objects.some((object) => object.type === "text" && object.text === "Recovered pasteboard text");
    return Boolean(hasText(record?.project?.objects)
      && record?.project?.pages?.some((savedPage) => hasText(savedPage.objects)));
  })).toBe(true);

  page.on("dialog", (dialog) => { void dialog.accept(); });
  await page.reload();
  const recovered = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  await expect(recovered).toBeVisible();
  await expect(recovered.locator(".canvas-text-fill")).toHaveText("Recovered pasteboard text");
  expect(Number.parseFloat(await recovered.evaluate((element) => element.style.left))).toBeLessThan(0);
  await recovered.click();
  await openTextAccordion(page, "Text");
  await page.locator("#poster-text").fill("Recovery remains editable");
  await expect(recovered.locator(".canvas-text-fill")).toHaveText("Recovery remains editable");
});
