import { expect, test } from "@playwright/test";
import fs from "node:fs";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function uploadImage(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 40;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 64, 40);
    context.fillStyle = "#1a1a1a";
    context.fillRect(10, 8, 44, 24);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
    name: "pixel.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  const image = page.locator('.canvas-art-object[data-object-id^="image-"]').first();
  await expect(image).toBeVisible({ timeout: 20000 });
  return image;
}

async function addRectangle(page) {
  await page.getByLabel("Add shape").click();
  const shapePicker = page.locator(".shape-picker-backdrop");
  await expect(shapePicker).toBeVisible();
  await shapePicker.locator(".shape-picker-option").first().click();
  const shape = page.locator('.canvas-art-object[data-object-id^="shape-"]').first();
  await expect(shape).toBeVisible({ timeout: 20000 });
  return shape;
}

async function addText(page) {
  await page.getByRole("button", { name: "Text tool", exact: true }).click();
  const box = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.4);
  const editor = page.locator("[data-canvas-text-editor]");
  await expect(editor).toBeFocused();
  await editor.fill("Flip me");
  await editor.press("Escape");
  await page.waitForTimeout(300);
  const text = page.locator('.canvas-art-object[data-object-id^="text-"]').first();
  await expect(text).toBeVisible({ timeout: 20000 });
  return text;
}

function selectObject(page, object) {
  return object.click({ force: true });
}

test.describe("Flip (Property Bar)", () => {
  test("image horizontal flip toggles via property bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar coverage.");
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await expect(page.getByLabel("Flip Horizontal")).toBeVisible();
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "false");
    await page.getByLabel("Flip Horizontal").click();
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Flip Horizontal").click();
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "false");
  });

  test("image vertical flip toggles via property bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar coverage.");
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await expect(page.getByLabel("Flip Vertical")).toBeVisible();
    await page.getByLabel("Flip Vertical").click();
    await expect(page.getByLabel("Flip Vertical")).toHaveAttribute("aria-pressed", "true");
  });

  test("vector shape horizontal flip toggles via property bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar coverage.");
    await openEditor(page);
    const shape = await addRectangle(page);
    await selectObject(page, shape);
    await expect(page.getByLabel("Flip Horizontal")).toBeVisible();
    await page.getByLabel("Flip Horizontal").click();
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "true");
  });

  test("text object flips horizontally", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar coverage.");
    await openEditor(page);
    const text = await addText(page);
    await selectObject(page, text);
    await expect(page.getByLabel("Flip Horizontal")).toBeVisible();
    await page.getByLabel("Flip Horizontal").click();
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "true");
  });

  test("multiple objects flip together", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar coverage.");
    await openEditor(page);
    const image = await uploadImage(page);
    const shape = await addRectangle(page);
    // Select all objects (image + shape) via Ctrl+A.
    await page.keyboard.press("Control+a");
    await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(2, { timeout: 10000 });
    await expect(page.getByLabel("Flip Horizontal", { exact: false })).toBeVisible({ timeout: 10000 });
    await page.getByLabel("Flip Horizontal", { exact: false }).click();
    await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(2);
  });
});

test.describe("Undo/Redo after flip", () => {
  test("flip is undoable and redoable", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar coverage.");
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await page.getByLabel("Flip Horizontal").click();
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Control+z");
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Control+Shift+z");
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("Universal Crop", () => {
  test("image crop dialog applies non-destructively", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop crop coverage.");
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await expect(page.getByLabel("Crop selected object")).toBeVisible({ timeout: 10000 });
    await page.getByLabel("Crop selected object").click({ force: true });
    const dialog = page.getByRole("dialog", { name: "Crop image" });
    await expect(dialog).toBeVisible({ timeout: 15000 });
    await expect(dialog.getByText("Original: 64 × 40 px")).toBeVisible({ timeout: 15000 });
    await dialog.getByRole("button", { name: "Apply crop" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(image).toBeVisible();
  });

  test("rectangle crop sets clip and persists in QPM", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop crop coverage.");
    await openEditor(page);
    const shape = await addRectangle(page);
    await selectObject(page, shape);
    await page.getByTitle("Crop — non-destructively crop the selected object").click();
    await expect(page.getByLabel("Crop left %")).toBeVisible({ timeout: 10000 });
    await page.getByLabel("Crop left %").fill("20");
    await page.getByLabel("Crop top %").fill("20");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page.getByLabel("Crop left %")).toHaveCount(0);
    const content = page.locator('.canvas-art-object[data-object-id^="shape-"] .canvas-object-content').first();
    await expect.poll(() => content.evaluate((el) => el.style.clipPath || el.style.webkitClipPath)).toMatch(/inset/);
  });
});

test.describe("Shape Tool - image corner nodes", () => {
  test("four corner nodes appear for an image and a corner can be moved", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shape tool coverage.");
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await page.getByLabel("Shape / Node editing tool").click({ force: true });
    const nodeCount = await page.locator(".image-node").count();
    await expect(nodeCount).toBeGreaterThanOrEqual(4);
    const firstCorner = page.locator(".image-node").first();
    const bounds = await firstCorner.boundingBox();
    await expect(bounds).not.toBeNull();
    // React uses onPointerDown/Move/Up; page.mouse fires mouse events, so dispatch pointer events.
    await page.dispatchEvent(".image-node", "pointerdown", {
      clientX: bounds.x + bounds.width / 2,
      clientY: bounds.y + bounds.height / 2,
      buttons: 1,
      pointerId: 1,
      pointerType: "mouse",
    });
    await page.dispatchEvent(".poster-canvas", "pointermove", {
      clientX: bounds.x + bounds.width / 2 + 30,
      clientY: bounds.y + bounds.height / 2 + 20,
      buttons: 1,
      pointerId: 1,
      pointerType: "mouse",
    });
    await page.dispatchEvent(".poster-canvas", "pointerup", {
      clientX: bounds.x + bounds.width / 2 + 30,
      clientY: bounds.y + bounds.height / 2 + 20,
      buttons: 0,
      pointerId: 1,
      pointerType: "mouse",
    });
    await page.waitForTimeout(300);
    const imageContent = page.locator('.canvas-art-object[data-object-id^="image-"] img.canvas-image').first();
    await expect.poll(() => imageContent.evaluate((el) => el.style.clipPath || el.style.webkitClipPath)).toMatch(/polygon/);
  });
});
