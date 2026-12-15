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

const SNAP_BUTTONS = {
  guidelines: "Snap to Guidelines",
  objects: "Snap to Objects",
  page: "Snap to Page",
  grid: "Snap to Grid",
  off: "Snap Off",
};

async function setSnapMode(page, key, on) {
  const popover = page.locator(".snap-settings-popover");
  if (!(await popover.evaluate((element) => element.open))) await popover.locator("summary").click();
  const checkbox = page.getByRole("checkbox", { name: key === "off" ? "Temporarily disable snapping" : SNAP_BUTTONS[key], exact: true });
  await expect(checkbox).toBeVisible();
  if ((await checkbox.isChecked()) !== on) {
    if (on) await checkbox.check({ force: true });
    else await checkbox.uncheck({ force: true });
  }
  await expect(checkbox).toBeChecked({ checked: on });
}

async function setSnapModes(page, modes) {
  for (const [key, on] of Object.entries(modes)) await setSnapMode(page, key, on);
}

async function placeGuide(page, axis, fraction) {
  const viewMenu = page.locator("#editor-menu-more");
  if (!(await viewMenu.evaluate((element) => element.open))) await viewMenu.locator("summary").click();
  const label = axis === "vertical" ? "Place Vertical Guideline…" : "Place Horizontal Guideline…";
  await viewMenu.getByRole("button", { name: label, exact: true }).click();
  const box = await page.locator(".poster-canvas").boundingBox();
  const point = axis === "vertical"
    ? { x: box.x + box.width * fraction, y: box.y + box.height * 0.4 }
    : { x: box.x + box.width * 0.4, y: box.y + box.height * fraction };
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(200);
  const pageGuide = page.locator(`.page-guideline-layer [aria-label="${axis} guideline"]`).last();
  return (await pageGuide.count()) ? pageGuide : page.locator(`.workspace-guideline-layer [aria-label="${axis} guideline"]`).last();
}

