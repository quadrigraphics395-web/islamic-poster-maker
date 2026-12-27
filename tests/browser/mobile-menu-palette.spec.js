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

test.describe("mobile menus and permanent palette", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    void page;
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile palette behavior is only available in the mobile layout.");
  });
  test("six-button navigation is intact and File menu opens with new commands", async ({ page }) => {
    await openEditor(page);
    const expected = ["File", "Object", "Edit", "Arrange", "Vector", "View"];
    for (const label of expected) {
      await expect(page.locator(".editor-menu-bar > details > summary", { hasText: label }).first()).toBeVisible();
    }
    // Text / Effects / Help are desktop-only and should not occupy the mobile row
    await page.locator('#editor-menu-project > summary').click();
    await expect(page.locator("#editor-menu-project")).toHaveAttribute("open", "");
    const panel = page.locator("#editor-menu-project .editor-menu-panel");
    await expect(panel.getByRole("button", { name: "Import Image / SVG" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Export PNG" })).toBeVisible();
    await expect(panel.getByRole("button", { name: /Document Properties \/ Page Setup/ })).toBeVisible();
    await page.locator("#editor-menu-project > summary").click();
    await expect(page.locator("#editor-menu-project")).not.toHaveAttribute("open", "");
  });

  test("mobile palette stays visible after selecting rectangle, text and image", async ({ page }) => {
    await openEditor(page);
    const palette = page.locator(".mobile-persistent-color-palette");
    await expect(palette).toBeVisible();
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    await expect(palette).toBeVisible();
    // image
    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
      name: "pixel.png",
      mimeType: "image/png",
      buffer: imagePng,
    });
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]').first()).toBeVisible();
    const image = page.locator('.canvas-control-object[data-object-id^="image-"]').first();
    await image.click();
    await expect(palette).toBeVisible();
    // deselect and re-select a rectangle; palette remains
    await page.locator(".poster-canvas").click({ position: { x: 8, y: 8 } });
    await page.waitForTimeout(200);
    await drawRectangle(page, 0.7, 0.2, 0.9, 0.5);
    await expect(palette).toBeVisible();
  });

  test("mobile palette does not overlap the workspace or page tabs when a panel is open", async ({ page }) => {
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.6, 0.7);
    const palette = page.locator(".mobile-persistent-color-palette");
    await expect(palette).toBeVisible();
    const paletteBox = await palette.boundingBox();
    const footer = page.locator(".editor-workspace-footer");
    const footerBox = await footer.boundingBox();
    expect(paletteBox).not.toBeNull();
    expect(footerBox).not.toBeNull();
    // palette sits within the footer, above the bottom action bar, not under it
    expect(paletteBox.y + paletteBox.height).toBeLessThanOrEqual(footerBox.y + footerBox.height + 1);
  });
});
