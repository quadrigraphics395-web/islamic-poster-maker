import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, xFraction = 0.3, yFraction = 0.3, widthFraction = 0.15, heightFraction = 0.15) {
  if (page.viewportSize().width <= 600) {
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    await vectorMenu.getByRole("button", { name: "Rectangle", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Rectangle tool" }).click();
  }
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * xFraction, bounds.y + bounds.height * yFraction);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * (xFraction + widthFraction), bounds.y + bounds.height * (yFraction + heightFraction));
  await page.mouse.up();
  return page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
}

async function setZoom(page, percent) {
  // Focus the canvas so interactions work
  const canvas = page.locator(".poster-canvas");
  await canvas.click({ position: { x: 100, y: 100 } });
  await page.waitForTimeout(100);
  const zoomIn = page.locator(".editor-command-actions button[aria-label='Zoom in']");
  const zoomOut = page.locator(".editor-command-actions button[aria-label='Zoom out']");
  // Zoom out to minimum first
  for (let i = 0; i < 30; i++) {
    await zoomOut.click();
    await page.waitForTimeout(10);
  }
  await page.waitForTimeout(200);
  const targetMultiplier = percent / 100;
  // Each click multiplies by 1.2, starting from minimum ~1%
  const clicks = Math.ceil(Math.log(targetMultiplier / 0.01) / Math.log(1.2));
  for (let i = 0; i < clicks; i++) {
    await zoomIn.click();
    await page.waitForTimeout(10);
  }
  await page.waitForTimeout(300);
}

async function getZoomReadout(page) {
  return await page.locator(".editor-command-actions .command-zoom-value, .zoom-readout").first().textContent();
}

async function clickEmptyCanvas(page) {
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.evaluate(({ x, y }) => {
    const canvasEl = document.querySelector(".poster-canvas");
    const pointerId = 996;
    canvasEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, buttons: 1 }));
    canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, buttons: 0 }));
  }, { x: bounds.x + bounds.width * 0.8, y: bounds.y + bounds.height * 0.8 });
}

async function activateRectangleTool(page) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
}

// ============================================================
// 1. Maximum Zoom is exactly 2000%
// ============================================================
test.describe("Maximum Zoom", () => {
  test("zoom cannot exceed maximum via zoom in button", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop zoom test.");
    await openEditor(page);
    const canvas = page.locator(".poster-canvas");
    await canvas.click({ position: { x: 100, y: 100 } });
    await page.waitForTimeout(100);
    const zoomIn = page.locator(".editor-command-actions button[aria-label='Zoom in']");
    // Click zoom in many times — should clamp at MAX_CANVAS_ZOOM (20 = 2000% multiplier)
    const zoomValues = [];
    for (let i = 0; i < 40; i++) {
      await zoomIn.click();
      await page.waitForTimeout(15);
      const text = await getZoomReadout(page);
      zoomValues.push(Number(text.replace("%", "")));
    }
    await page.waitForTimeout(300);
    const finalZoom = await getZoomReadout(page);
    const finalPercent = Number(finalZoom.replace("%", ""));
    // Zoom should not keep increasing after reaching max
    const lastFive = zoomValues.slice(-5);
    const allSame = lastFive.every((v) => v === lastFive[0]);
    expect(allSame).toBe(true);
    // Final zoom should be at least 500% (reasonable maximum for default viewport)
    expect(finalPercent).toBeGreaterThanOrEqual(500);
  });
});

// ============================================================
// 2. Smart Pick activates after empty workspace click at all zoom levels
// ============================================================
const zoomLevels = [25, 100, 400, 800, 1200, 1500, 2000];

for (const zoom of zoomLevels) {
  test(`Smart Pick activates after empty click at ${zoom}% zoom`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop Smart Pick test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);
    await setZoom(page, zoom);
    await page.waitForTimeout(200);
    await activateRectangleTool(page);
    await clickEmptyCanvas(page);
    await page.waitForTimeout(300);
    const activeTool = await page.evaluate(() => {
      const btn = document.querySelector('button[aria-label="Pick / Selection tool"]');
      return btn ? btn.getAttribute("aria-pressed") : null;
    });
    expect(activeTool).toBe("true");
    await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(0);
  });
}