async function drawShape(page, toolName, from, to, onDrag) {
  await page.getByRole("button", { name: toolName }).click();
  const a = await canvasPoint(page, from[0], from[1]);
  const b = await canvasPoint(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  if (onDrag) await onDrag();
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  await page.waitForTimeout(200);
}

async function dragFromTo(page, from, to, onDrag) {
  const a = await canvasPoint(page, from[0], from[1]);
  const b = await canvasPoint(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  if (onDrag) await onDrag();
  await page.mouse.up();
  await page.waitForTimeout(200);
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

function edges(obj) {
  return {
    centerX: obj.left,
    centerY: obj.top,
    leftEdge: obj.left - obj.width / 2,
    rightEdge: obj.left + obj.width / 2,
    topEdge: obj.top - obj.height / 2,
    bottomEdge: obj.top + obj.height / 2,
  };
}

async function newestObject(page) {
  const objects = await readObjects(page);
  return objects.at(-1);
}

async function expectFeedback(page, labelText) {
  const layer = page.locator(".snap-feedback-layer");
  await expect(layer).toBeVisible({ timeout: 4000 });
  if (labelText) await expect(page.locator(".snap-feedback-label")).toHaveText(labelText);
}

async function expectNoFeedback(page) {
  await page.waitForTimeout(250);
  await expect(page.locator(".snap-feedback-layer")).toHaveCount(0);
}

async function clickAt(page, fx, fy, { shift = false } = {}) {
  const point = await canvasPoint(page, fx, fy);
  // mouse.click's `modifiers` option does not set shiftKey here; hold Shift explicitly.
  if (shift) await page.keyboard.down("Shift");
  try {
    await page.mouse.click(point.x, point.y);
  } finally {
    if (shift) await page.keyboard.up("Shift");
  }
  await page.waitForTimeout(150);
}

function closeTo(actual, expected, tolerance = 0.8) {
  expect(Math.abs(actual - expected), `${actual}≈${expected}`).toBeLessThanOrEqual(tolerance);
}

test.describe("Snap toolbar and preferences", () => {
  test("snap toggles work, Snap Off preserves preferences, radius persists", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop toolbar.");
    await openEditor(page);

    await setSnapModes(page, { guidelines: true, objects: true, page: true, grid: true, off: false });
    const radius = page.locator("#command-snap-radius");
    await expect(radius).toHaveValue("10");

    await setSnapMode(page, "guidelines", false);
    await setSnapMode(page, "off", true);
    // Individual preference remembered while suspended.
    await expect(page.locator("#command-snap-guidelines")).not.toBeChecked();
    await expect(page.locator("#command-snap-objects")).toBeChecked();
    await setSnapMode(page, "off", false);
    await expect(page.locator("#command-snap-guidelines")).not.toBeChecked();
    await expect(page.locator("#command-snap-objects")).toBeChecked();

    await radius.selectOption("20");
    await page.reload();
    await expect(page.locator(".poster-canvas")).toBeVisible();
    const setup = page.getByRole("dialog", { name: "Page Setup" });
    if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
    await expect(page.locator("#command-snap-radius")).toHaveValue("20");
    await expect(page.locator("#command-snap-guidelines")).not.toBeChecked();
    await expect(page.locator("#command-snap-objects")).toBeChecked();
  });
});

test.describe("Snapping while drawing", () => {
  test("pasteboard guideline spans workspace and is a hover and drawing snap target", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pasteboard drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: true, objects: false, page: false, grid: false, off: false });
    await placeGuide(page, "vertical", -0.18);
    const guide = page.locator(".workspace-guideline-layer [aria-label='vertical guideline']").last();
    await expect(guide).toBeVisible();
    const guideBox = await guide.boundingBox();
    const wrap = await page.locator(".canvas-wrap").boundingBox();
    const pageBox = await page.locator(".poster-canvas").boundingBox();
    expect(guideBox.x).toBeLessThan(pageBox.x);
    expect(guideBox.height).toBeGreaterThan(wrap.height * 0.4);

    const start = { x: guideBox.x + guideBox.width / 2, y: pageBox.y + pageBox.height * 0.25 };
    const end = { x: pageBox.x + pageBox.width * 0.22, y: pageBox.y + pageBox.height * 0.52 };
    await page.getByRole("button", { name: "Rectangle tool" }).click();
    await page.mouse.move(start.x, start.y);
    await expectFeedback(page, "Snap to Guideline");
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Pick / Selection tool" }).click();
    const created = await newestObject(page);
    closeTo(edges(created).leftEdge, -18, 0.8);
  });

  test("rectangle snaps to a horizontal guideline with indicator, then releases", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: true, objects: false, page: false, grid: false, off: false });
    await placeGuide(page, "horizontal", 0.3);

    await drawShape(page, "Rectangle tool", [0.2, 0.15], [0.45, 0.295], async () => {
      await expectFeedback(page, "Snap to Guideline");
      await expect(page.locator(".snap-feedback-line--guideline")).toHaveCount(1);
      // Moving away from the guideline clears the indicator.
      const away = await canvasPoint(page, 0.45, 0.2);
      await page.mouse.move(away.x, away.y, { steps: 3 });
      await expectNoFeedback(page);
      const near = await canvasPoint(page, 0.45, 0.295);
      await page.mouse.move(near.x, near.y, { steps: 3 });
      await expectFeedback(page, "Snap to Guideline");
    });
    await expectNoFeedback(page);
    const rect = edges(await newestObject(page));
    closeTo(rect.bottomEdge, 30, 0.6);

    // Negative control: pointer well outside the radius does not snap.
    await drawShape(page, "Rectangle tool", [0.55, 0.15], [0.75, 0.36], async () => {
      await expectNoFeedback(page);
    });
    const far = edges(await newestObject(page));
    closeTo(far.bottomEdge, 36, 0.8);
  });

  test("rectangle start edge snaps to a vertical guideline", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: true, objects: false, page: false, grid: false, off: false });
    await placeGuide(page, "vertical", 0.25);
    await drawShape(page, "Rectangle tool", [0.256, 0.15], [0.5, 0.4]);
    const rect = edges(await newestObject(page));
    closeTo(rect.leftEdge, 25, 0.6);
  });

  test("ellipse center snaps to a guideline while drawing", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: true, objects: false, page: false, grid: false, off: false });
    await placeGuide(page, "vertical", 0.6);
    await drawShape(page, "Ellipse tool", [0.4, 0.2], [0.79, 0.45], async () => {
      await expectFeedback(page, "Snap to Guideline");
    });
    const ellipse = edges(await newestObject(page));
    closeTo(ellipse.centerX, 60, 0.7);
  });

  test("snap to page edges and center while drawing", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: false, objects: false, page: true, grid: false, off: false });

    await drawShape(page, "Rectangle tool", [0.3, 0.3], [0.508, 0.48], async () => {
      await expectFeedback(page, "Snap to Page");
    });
    closeTo(edges(await newestObject(page)).rightEdge, 50, 0.6);

    await drawShape(page, "Rectangle tool", [0.3, 0.6], [0.692, 0.8]);
    closeTo(edges(await newestObject(page)).centerX, 50, 0.7);
  });

  test("snap to grid while drawing; Snap Off disables it without forgetting modes", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: false, objects: false, page: false, grid: true, off: false });

    await drawShape(page, "Rectangle tool", [0.2, 0.2], [0.415, 0.415], async () => {
      await expectFeedback(page, "Snap to Grid");
    });
    closeTo(edges(await newestObject(page)).rightEdge, 42, 0.4);

    await setSnapMode(page, "off", true);
    await drawShape(page, "Rectangle tool", [0.2, 0.55], [0.413, 0.7], async () => {
      await expectNoFeedback(page);
    });
    const unsnapped = edges(await newestObject(page)).rightEdge;
    closeTo(unsnapped, 41.3, 0.9);
    expect(Math.abs(unsnapped - 42)).toBeGreaterThan(0.35);
    await expect(page.locator("#command-snap-grid")).toBeChecked();

    await setSnapMode(page, "off", false);
    await drawShape(page, "Rectangle tool", [0.55, 0.55], [0.715, 0.7]);
    closeTo(edges(await newestObject(page)).rightEdge, 72, 0.4);
  });

  test("guideline snapping still works after zooming in", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: true, objects: false, page: false, grid: false, off: false });
    await placeGuide(page, "horizontal", 0.3);
    await page.locator(".editor-command-actions button[aria-label='Zoom in']").click();
    await page.locator(".editor-command-actions button[aria-label='Zoom in']").click();
    await page.waitForTimeout(300);
    await drawShape(page, "Rectangle tool", [0.15, 0.1], [0.4, 0.296], async () => {
      await expectFeedback(page, "Snap to Guideline");
    });
    closeTo(edges(await newestObject(page)).bottomEdge, 30, 0.8);
  });

  test("multiple snap modes can snap different axes in one drag", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer drawing.");
    await openEditor(page);
    await setSnapModes(page, { guidelines: true, objects: true, page: false, grid: false, off: false });
    // Existing object A with left edge at 38.6.
    await setSnapMode(page, "guidelines", false);
    await drawShape(page, "Rectangle tool", [0.386, 0.5], [0.52, 0.68]);
    // Horizontal guideline at y=20 for the next draw's start edge.
    await setSnapMode(page, "guidelines", true);
    await placeGuide(page, "horizontal", 0.2);
    // Start near the guideline (top edge), pointer near A's top-left region:
    // right edge targets A's left edge point (object), top targets the guideline.
    await drawShape(page, "Rectangle tool", [0.2, 0.204], [0.39, 0.42], async () => {
      await expectFeedback(page);
    });
    const rect = edges(await newestObject(page));
    closeTo(rect.topEdge, 20, 0.8);
    closeTo(rect.rightEdge, 38.6, 1.2);
  });
});

