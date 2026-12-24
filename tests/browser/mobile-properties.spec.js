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

async function addText(page) {
  const menu = page.locator("#editor-menu-add");
  if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
  await menu.getByRole("button", { name: "Add Text", exact: true }).click();
  const editor = page.locator("#poster-text");
  await expect(editor).toBeVisible();
  await editor.fill("Mobile property test");
  await editor.blur();
}

async function deselect(page) {
  await page.locator(".poster-canvas").click({ position: { x: 8, y: 8 } });
}

async function mobileOnly() {
  test.skip(test.info().project.name !== "mobile-edge-emulated", "Mobile viewport only");
}

test.describe("mobile contextual property bar", () => {
  test("shows Image controls and disappears with no reserved area on deselect", async ({ page }) => {
    await mobileOnly();
    await openEditor(page);
    const footer = page.locator(".editor-workspace-footer");
    const palette = page.locator(".mobile-persistent-color-palette");
    const toolbox = page.getByRole("complementary", { name: "Drawing and editing tools" });
    const idleFooter = await footer.boundingBox();
    const idlePalette = await palette.boundingBox();
    const idleToolbox = await toolbox.boundingBox();

    await addImage(page);
    const image = page.locator('.canvas-control-object[data-object-id^="image-"]').first();
    await image.click();
    const docker = page.locator(".properties-docker.is-mobile-context-properties");
    await expect(docker).toBeVisible();
    await expect(docker).toContainText("Image");
    await expect(docker.locator("#image-size")).toBeVisible();
    await expect(docker.locator("#image-rotation")).toBeVisible();
    await expect(docker.locator("#image-opacity")).toBeVisible();
    await expect(docker.locator(".mobile-boolean-bar")).toHaveCount(0);

    await deselect(page);
    await expect(page.locator(".properties-docker")).not.toBeVisible();
    const afterFooter = await footer.boundingBox();
    const afterPalette = await palette.boundingBox();
    const afterToolbox = await toolbox.boundingBox();
    expect(afterFooter).toEqual(idleFooter);
    expect(afterPalette).toEqual(idlePalette);
    expect(afterToolbox).toEqual(idleToolbox);
  });

  test("shows Text controls and opens the Font section on demand", async ({ page }) => {
    await mobileOnly();
    await openEditor(page);
    await addText(page);
    const docker = page.locator(".properties-docker.is-mobile-context-properties");
    await expect(docker).toBeVisible();
    await expect(docker.locator("#poster-text")).toBeVisible();
    const fontSection = docker.locator("details:has(summary:text-is('Font'))");
    if (!(await fontSection.evaluate((element) => element.open))) {
      await fontSection.locator("summary").click();
    }
    await expect(docker.locator("#font-family")).toBeVisible();
    await expect(docker.locator("#font-size")).toBeVisible();
  });

  test("shows Shape controls including fill, stroke, width and height sliders", async ({ page }) => {
    await mobileOnly();
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
    await shape.click();
    const docker = page.locator(".properties-docker.is-mobile-context-properties");
    await expect(docker).toBeVisible();
    const shapeSection = docker.locator("details:has(summary:text-is('Shape'))");
    await expect(shapeSection).toBeVisible();
    await expect.poll(() => shapeSection.evaluate((element) => element.open)).toBe(true);
    await expect(docker.locator("#shape-width")).toBeVisible();
    await expect(docker.locator("#shape-height")).toBeVisible();
    await expect(docker.locator("#custom-stroke-width")).toBeVisible();
    await expect(docker.locator("#vector-fill-opacity")).toBeVisible();
    await expect(docker.locator('input[type="color"]').first()).toBeVisible();
    await expect(docker.locator(".mobile-boolean-bar")).toHaveCount(0);
  });

  test("rotation controls appear only in rotation mode and hide on exit or deselect", async ({ page }) => {
    await mobileOnly();
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
    await deselect(page);
    const box = await shape.boundingBox();
    const point = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 };

    await page.mouse.click(point.x, point.y);
    await expect(page.locator(".properties-docker.is-mobile-context-properties")).toBeVisible();
    await expect(page.locator(".rotation-handle")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reset rotation pivot to center" })).toBeHidden();

    await page.mouse.click(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator(".rotation-handle")).toHaveCount(4);
    await expect(page.locator(".pivot-handle")).toBeVisible();
    await expect(page.locator('.skew-handle[aria-label="Skew horizontally"]')).toBeVisible();
    await expect(page.locator('.skew-handle[aria-label="Skew vertically"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset rotation pivot to center" })).toBeVisible();

    await page.mouse.click(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator(".rotation-handle")).toHaveCount(0);
    await expect(page.locator(".pivot-handle")).toBeHidden();
    await expect(page.getByRole("button", { name: "Reset rotation pivot to center" })).toBeHidden();
    await expect(page.locator(".properties-docker.is-mobile-context-properties")).toBeVisible();

    await deselect(page);
    await expect(page.locator(".properties-docker")).not.toBeVisible();
    await expect(page.locator(".rotation-handle")).toHaveCount(0);
  });

  test("multi-select exposes Boolean operations and Weld merges the shapes", async ({ page }) => {
    test.setTimeout(60000);
    await mobileOnly();
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    await drawRectangle(page, 0.4, 0.4, 0.8, 0.85);
    const shapes = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    await expect(shapes).toHaveCount(2);
    await deselect(page);

    // Mobile browsers have no Ctrl key, so use the existing Multi-select tool.
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) {
      await vectorMenu.locator("summary").click();
    }
    await vectorMenu.getByRole("button", { name: "Multi-select", exact: true }).click();

    const firstBox = await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().boundingBox();
    const secondBox = await page.locator('.canvas-control-object[data-object-id^="shape-"]').last().boundingBox();
    await page.mouse.click(firstBox.x + firstBox.width * 0.3, firstBox.y + firstBox.height * 0.3);
    await page.mouse.click(secondBox.x + secondBox.width * 0.5, secondBox.y + secondBox.height * 0.5);
    const docker = page.locator(".properties-docker.is-mobile-context-properties");
    await expect(docker).toBeVisible();
    await expect(docker).toContainText("2 objects selected.");
    await expect(docker.locator(".mobile-boolean-bar")).toBeVisible();
    await expect(docker.getByRole("button", { name: "Weld" })).toBeEnabled();
    await docker.getByRole("button", { name: "Weld" }).click();
    const result = page.locator('.canvas-control-object[data-object-id^="boolean-"]');
    await expect(result).toHaveCount(1);
    await expect(page.locator('.canvas-control-object[data-object-id^="shape-"]')).toHaveCount(0);
    await expect(result.locator(".canvas-custom-vector path")).toHaveCount(1);
  });

  for (const width of [320, 360, 375, 390, 414, 430, 600]) {
    test(`property bar is usable and unobtrusive at ${width}px`, async ({ page }) => {
      await mobileOnly();
      await page.setViewportSize({ width, height: 800 });
      await openEditor(page);
      await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
      await page.locator('.canvas-control-object[data-object-id^="shape-"]').last().click();
      const docker = page.locator(".properties-docker.is-mobile-context-properties");
      await expect(docker).toBeVisible();
      const box = await docker.boundingBox();
      expect(box).not.toBeNull();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(800 + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      await expect(page.locator(".mobile-persistent-color-palette")).toBeVisible();
      await expect(page.locator(".mobile-persistent-color-palette").getByLabel("Custom palette fill color")).toBeVisible();
      await expect(page.locator(".workspace-page-tabs")).toBeVisible();
      await expect(page.locator(".workspace-page-tabs").getByRole("button", { name: "Add Page" })).toBeVisible();
      await expect(page.locator(".mobile-action-bar")).toBeVisible();
      await expect(page.locator(".mobile-action-bar button")).toHaveCount(8);
      await expect(page.getByRole("group", { name: "Canvas zoom controls" })).toBeVisible();
      await expect(page.getByRole("complementary", { name: "Drawing and editing tools" })).toBeVisible();
      await expect(docker.locator("#shape-width")).toBeVisible();
      if (width === 390) {
        await page.locator(".mobile-persistent-color-palette").getByLabel("Custom palette fill color").fill("#5d1eaa");
        await expect(page.locator('.canvas-control-object[data-object-id^="shape-"] svg rect').last()).toHaveAttribute("fill", "#5d1eaa");
      }
    });
  }

  test("short-height mobile keeps selection properties, palette, pages, and toolbox accessible", async ({ page }) => {
    await mobileOnly();
    await page.setViewportSize({ width: 390, height: 500 });
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').last().click();
    const docker = page.locator(".properties-docker.is-mobile-context-properties");
    await expect(docker).toBeVisible();
    const box = await docker.boundingBox();
    expect(box).not.toBeNull();
    expect(box.y + box.height).toBeLessThanOrEqual(501);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    await expect(page.locator(".mobile-persistent-color-palette").getByLabel("Custom palette fill color")).toBeVisible();
    await expect(page.locator(".workspace-page-tabs").getByRole("button", { name: "Add Page" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Drawing and editing tools" })).toBeVisible();
  });
});

test.describe("desktop property bar", () => {
  for (const width of [601, 768, 1024, 1366, 1920]) {
    test(`property bar is exactly 42px at ${width}px`, async ({ page }) => {
      test.skip(test.info().project.name !== "desktop-edge", "Desktop only");
      await page.setViewportSize({ width, height: 900 });
      await openEditor(page);
      await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
      await page.locator('.canvas-control-object[data-object-id^="shape-"]').last().click();
      const bar = page.locator(".editor-property-bar");
      await expect(bar).toBeVisible();
      expect((await bar.boundingBox()).height).toBe(42);
      await expect(page.locator(".mobile-action-bar")).toBeHidden();
      await expect(page.getByRole("group", { name: "Canvas zoom controls" })).toBeHidden();
      await expect(page.locator(".mobile-persistent-color-palette")).toBeHidden();
    });
  }
});