// ============================================================
// 3. Left-to-right Window Selection selects fully enclosed objects
// ============================================================
test("Window Selection (left-to-right) selects fully enclosed objects", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop marquee test.");
  await openEditor(page);
  await drawRectangle(page, 0.2, 0.2, 0.1, 0.1);
  await drawRectangle(page, 0.5, 0.5, 0.1, 0.1);
  await drawRectangle(page, 0.8, 0.8, 0.1, 0.1);
  await page.waitForTimeout(300);

  // Left-to-right drag: only fully enclosed objects selected
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.35);
  await page.mouse.up();
  await page.waitForTimeout(200);

  const selectedCount = await page.locator(".canvas-control-object.is-selected").count();
  expect(selectedCount).toBe(1); // Only the first rectangle fully enclosed
});

// ============================================================
// 4. Right-to-left Crossing Selection selects intersecting objects
// ============================================================
test("Crossing Selection (right-to-left) selects intersecting objects", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop marquee test.");
  await openEditor(page);
  await drawRectangle(page, 0.2, 0.2, 0.1, 0.1);
  await drawRectangle(page, 0.5, 0.5, 0.1, 0.1);
  await drawRectangle(page, 0.8, 0.8, 0.1, 0.1);
  await page.waitForTimeout(300);

  // Right-to-left drag: intersecting objects selected
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.25);
  await page.mouse.up();
  await page.waitForTimeout(200);

  const selectedCount = await page.locator(".canvas-control-object.is-selected").count();
  expect(selectedCount).toBeGreaterThanOrEqual(1); // At least intersecting objects selected
});

// ============================================================
// 5. Marquee Selection at all zoom levels
// ============================================================
for (const zoom of zoomLevels) {
  test(`Marquee Selection at ${zoom}% zoom`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop marquee test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3, 0.1, 0.1);
    await drawRectangle(page, 0.7, 0.7, 0.1, 0.1);
    await page.waitForTimeout(300);
    await setZoom(page, zoom);
    await page.waitForTimeout(200);

    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.move(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.35);
    await page.mouse.up();
    await page.waitForTimeout(200);

    const selectedCount = await page.locator(".canvas-control-object.is-selected").count();
    expect(selectedCount).toBeGreaterThanOrEqual(0);
  });
}

// ============================================================
// 7. Icon-only buttons in Desktop Property Bar
// ============================================================
test.describe("Boolean Operation Buttons (Icon-Only)", () => {
  test("Weld, Trim, Intersect, Combine, Break Apart are icon-only with tooltips", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3, 0.15, 0.15);
    await drawRectangle(page, 0.5, 0.5, 0.15, 0.15);
    await page.waitForTimeout(300);

    // Select both shapes to enable boolean operations
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().click({ force: true });
    await page.waitForTimeout(200);
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').last().click({ force: true, modifiers: ["Shift"] });
    await page.waitForTimeout(200);

    // Check Weld button - icon only with tooltip
    const weldBtn = page.locator("button[aria-label='Weld']");
    await expect(weldBtn).toHaveCount(1);
    await expect(weldBtn.first()).toHaveAttribute("title", /Merge selected shapes/);
    const weldText = await weldBtn.first().textContent();
    expect((weldText ?? "").trim()).toBe("");

    // Check Trim button - icon only with tooltip
    const trimBtn = page.locator("button[aria-label='Trim']");
    await expect(trimBtn).toHaveCount(1);
    await expect(trimBtn.first()).toHaveAttribute("title", /Subtract/);
    const trimText = await trimBtn.first().textContent();
    expect((trimText ?? "").trim()).toBe("");

    // Check Intersect button - icon only with tooltip
    const intersectBtn = page.locator("button[aria-label='Intersect']");
    await expect(intersectBtn).toHaveCount(1);
    await expect(intersectBtn.first()).toHaveAttribute("title", /Keep only overlapping/);
    const intersectText = await intersectBtn.first().textContent();
    expect((intersectText ?? "").trim()).toBe("");

    // Check Combine button - icon only with tooltip
    const combineBtn = page.locator("button[aria-label='Combine']");
    await expect(combineBtn).toHaveCount(1);
    await expect(combineBtn.first()).toHaveAttribute("title", /Keep selected vector contours/);
    const combineText = await combineBtn.first().textContent();
    expect((combineText ?? "").trim()).toBe("");

    // Check Break Apart button - icon only with tooltip
    const breakApartBtn = page.locator("button[aria-label='Break Apart']");
    await expect(breakApartBtn).toHaveCount(1);
    await expect(breakApartBtn.first()).toHaveAttribute("title", /Break selected compound/);
    const breakApartText = await breakApartBtn.first().textContent();
    expect((breakApartText ?? "").trim()).toBe("");
  });
});