test.describe("Snap to Objects while moving", () => {
  test("moving object edge snaps to another object's edge; no self-snap", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop pointer dragging.");
    test.setTimeout(90_000);
    await openEditor(page);
    await setSnapModes(page, { guidelines: false, objects: true, page: false, grid: false, off: false });

    await drawShape(page, "Rectangle tool", [0.15, 0.15], [0.35, 0.35]);
    await drawShape(page, "Rectangle tool", [0.55, 0.55], [0.7, 0.7]);

    await dragFromTo(page, [0.625, 0.625], [0.426, 0.625], async () => {
      await expectFeedback(page, "Snap to Object");
    });
    const objects = await readObjects(page);
    const moved = edges(objects.at(-1));
    closeTo(moved.leftEdge, 35, 0.6);

    // Small move of a lone object far from others: no self-snap indicator.
    await dragFromTo(page, [0.426, 0.625], [0.456, 0.655], async () => {
      await expectNoFeedback(page);
    });
    const after = edges((await readObjects(page)).at(-1));
    closeTo(after.centerX, 45.6, 1.2);
    closeTo(after.centerY, 65.5, 1.2);
  });
});

test.describe("Alignment shortcuts with reference object", () => {
  // Measured geometry captured in beforeEach (drawn coordinates are rounded
  // by the editor, so expectations derive from the actual objects).
  let initial = null;

  test.beforeEach(async ({ page }) => {
    await openEditor(page);
    await drawShape(page, "Rectangle tool", [0.2, 0.2], [0.3, 0.35]); // R1
    await drawShape(page, "Rectangle tool", [0.55, 0.55], [0.7, 0.7]); // R2 reference (last selected below)
    const [r1, r2] = await readObjects(page);
    initial = { r1: edges(r1), r2: edges(r2) };
    await clickAt(page, r1.left / 100, r1.top / 100);
    await clickAt(page, r2.left / 100, r2.top / 100, { shift: true });
  });

  async function positions(page) {
    const [r1, r2] = await readObjects(page);
    return { r1: edges(r1), r2: edges(r2) };
  }

  test("L aligns to reference left; undo/redo; reference does not move", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    await page.keyboard.press("l");
    await page.waitForTimeout(250);
    let { r1, r2 } = await positions(page);
    closeTo(r1.leftEdge, initial.r2.leftEdge, 0.8);
    closeTo(r2.centerX, initial.r2.centerX, 0.3);
    closeTo(r2.centerY, initial.r2.centerY, 0.3);

    await page.keyboard.press("Control+z");
    await page.waitForTimeout(250);
    ({ r1 } = await positions(page));
    closeTo(r1.leftEdge, initial.r1.leftEdge, 0.8);

    await page.keyboard.press("Control+Shift+z");
    await page.waitForTimeout(250);
    ({ r1 } = await positions(page));
    closeTo(r1.leftEdge, initial.r2.leftEdge, 0.8);
  });

  test("C/E/R/T/B align to the reference object", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    const alignUndoCheck = async (key, assertAligned, assertUndone) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(250);
      let { r1 } = await positions(page);
      assertAligned(r1);
      await page.keyboard.press("Control+z");
      await page.waitForTimeout(250);
      ({ r1 } = await positions(page));
      assertUndone(r1);
    };

    await alignUndoCheck("c",
      (r1) => closeTo(r1.centerX, initial.r2.centerX, 0.8),
      (r1) => closeTo(r1.centerX, initial.r1.centerX, 0.8));
    await alignUndoCheck("e",
      (r1) => closeTo(r1.centerY, initial.r2.centerY, 0.8),
      (r1) => closeTo(r1.centerY, initial.r1.centerY, 0.8));
    await alignUndoCheck("r",
      (r1) => closeTo(r1.rightEdge, initial.r2.rightEdge, 0.8),
      (r1) => closeTo(r1.rightEdge, initial.r1.rightEdge, 0.8));
    await alignUndoCheck("t",
      (r1) => closeTo(r1.topEdge, initial.r2.topEdge, 0.8),
      (r1) => closeTo(r1.topEdge, initial.r1.topEdge, 0.8));
    await alignUndoCheck("b",
      (r1) => closeTo(r1.bottomEdge, initial.r2.bottomEdge, 0.8),
      (r1) => closeTo(r1.bottomEdge, initial.r1.bottomEdge, 0.8));

    await page.keyboard.press("b");
    await page.waitForTimeout(250);
    const { r2 } = await positions(page);
    closeTo(r2.centerX, initial.r2.centerX, 0.3);
    closeTo(r2.centerY, initial.r2.centerY, 0.3);
  });

  test("single-object alignment keys do not move the object", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    // Deselect reference by clicking empty canvas with select tool: plain click on R2 only.
    const [, r2] = await readObjects(page);
    await clickAt(page, r2.left / 100, r2.top / 100);
    const before = (await positions(page)).r2;
    await page.keyboard.press("l");
    await page.waitForTimeout(250);
    const after = (await positions(page)).r2;
    closeTo(after.centerX, before.centerX, 0.3);
    closeTo(after.centerY, before.centerY, 0.3);
  });
});

