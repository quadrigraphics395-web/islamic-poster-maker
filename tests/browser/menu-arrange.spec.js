import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  await page.evaluate(() => {
    Element.prototype.setPointerCapture = function () { /* no-op for synthetic events */ };
  });
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function canvasPoint(page, fx, fy) {
  const box = await page.locator(".poster-canvas").boundingBox();
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

async function drawRectangle(page, x1, y1, x2, y2) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const a = await canvasPoint(page, x1, y1);
  const b = await canvasPoint(page, x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
  await page.waitForTimeout(150);
}

async function readObjects(page) {
  return page.locator(".canvas-control-object").evaluateAll((elements) => elements
    .filter((el) => el.dataset.objectId)
    .map((el) => ({
      id: el.dataset.objectId,
      left: Number.parseFloat(el.style.left),
      top: Number.parseFloat(el.style.top),
      width: Number.parseFloat(el.style.width),
      height: Number.parseFloat(el.style.height),
    })));
}

async function clickAt(page, fx, fy, { shift = false } = {}) {
  const point = await canvasPoint(page, fx, fy);
  if (shift) await page.keyboard.down("Shift");
  try {
    await page.mouse.click(point.x, point.y);
  } finally {
    if (shift) await page.keyboard.up("Shift");
  }
  await page.waitForTimeout(150);
}

async function openArrange(page) {
  const menu = page.locator("#editor-menu-arrange");
  if (!(await menu.evaluate((el) => el.open))) await menu.locator("summary").click();
  await expect(menu).toHaveAttribute("open", "");
}

test.describe("Arrange menu and mobile alignment controls", () => {
  test("desktop: menus no longer misplace commands and expose the new Arrange actions", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop menu placement.");
    await openEditor(page);

    await page.locator("#editor-menu-more > summary").click();
    const view = page.locator("#editor-menu-more .editor-menu-panel");
    for (const absent of ["Page Setup", "Flower Gallery", "Open Vector Drawing Tools", "Arrange & Layers", "Selected Object Properties", "Background color", "Clear / Reset Poster"]) {
      await expect(view.getByRole("button", { name: absent })).toHaveCount(0);
    }
    for (const present of ["Zoom In", "Zoom Out", "Zoom to 100%", "Fit Selection", "Fit Drawing", "Fit Workspace", "Full Screen"]) {
      await expect(view.getByRole("button", { name: present, exact: true })).toBeVisible();
    }
    await page.locator("#editor-menu-more > summary").click();

    await page.locator("#editor-menu-project > summary").click();
    const file = page.locator("#editor-menu-project .editor-menu-panel");
    for (const name of ["Export JPG", "Export SVG", "Export PDF", "New Document", "Open Document", "Clear / Reset Poster"]) {
      await expect(file.getByRole("button", { name })).toBeVisible();
    }
    await expect(file.locator('input[aria-label="Background color"]')).toBeVisible();
    await page.locator("#editor-menu-project > summary").click();

    await page.locator("#editor-menu-add > summary").click();
    const object = page.locator("#editor-menu-add .editor-menu-panel");
    for (const name of ["Duplicate Selected", "Group", "Lock Selected", "Convert to Curves", "Selected Object Properties"]) {
      await expect(object.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(object.locator("button", { hasText: "Flower Gallery" })).toHaveCount(1);
    await page.locator("#editor-menu-add > summary").click();

    await page.locator("#editor-menu-vector > summary").click();
    const vector = page.locator("#editor-menu-vector .editor-menu-panel");
    await expect(vector.getByRole("button", { name: "Open Vector Drawing Tools" })).toBeVisible();
    await page.locator("#editor-menu-vector > summary").click();

    await openArrange(page);
    const arrange = page.locator("#editor-menu-arrange .editor-menu-panel");
    for (const name of ["Align Left", "Center", "Align Right", "Align Top", "Align Bottom", "Center on Page", "Flip H", "Flip V", "Rotate 90°", "Rotate -90°"]) {
      await expect(arrange.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(arrange.locator(".arrange-arrow-grid")).toBeHidden();
  });

  test("desktop: Arrange aligns single and multi selections and rotates", async ({ page }, testInfo) => {
    test.setTimeout(60000);
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop alignment.");
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.5, 0.6);
    let objects = await readObjects(page);
    const first = objects.at(-1);
    expect(first).toBeDefined();

    await openArrange(page);
    await page.locator("#editor-menu-arrange").getByRole("button", { name: "Align Left", exact: true }).click();
    await page.waitForTimeout(250);
    objects = await readObjects(page);
    const leftAligned = objects.at(-1);
    expect(Math.abs((leftAligned.left - leftAligned.width / 2))).toBeLessThanOrEqual(2);

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
    await drawRectangle(page, 0.6, 0.25, 0.9, 0.6);
    objects = await readObjects(page);
    const rectA = objects.at(-2);
    const rectB = objects.at(-1);
    await page.locator("#editor-menu-edit > summary").click();
    await page.locator("#editor-menu-edit").getByRole("button", { name: "Select All", exact: true }).click();
    await expect(page.locator(".canvas-object.is-selected, .canvas-control-object.is-selected")).toHaveCount(2);
    await openArrange(page);
    await page.locator("#editor-menu-arrange").getByRole("button", { name: "Center", exact: true }).click();
    await page.waitForTimeout(250);
    objects = await readObjects(page);
    const a = objects.find((o) => o.id === rectA.id);
    const b = objects.find((o) => o.id === rectB.id);
    expect(Math.abs((a.left - a.width / 2) - (b.left - b.width / 2))).toBeLessThanOrEqual(0.5);

    await openArrange(page);
    await page.locator("#editor-menu-arrange").getByRole("button", { name: "Rotate 90°", exact: true }).click();
    await page.waitForTimeout(250);
    objects = await readObjects(page);
    expect(objects.some((o) => o.id === rectA.id)).toBe(true);
  });

  test("mobile: Arrange arrow grid is visible and aligns", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile arrows.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3, 0.6, 0.7);
    const objects = await readObjects(page);
    const rect = objects.at(-1);
    expect(rect).toBeDefined();

    const menu = page.locator("#editor-menu-arrange");
    if (!(await menu.evaluate((el) => el.open))) await menu.locator("summary").click();
    const grid = menu.locator(".arrange-arrow-grid");
    await expect(grid).toBeVisible();
    await grid.getByRole("button", { name: "Align left" }).click();
    await page.waitForTimeout(250);
    const after = (await readObjects(page)).at(-1);
    expect(Math.abs(after.left - after.width / 2)).toBeLessThanOrEqual(2);
  });

  test("desktop: Text menu formatting controls work with a text object", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop text menu.");
    await openEditor(page);
    await page.locator("#editor-menu-add > summary").click();
    await page.locator("#editor-menu-add").getByRole("button", { name: "Add Text", exact: true }).click();
    await page.waitForTimeout(500);
    await page.locator("#editor-menu-text > summary").click();
    const panel = page.locator("#editor-menu-text .editor-menu-panel");
    await expect(panel.getByRole("button", { name: "Bold", exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Convert to Curves", exact: true })).toBeVisible();
    await expect(panel.getByLabel("Text font size")).toBeVisible();
    await expect(panel.getByLabel("Text line spacing")).toBeVisible();
    await expect(panel.getByLabel("Text color")).toBeVisible();
    await panel.getByRole("button", { name: "Bold", exact: true }).click();
    await page.waitForTimeout(200);
    await page.keyboard.press("Escape");
    await page.locator("#editor-menu-text > summary").click();
    await expect(page.locator("#editor-menu-text .editor-menu-panel").getByRole("button", { name: "Bold", exact: true })).toHaveAttribute("aria-pressed", "true");
  });
});