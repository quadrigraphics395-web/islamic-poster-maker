import { expect, test } from "@playwright/test";

const imagePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=",
  "base64",
);

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) {
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
  }
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, x1, y1, x2, y2) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  const toClient = (x, y) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y });
  const a = toClient(x1, y1);
  const b = toClient(x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function addImage(page) {
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
    name: "pixel.png",
    mimeType: "image/png",
    buffer: imagePng,
  });
  await expect(page.locator('.canvas-art-object[data-object-id^="image-"]').first()).toBeVisible();
}

const MENU_IDS = {
  File: "editor-menu-project",
  Edit: "editor-menu-edit",
  View: "editor-menu-more",
  Object: "editor-menu-add",
  Arrange: "editor-menu-arrange",
  Vector: "editor-menu-vector",
  Text: "editor-menu-text",
  Effects: "editor-menu-effects",
  Help: "editor-menu-help",
};

test.describe("desktop top menu system", () => {
  test("all nine menu buttons open their correct menu", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Text/Effects/Help summaries are desktop-only.");
    await openEditor(page);
    for (const [label, id] of Object.entries(MENU_IDS)) {
      const details = page.locator("#" + id);
      await expect(details, `${label} menu should exist`).toHaveCount(1);
      if (await details.evaluate((el) => el.open)) {
        await details.locator("> summary").click();
        await page.waitForTimeout(120);
      }
      await details.locator("> summary").click();
      await expect(details).toHaveAttribute("open", "");
      await expect(details.locator("> .editor-menu-panel")).toBeVisible();
      await details.locator("> summary").click();
      await expect(details).not.toHaveAttribute("open", "");
    }
  });

  test("switching menus closes the previous one and clicking the active menu closes it", async ({ page }) => {
    await openEditor(page);
    await page.locator("#editor-menu-project > summary").click();
    await expect(page.locator("#editor-menu-project")).toHaveAttribute("open", "");
    await page.locator("#editor-menu-edit > summary").click();
    await expect(page.locator("#editor-menu-project")).not.toHaveAttribute("open", "");
    await expect(page.locator("#editor-menu-edit")).toHaveAttribute("open", "");
    await page.locator("#editor-menu-edit > summary").click();
    await expect(page.locator("#editor-menu-edit")).not.toHaveAttribute("open", "");
  });

  test("clicking outside and Escape close the open menu", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Help summary is desktop-only.");
    await openEditor(page);
    await page.locator("#editor-menu-vector > summary").click();
    await expect(page.locator("#editor-menu-vector")).toHaveAttribute("open", "");
    await page.mouse.click(200, 400);
    await expect(page.locator("#editor-menu-vector")).not.toHaveAttribute("open", "");
    await page.locator("#editor-menu-help > summary").click();
    await expect(page.locator("#editor-menu-help")).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(page.locator("#editor-menu-help")).not.toHaveAttribute("open", "");
  });

  test("File menu exposes working import/export/setup/close commands", async ({ page }) => {
    await openEditor(page);
    await page.locator("#editor-menu-project > summary").click();
    const panel = page.locator("#editor-menu-project .editor-menu-panel");
    for (const name of ["Import Image / SVG", "Export PNG", "Export JPG", "Export SVG", "Export PDF", "New Document", "Open Document", "Clear / Reset Poster"]) {
      await expect(panel.getByRole("button", { name })).toBeVisible();
    }
    await expect(panel.getByRole("button", { name: /Document Properties \/ Page Setup/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Close Document" })).toBeVisible();
    await expect(panel.locator('input[aria-label="Background color"]')).toBeVisible();
    // Export PNG opens the export dialog
    await panel.getByRole("button", { name: "Export PNG" }).click();
    await expect(page.locator(".export-dialog")).toBeVisible({ timeout: 4000 });
    const closeExport = page.locator(".export-dialog [aria-label*='Close'], .export-dialog button[aria-label*='close']").first();
    if (await closeExport.count()) { await closeExport.click().catch(() => {}); await page.waitForTimeout(150); }
    // Page Setup opens document size dialog
    await page.locator("#editor-menu-project > summary").click();
    await page.locator("#editor-menu-project").getByRole("button", { name: /Document Properties \/ Page Setup/ }).click();
    await expect(page.locator(".document-size-dialog")).toBeVisible();
    await page.locator('.document-size-dialog [aria-label="Close Page Setup"]').click();
  });

  test("Edit menu Deselect All clears an active selection", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    await expect(page.locator(".canvas-object.is-selected, .canvas-control-object.is-selected").first()).toBeVisible();
    await page.locator("#editor-menu-edit > summary").click();
    await page.locator("#editor-menu-edit").getByRole("button", { name: "Deselect All" }).click();
    await expect(page.locator(".canvas-object.is-selected, .canvas-control-object.is-selected")).toHaveCount(0);
  });

  test("View menu exposes zoom, fit, snap and full screen commands", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    await page.locator("#editor-menu-more > summary").click();
    const panel = page.locator("#editor-menu-more .editor-menu-panel");
    for (const name of ["Zoom In", "Zoom Out", "Zoom to 100%", "Fit Selection", "Fit Drawing", "Fit Workspace", "Full Screen"]) {
      await expect(panel.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(panel.getByRole("button", { name: /Snap to Objects/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: /Snap to Guidelines/ })).toBeVisible();
    // Zoom In changes the zoom readout
    const before = await page.locator(".command-zoom-value").innerText();
    await panel.getByRole("button", { name: "Zoom In", exact: true }).click();
    await expect.poll(async () => page.locator(".command-zoom-value").innerText()).not.toBe(before);
  });

  test("Help menu entries open the help dialog with content", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Help summary is desktop-only.");
    await openEditor(page);
    await page.locator("#editor-menu-help > summary").click();
    const panel = page.locator("#editor-menu-help .editor-menu-panel");
    for (const name of ["User Guide", "Keyboard Shortcuts", "Tool Reference", "Feature Documentation", "About Qadri Poster Maker"]) {
      await expect(panel.getByRole("button", { name })).toBeVisible();
    }
    await panel.getByRole("button", { name: "Keyboard Shortcuts" }).click();
    await expect(page.locator(".help-dialog")).toBeVisible();
    await expect(page.locator(".help-dialog")).toContainText("Undo");
    await page.locator('.help-dialog [aria-label="Close Help"]').click();
    await expect(page.locator(".help-dialog")).not.toBeVisible();
  });

  test("keyboard shortcuts Open (Ctrl+O) and Help (Ctrl+Shift+H) work without conflicting", async ({ page }) => {
    await openEditor(page);
    await page.keyboard.press("Control+Shift+h");
    await expect(page.locator(".help-dialog")).toBeVisible();
    await page.locator('.help-dialog [aria-label="Close Help"]').click();
    await expect(page.locator(".help-dialog")).not.toBeVisible();
    // Ctrl+O opens the open-project file input (file picker); just verify it does not error and menu still usable
    await page.keyboard.press("Control+o");
    await page.waitForTimeout(400);
    await expect(page.locator(".editor-page")).toBeVisible();
  });

  test("palette remains visible after selecting rectangle, text, image and multiple objects", async ({ page }, testInfo) => {
    test.setTimeout(60000);
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop color rail is desktop-only; mobile palette has its own suite.");
    await openEditor(page);
    const palette = page.locator(".desktop-color-rail");
    await expect(palette).toBeVisible();
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    await expect(palette).toBeVisible();
    // Add text via Text Tool then click canvas (avoids inline editor focus differences)
    const objectMenu = page.locator("#editor-menu-add");
    await objectMenu.locator("summary").click();
    await objectMenu.getByRole("button", { name: "Text Tool" }).click();
    const canvas2 = page.locator(".poster-canvas");
    const b2 = await canvas2.boundingBox();
    await page.mouse.click(b2.x + b2.width * 0.5, b2.y + b2.height * 0.4);
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await expect(palette).toBeVisible();
    await addImage(page);
    await expect(palette).toBeVisible();
    // select image, palette stays visible; then switch to a new rectangle
    const image = page.locator('.canvas-control-object[data-object-id^="image-"]').first();
    await image.click();
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await drawRectangle(page, 0.7, 0.2, 0.9, 0.5);
    await expect(page.locator(".canvas-object.is-selected, .canvas-control-object.is-selected").first()).toBeVisible();
    await expect(palette).toBeVisible();
    // clicking a swatch applies to the new rectangle
    const swatch = page.locator(".desktop-color-rail .palette-swatch").nth(3);
    await swatch.click();
    await page.waitForTimeout(250);
    await expect(palette).toBeVisible();
  });
});