test.describe("P shortcut: center on page", () => {
  test("P centers a single selected object on the page", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    await openEditor(page);
    await drawShape(page, "Rectangle tool", [0.2, 0.2], [0.4, 0.4]);
    const rect = await newestObject(page);
    await clickAt(page, rect.left / 100, rect.top / 100);
    await page.keyboard.press("p");
    await page.waitForTimeout(300);
    const centered = edges(await newestObject(page));
    closeTo(centered.centerX, 50, 0.7);
    closeTo(centered.centerY, 50, 0.7);
    closeTo(centered.width ?? (centered.rightEdge - centered.leftEdge), 20, 1.2);

    await page.keyboard.press("Control+z");
    await page.waitForTimeout(250);
    closeTo(edges(await newestObject(page)).centerX, 30, 0.7);
  });

  test("P centers the combined bounding box of multiple objects", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    await openEditor(page);
    await drawShape(page, "Rectangle tool", [0.2, 0.2], [0.4, 0.4]); // center 30,30 size 20
    await drawShape(page, "Rectangle tool", [0.65, 0.65], [0.75, 0.75]); // center 70,70 size 10
    const [a, b] = await readObjects(page);
    await clickAt(page, a.left / 100, a.top / 100);
    await clickAt(page, b.left / 100, b.top / 100, { shift: true });
    await page.keyboard.press("p");
    await page.waitForTimeout(300);
    const [a2, b2] = await readObjects(page);
    // Combined bbox 20..75 (center 47.5) -> delta +2.5 on both axes for both.
    closeTo(a2.top, 32.5, 0.8);
    closeTo(b2.top, 72.5, 0.8);
    closeTo(b2.left - a2.left, 40, 1.2);
    closeTo(b2.top - a2.top, 40, 1.2);
  });

  test("P still centers a selected guideline when no object is selected", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    await openEditor(page);
    const guide = await placeGuide(page, "vertical", 0.25);
    const before = Number(await guide.getAttribute("data-guideline-position"));
    expect(before).toBeLessThan(794 / 2);
    await page.keyboard.press("p");
    await expect.poll(async () => Number(await guide.getAttribute("data-guideline-position"))).toBeCloseTo(794 / 2, 1);
  });
});