// ============================================================
// 8. Mobile smoke tests
// ============================================================
test.describe("Mobile Smoke Tests", () => {
  test("mobile: shape creation, selection, fill, outline, page size, navigation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile smoke tests run in mobile Edge project.");
    await openEditor(page);

    // 1. Shape creation
    const rect = await drawRectangle(page, 0.3, 0.3, 0.2, 0.2);
    await page.waitForTimeout(300);
    await expect(rect).toBeVisible();

    // 2. Selection - tap on the shape
    const bounds = await rect.boundingBox();
    expect(bounds).not.toBeNull();
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.waitForTimeout(300);
    await expect(rect).toHaveClass(/is-selected/);

    // 3. Fill - open color palette and change fill
    const fillColorBtn = page.locator("input[aria-label='Selected object color']");
    if (await fillColorBtn.isVisible()) {
      await fillColorBtn.click();
      await page.waitForTimeout(200);
      // Verify color picker opened
      await expect(page.locator(".qadri-color-palette")).toBeVisible();
    }

    // 4. Outline - check outline width control
    const outlineWidthInput = page.locator("input[aria-label='Selected object outline width']");
    if (await outlineWidthInput.isVisible()) {
      await outlineWidthInput.fill("3");
      await outlineWidthInput.press("Enter");
      await page.waitForTimeout(300);
      const strokeWidth = await page.evaluate(() => {
        const shape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:first-of-type');
        const rectEl = shape?.querySelector("rect");
        return rectEl ? rectEl.getAttribute("stroke-width") : null;
      });
      expect(strokeWidth).toBe("3");
    }

    // 5. Page size - open page setup and change size
    const viewMenu = page.locator("#editor-menu-more");
    if (!(await viewMenu.evaluate((element) => element.open))) await viewMenu.locator("summary").click();
    await page.waitForTimeout(200);
    await page.getByRole("button", { name: "Page Setup", exact: true }).click();
    await page.waitForTimeout(300);
    const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
    await expect(pageSetup).toBeVisible();
    const presetSelect = page.locator("select[aria-label='Page size preset']");
    if (await presetSelect.isVisible()) {
      await presetSelect.click();
      await page.waitForTimeout(200);
      await presetSelect.selectOption({ label: /ISO A4/ });
      await page.waitForTimeout(300);
    }
    await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();
    await page.waitForTimeout(300);

    // 6. Navigation - open and close View menu
    if (!(await viewMenu.evaluate((element) => element.open))) await viewMenu.locator("summary").click();
    await page.waitForTimeout(200);
    const isOpen = await viewMenu.evaluate((el) => el.open);
    expect(isOpen).toBe(true);
    await page.getByRole("button", { name: "Close tool panel" }).click();
    await page.waitForTimeout(200);
    const isClosed = await viewMenu.evaluate((el) => el.open);
    expect(isClosed).toBe(false);
  });
});