test.describe("Shortcut typing safety", () => {
  test("typing P/C/E/L/R/T/B in the text editor does not trigger canvas shortcuts", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop shortcuts.");
    await openEditor(page);
    await drawShape(page, "Rectangle tool", [0.15, 0.15], [0.3, 0.3]);
    const rectObjBefore = await newestObject(page);
    const rectBefore = edges(rectObjBefore);
    const rectId = rectObjBefore.id;

    const menu = page.locator("#editor-menu-add");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Add Text", exact: true }).click();
    // Open the Text properties accordion so the textarea becomes visible.
    const textTab = page.getByRole("tab", { name: "text" });
    if (await textTab.count() && await textTab.isVisible() && !(await textTab.getAttribute("aria-selected") === "true")) await textTab.click();
    const textAccordion = page.locator(".properties-panel details.text-section").filter({
      has: page.locator("summary").filter({ hasText: /^Text$/ }),
    });
    if (!(await textAccordion.evaluate((element) => element.open))) await textAccordion.locator("summary").click();
    const editor = page.locator("#poster-text");
    await expect(editor).toBeVisible();
    await editor.click();
    await editor.fill("pctlrb");
    await expect(editor).toHaveValue("pctlrb");

    const rectAfter = edges((await readObjects(page)).find((obj) => obj.id === rectId) ?? rectObjBefore);
    closeTo(rectAfter.centerX, rectBefore.centerX, 0.3);
    closeTo(rectAfter.centerY, rectBefore.centerY, 0.3);
    await page.keyboard.press("Escape");
  });
});
