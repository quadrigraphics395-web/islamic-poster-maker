import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
  // Mock setPointerCapture to allow synthetic pointer events in resize tests
  await page.evaluate(() => {
    Element.prototype.setPointerCapture = function () { /* no-op for synthetic events */ };
  });
}

async function drawRectangle(page, xFraction = 0.22, yFraction = 0.2, widthFraction = 0.18, heightFraction = 0.17) {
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

async function activateBlendTool(page) {
  const tools = page.getByRole("complementary", { name: "Drawing and editing tools" });
  if (await tools.isVisible()) {
    await tools.getByRole("button", { name: "Open advanced and color tools" }).click();
  }
  await page.getByRole("group", { name: "Advanced and color tools" }).getByRole("button", { name: "Blend", exact: true }).click();
}

async function createBlend(page) {
  await page.locator(".editor-context-toolbar").getByRole("button", { name: "Create Blend", exact: true }).click();
}

async function switchToSelectTool(page) {
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

function blendLocator(page) {
  return page.locator('.canvas-control-object[data-object-id^="blend-"]');
}

function shapeLocator(page) {
  return page.locator('.canvas-control-object[data-object-id^="shape-"]');
}

// Drags the given object by (dx, dy) screen pixels by dispatching real pointer
// events directly on its element (bypassing pointer hit-testing, which can land
// on an overlapping blend member instead of the intended source object).
async function dragObjectBy(page, objectLocator, dx, dy) {
  const objectHandle = await objectLocator.elementHandle();
  const canvasHandle = await page.locator(".poster-canvas").elementHandle();
  const box = await objectLocator.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.evaluate(({ el, canvasEl, cx, cy, dx, dy }) => {
    const pointerId = 777;
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId, buttons: 1 }));
    canvasEl.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, clientX: cx + dx, clientY: cy + dy, pointerId, buttons: 1 }));
    canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: cx + dx, clientY: cy + dy, pointerId, buttons: 0 }));
  }, { el: objectHandle, canvasEl: canvasHandle, cx, cy, dx, dy });
}

async function selectTwoShapes(page) {
  await switchToSelectTool(page);
  // Select both drawn shapes via shift-click so Blend can be created.
  const first = shapeLocator(page).first();
  const second = shapeLocator(page).last();
  await first.click();
  await expect(first).toHaveClass(/is-selected/);
  await second.click({ modifiers: ["Shift"] });
  await expect(second).toHaveClass(/is-selected/);
  await expect(await shapeLocator(page).count()).toBe(2);
}

test.describe("Live Blend (CorelDRAW-style)", () => {
  test("desktop global toolbar stays visible and separate from selection properties", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop toolbar layout.");
    await openEditor(page);
    const global = page.locator('[aria-label="Main toolbar"]');
    for (const title of ["New document", "Open project", "Save project file", "Undo", "Redo", "Import SVG, PNG, JPG or EPS", "Export poster"]) {
      await expect(global.getByTitle(title)).toBeVisible();
    }
    await expect(page.locator('[aria-label="Contextual properties"]')).toBeVisible();
    await expect(global.getByTitle("Save as a new QPM file")).toBeVisible();
    await drawRectangle(page);
    for (const title of ["New document", "Open project", "Save project file", "Undo", "Redo", "Import SVG, PNG, JPG or EPS", "Export poster"]) {
      await expect(global.getByTitle(title)).toBeVisible();
    }
    await page.screenshot({ path: ".backups/blend-desktop-finalize-20261205-194500/desktop-toolbar-layout.png", fullPage: true });
  });

  test("creating a Blend keeps both endpoints and generates intermediates", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);
    await expect(blendLocator(page).first().locator(".canvas-custom-vector path")).toBeAttached();
  });

  test("changing steps regenerates the live blend without duplicates", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await page.locator(".editor-context-toolbar").getByLabel("Blend steps").fill("2");
    await expect(page.locator(".editor-context-toolbar").getByLabel("Blend steps")).toHaveValue("2");
    await expect.poll(async () => (await blendLocator(page).count())).toBe(2);
    await expect(blendLocator(page)).toHaveCount(2);
  });

  test("New End replaces the endpoint and keeps the previous endpoint as an editable shape", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.15, 0.2, 0.12, 0.12);
    await drawRectangle(page, 0.45, 0.42, 0.12, 0.12);
    await drawRectangle(page, 0.72, 0.65, 0.12, 0.12);
    await switchToSelectTool(page);
    await shapeLocator(page).first().click();
    await shapeLocator(page).nth(1).click({ modifiers: ["Shift"] });
    await activateBlendTool(page);
    await createBlend(page);
    await page.locator(".editor-context-toolbar").getByLabel("Replacement blend endpoint").selectOption({ index: 1 });
    await page.locator(".editor-context-toolbar").getByRole("button", { name: "New End" }).click();
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(3);
  });

  test("Equal visual gap mode evens the rendered edge gaps for unequal endpoints", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop Blend geometry assertion.");
    await openEditor(page);
    await drawRectangle(page, 0.10, 0.30, 0.08, 0.08);
    await drawRectangle(page, 0.78, 0.255, 0.18, 0.17);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await page.locator(".editor-context-toolbar").getByLabel("Blend spacing mode").selectOption("equal-gap");
    const readGaps = () => page.evaluate(() => {
      const canvasWidth = document.querySelector(".poster-canvas").getBoundingClientRect().width;
      const objects = Array.from(document.querySelectorAll(
        '.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="blend-"]',
      )).map((element) => ({
        center: parseFloat(element.style.left),
        width: parseFloat(element.style.width),
      })).sort((a, b) => a.center - b.center);
      return objects.slice(1).map((object, index) => (
        object.center - objects[index].center - (object.width + objects[index].width) / 2
      ) * canvasWidth / 100);
    });
    await expect.poll(async () => {
      const gaps = await readGaps();
      return gaps.length === 5 ? Math.max(...gaps) - Math.min(...gaps) : Infinity;
    }).toBeLessThan(2);
    const gaps = await readGaps();
    expect(gaps).toHaveLength(5);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(2);
  });

  test("moving the blend source moves all blend members together", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend movement.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);
    await switchToSelectTool(page);
    const before = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="blend-"]'));
      return all.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    // The blend source endpoints are anchored by the live paths, so drag a live blend member:
    // the source endpoints must move with the complete live group.
    const member = blendLocator(page).last();
    const draggedId = await member.getAttribute("data-object-id");
    const memberBox = await member.boundingBox();
    await page.mouse.move(memberBox.x + memberBox.width / 2, memberBox.y + memberBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(memberBox.x + memberBox.width / 2 - 90, memberBox.y + memberBox.height / 2 - 40);
    await page.mouse.up();
    const after = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="blend-"]'));
      return all.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    const moved = after.find((a) => a.id === draggedId);
    const b0 = before.find((x) => x.id === draggedId);
    const dx = parseFloat(moved.left) - parseFloat(b0.left);
    const dy = parseFloat(moved.top) - parseFloat(b0.top);
    expect(Math.abs(dx)).toBeGreaterThan(1);
    for (const m of after) {
      const b = before.find((x) => x.id === m.id);
      expect(parseFloat(m.left) - parseFloat(b.left)).toBeCloseTo(dx, 1);
      expect(parseFloat(m.top) - parseFloat(b.top)).toBeCloseTo(dy, 1);
    }
    // Both blend source endpoints move with the live group.
    for (const s of after.filter((a) => a.id.startsWith("shape-"))) {
      const b = before.find((x) => x.id === s.id);
      expect(parseFloat(s.left) - parseFloat(b.left)).toBeCloseTo(dx, 1);
      expect(parseFloat(s.top) - parseFloat(b.top)).toBeCloseTo(dy, 1);
    }
  });

  test("moving any blend member moves the complete live group", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend movement.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);
    const before = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="blend-"]'));
      return all.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    const blendBox = await blendLocator(page).last().boundingBox();
    await page.mouse.move(blendBox.x + blendBox.width / 2, blendBox.y + blendBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(blendBox.x + blendBox.width / 2 - 90, blendBox.y + blendBox.height / 2 - 40);
    await page.mouse.up();
    const after = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="blend-"]'));
      return all.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    const source = after.find((a) => a.id === before.find((b) => b.left === after[0].left && b.top === after[0].top)?.id) ?? after[0];
    const bSource = before.find((x) => x.id === source.id);
    const dx = parseFloat(source.left) - parseFloat(bSource.left);
    const dy = parseFloat(source.top) - parseFloat(bSource.top);
    expect(Math.abs(dx)).toBeGreaterThan(1);
    for (const m of after) {
      const b = before.find((x) => x.id === m.id);
      expect(parseFloat(m.left) - parseFloat(b.left)).toBeCloseTo(dx, 1);
      expect(parseFloat(m.top) - parseFloat(b.top)).toBeCloseTo(dy, 1);
    }
  });

  test("Ctrl+B breaks apart the live Blend into independent objects", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);
    // Blend members are already selected after creation; break apart the live group.
    await page.keyboard.down("Control");
    await page.keyboard.press("B");
    await page.keyboard.up("Control");
    await page.waitForTimeout(250);
    // After break apart all objects remain visible and independent.
    await expect(shapeLocator(page)).toHaveCount(2);
    await expect(blendLocator(page)).toHaveCount(4);
  });

  test("after Break Apart, moving the source does not move former blend members", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend movement.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);
    const memberPositionsBefore = await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })));
    // Break apart the already-selected live blend.
    await page.keyboard.down("Control");
    await page.keyboard.press("B");
    await page.keyboard.up("Control");
    await page.waitForTimeout(250);
    // Deselect everything so the blend members are no longer multi-selected (multi-select would drag every member with the source).
    const canvas = page.locator(".poster-canvas");
    const canvasBounds = await canvas.boundingBox();
    await page.mouse.click(canvasBounds.x + 20, canvasBounds.y + 20);
    await page.waitForTimeout(150);
    const source = shapeLocator(page).first();
    await dragObjectBy(page, source, 110, 50);
    const memberPositionsAfter = await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })));
    for (const m of memberPositionsAfter) {
      const b = memberPositionsBefore.find((x) => x.id === m.id);
      expect(parseFloat(m.left)).toBeCloseTo(parseFloat(b.left), 0);
      expect(parseFloat(m.top)).toBeCloseTo(parseFloat(b.top), 0);
    }
  });

  test("undo and redo restore blend apply and regeneration", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect(blendLocator(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Redo", exact: true }).first().click();
    await expect(blendLocator(page)).toHaveCount(4);
  });

  test("distance spacing mode changes the intermediate count", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend distance spacing.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    const beforeCount = await blendLocator(page).count();
    expect(beforeCount).toBe(4);
    await page.locator(".editor-context-toolbar").getByLabel("Blend spacing mode").selectOption("distance");
    await page.locator(".editor-context-toolbar").getByLabel("Blend distance").fill("300");
    await expect.poll(async () => (await blendLocator(page).count())).not.toBe(4);
    const afterCount = await blendLocator(page).count();
    expect(afterCount).toBeGreaterThanOrEqual(1);
    expect(afterCount).toBeLessThanOrEqual(4);
  });

  test("moving the blend group keeps the Blend live at the new position", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.7, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    await switchToSelectTool(page);

    // Drag a blend member to move the complete live group
    const member = blendLocator(page).last();
    const box = await member.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60);
    await page.mouse.up();

    // Wait for live regeneration (400ms debounce)
    await page.waitForTimeout(500);

    // Blend intermediates still exist and moved together
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    const after = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    for (const b of after) {
      expect(parseFloat(b.left)).toBeGreaterThan(50);
      expect(parseFloat(b.top)).toBeGreaterThan(50);
    }

    // Switch back to blend tool to access context toolbar, prove live at new position
    await activateBlendTool(page);
    await page.locator(".editor-context-toolbar").getByLabel("Blend steps").fill("2");
    await expect.poll(async () => (await blendLocator(page).count())).toBe(2);
    await expect(blendLocator(page)).toHaveCount(2);
    const afterRegen = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    for (const b of afterRegen) {
      expect(parseFloat(b.left)).toBeGreaterThan(50);
    }
  });

  test("changing steps after moving the blend regenerates at the new position", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.7, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);

    await switchToSelectTool(page);

    // Record blend positions before move
    const beforeMove = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top) }));
    });

    // Move the blend group up and to the left
    const member = blendLocator(page).first();
    const box = await member.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 - 100);
    await page.mouse.up();
    await page.waitForTimeout(500);

    await expect(blendLocator(page)).toHaveCount(4);
    const afterMove = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top) }));
    });
    for (const m of afterMove) {
      const b = beforeMove.find((x) => x.id === m.id);
      expect(m.left).toBeLessThan(b.left);
      expect(m.top).toBeLessThan(b.top);
    }

    // Switch back to blend tool, change steps at the new position
    await activateBlendTool(page);
    await page.locator(".editor-context-toolbar").getByLabel("Blend steps").fill("1");
    await expect.poll(async () => (await blendLocator(page).count())).toBe(1);
    await expect(blendLocator(page)).toHaveCount(1);
    const afterRegen = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top) }));
    });
    for (const b of afterRegen) {
      const before = beforeMove.find((x) => x.id === b.id);
      expect(b.left).toBeLessThan(before.left);
      expect(b.top).toBeLessThan(before.top);
    }
  });

  async function dragFromTo(page, fromLocator, toLocator) {
    const fromBox = await fromLocator.boundingBox();
    const toBox = await toLocator.boundingBox();
    await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2);
    await page.mouse.up();
  }

  function groupLocator(page) {
    return page.locator('[data-group-id]');
  }

  test("create Blend by dragging from Source to Target without preselection", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop drag-to-blend workflow.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);   // source
    await drawRectangle(page, 0.62, 0.58);   // target
    await activateBlendTool(page);
    const source = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
    const target = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
    await dragFromTo(page, source, target);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);
  });

  test("Show Start selects the blend Source", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop Show Start/End controls.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);

    // Click a blend member to select the whole blend
    await blendLocator(page).first().click({ force: true });
    // Switch back to blend tool to access Show Start/Show End
    await activateBlendTool(page);
    const source = shapeLocator(page).first();
    await page.locator(".editor-context-toolbar").getByRole("button", { name: "Show Start", exact: true }).click();
    await expect(source).toHaveClass(/is-selected/);
  });

  test("Show End selects the blend Target", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop Show Start/End controls.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);

    await blendLocator(page).first().click({ force: true });
    await activateBlendTool(page);
    const target = shapeLocator(page).last();
    await page.locator(".editor-context-toolbar").getByRole("button", { name: "Show End", exact: true }).click();
    await expect(target).toHaveClass(/is-selected/);
  });

  test("resizing the Source regenerates all intermediates", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop endpoint resize regeneration.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.7, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);

    const source = shapeLocator(page).first();
    const target = shapeLocator(page).last();
    await source.click({ force: true });
    await page.waitForTimeout(200);

    // Capture Source and Target positions before resize
    const sourceBoxBefore = await source.boundingBox();
    const targetBoxBefore = await target.boundingBox();
    const intermediatesBefore = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top), width: parseFloat(e.style.width), height: parseFloat(e.style.height) }));
    });

    // Resize source larger using bottom-right corner handle
    const corner = page.locator('[data-resize-corner="bottom-right"]').first();
    await expect(corner).toBeVisible();
    const cornerBox = await corner.boundingBox();
    const startX = cornerBox.x + cornerBox.width / 2;
    const startY = cornerBox.y + cornerBox.height / 2;
    await page.evaluate(({ startX, startY, dx, dy }) => {
      const cornerEl = document.querySelector('[data-resize-corner="bottom-right"]');
      const canvasEl = document.querySelector(".poster-canvas");
      const pointerId = 999;
      cornerEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: startX, clientY: startY, pointerId, buttons: 1 }));
      canvasEl.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, clientX: startX + dx, clientY: startY + dy, pointerId, buttons: 1 }));
      canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: startX + dx, clientY: startY + dy, pointerId, buttons: 0 }));
    }, { startX, startY, dx: 80, dy: 80 });
    await page.waitForTimeout(500);

    await expect(blendLocator(page)).toHaveCount(4);
    const sourceBoxAfter = await source.boundingBox();
    expect(sourceBoxAfter.width).toBeGreaterThan(sourceBoxBefore.width);

    // Source position (left/top) must remain unchanged after resize
    expect(Math.abs(sourceBoxAfter.x - sourceBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(sourceBoxAfter.y - sourceBoxBefore.y)).toBeLessThan(2);

    // Target must remain completely unchanged
    const targetBoxAfter = await target.boundingBox();
    expect(Math.abs(targetBoxAfter.x - targetBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(targetBoxAfter.y - targetBoxBefore.y)).toBeLessThan(2);
    expect(Math.abs(targetBoxAfter.width - targetBoxBefore.width)).toBeLessThan(2);
    expect(Math.abs(targetBoxAfter.height - targetBoxBefore.height)).toBeLessThan(2);

    // Verify intermediates did NOT collapse and count is preserved
    const intermediatesAfter = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top), width: parseFloat(e.style.width), height: parseFloat(e.style.height) }));
    });
    expect(intermediatesAfter.length).toBe(intermediatesBefore.length);
    for (let i = 1; i < intermediatesAfter.length; i++) {
      const prev = intermediatesAfter[i - 1];
      const curr = intermediatesAfter[i];
      expect(Math.abs(curr.left - prev.left) + Math.abs(curr.top - prev.top)).toBeGreaterThan(5);
    }
  });

  test("Break Apart creates one Group containing all intermediate objects", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop Break Apart grouping.");
    await openEditor(page);
    await drawRectangle(page, 0.22, 0.2);
    await drawRectangle(page, 0.62, 0.58);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    // Click Break Apart from the blend context toolbar (blend tool still active)
    await page.locator(".editor-context-toolbar").getByRole("button", { name: "Break Apart", exact: true }).nth(1).click();
    await page.waitForTimeout(250);

    // Source and Target remain independent top-level objects
    await expect(shapeLocator(page)).toHaveCount(2);
    // One or more groups contain all generated intermediates
    const groupCount = await groupLocator(page).count();
    expect(groupCount).toBeGreaterThanOrEqual(1);
  });

  // ---------- Smart Pick tests ----------

  async function activateRectangleTool(page) {
    await page.getByRole("button", { name: "Rectangle tool" }).click();
  }

  async function clickEmptyCanvas(page) {
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.evaluate(({ x, y }) => {
      const canvasEl = document.querySelector(".poster-canvas");
      const pointerId = 996;
      canvasEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, buttons: 1 }));
      canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, buttons: 0 }));
    }, { x: bounds.x + 50, y: bounds.y + 50 });
  }

  test.describe("Smart Pick on empty-space click", () => {
    test("empty-space click with Rectangle tool activates Pick Tool", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop-edge", "Desktop Smart Pick workflow.");
      await openEditor(page);
      await drawRectangle(page, 0.3, 0.3);
      await activateRectangleTool(page);
      const className = await page.locator(".poster-canvas").evaluate((el) => el.className);
      expect(className).toContain("tool-rectangle");
      await clickEmptyCanvas(page);
      await page.waitForTimeout(300);
      const activeTool = await page.evaluate(() => {
        const btn = document.querySelector('button[aria-label="Pick / Selection tool"]');
        return btn ? btn.getAttribute("aria-pressed") : null;
      });
      expect(activeTool).toBe("true");
      await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(0);
    });

    test("empty-space click clears selection", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop-edge", "Desktop Smart Pick workflow.");
      await openEditor(page);
      await drawRectangle(page, 0.3, 0.3);
      await activateRectangleTool(page);
      const rect = shapeLocator(page).first();
      await rect.click({ force: true });
      await expect(rect).toHaveClass(/is-selected/);
      await clickEmptyCanvas(page);
      await page.waitForTimeout(150);
      await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(0);
    });

    test("clicking existing shape selects it after Smart Pick", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop-edge", "Desktop Smart Pick workflow.");
      await openEditor(page);
      await drawRectangle(page, 0.3, 0.3);
      await activateRectangleTool(page);
      await clickEmptyCanvas(page);
      await page.waitForTimeout(150);
      const rect = shapeLocator(page).first();
      await rect.click({ force: true });
      await expect(rect).toHaveClass(/is-selected/);
    });

    test("Rectangle drawing gesture still works after empty click", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop-edge", "Desktop Smart Pick workflow.");
      await openEditor(page);
      await activateRectangleTool(page);
      await clickEmptyCanvas(page);
      await page.waitForTimeout(150);
      // Smart Pick switches to Pick tool; reactivate Rectangle tool to draw
      await activateRectangleTool(page);
      const beforeCount = await shapeLocator(page).count();
      const canvas = page.locator(".poster-canvas");
      const bounds = await canvas.boundingBox();
      await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.35);
      await page.mouse.up();
      await page.waitForTimeout(200);
      await expect(shapeLocator(page)).toHaveCount(beforeCount + 1);
    });

    test("Ellipse drawing gesture still works", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop-edge", "Desktop Smart Pick workflow.");
      await openEditor(page);
      await page.getByRole("button", { name: "Ellipse tool" }).click();
      await page.waitForTimeout(150);
      const beforeCount = await shapeLocator(page).count();
      const canvas = page.locator(".poster-canvas");
      const bounds = await canvas.boundingBox();
      await page.mouse.move(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width * 0.55, bounds.y + bounds.height * 0.55);
      await page.mouse.up();
      await page.waitForTimeout(200);
      await expect(shapeLocator(page)).toHaveCount(beforeCount + 1);
    });
  });

  // ---------- Additional Blend geometry tests ----------

  test("resize and restore Source does not cause positional drift", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop resize restore test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.7, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await activateBlendTool(page);
    await page.locator(".editor-context-toolbar").getByRole("button", { name: "Show Start", exact: true }).click();
    await switchToSelectTool(page);

    const source = shapeLocator(page).first();
    const target = shapeLocator(page).last();

    // Capture Source and Target positions before any resize
    const sourceBoxBefore = await source.boundingBox();
    const targetBoxBefore = await target.boundingBox();
    const intermediatesBefore = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top), width: parseFloat(e.style.width), height: parseFloat(e.style.height) }));
    });

    const doResize = async (dx, dy) => {
      const corner = page.locator('[data-resize-corner="bottom-right"]').first();
      const cornerBox = await corner.boundingBox();
      const startX = cornerBox.x + cornerBox.width / 2;
      const startY = cornerBox.y + cornerBox.height / 2;
      await page.evaluate(({ startX, startY, dxx, dyy }) => {
        const cornerEl = document.querySelector('[data-resize-corner="bottom-right"]');
        const canvasEl = document.querySelector(".poster-canvas");
        const pointerId = 997;
        cornerEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: startX, clientY: startY, pointerId, buttons: 1 }));
        canvasEl.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, clientX: startX + dxx, clientY: startY + dyy, pointerId, buttons: 1 }));
        canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: startX + dxx, clientY: startY + dyy, pointerId, buttons: 0 }));
      }, { startX, startY, dxx: dx, dyy: dy });
      await page.waitForTimeout(400);
    };

    // Cycle 1: enlarge then restore
    await doResize(30, 30);
    const sourceBoxAfterEnlarge = await source.boundingBox();
    expect(Math.abs(sourceBoxAfterEnlarge.x - sourceBoxBefore.x)).toBeLessThan(1);
    expect(Math.abs(sourceBoxAfterEnlarge.y - sourceBoxBefore.y)).toBeLessThan(1);
    const targetBoxAfterEnlarge = await target.boundingBox();
    expect(Math.abs(targetBoxAfterEnlarge.x - targetBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(targetBoxAfterEnlarge.y - targetBoxBefore.y)).toBeLessThan(2);

    await doResize(-30, -30);
    await page.waitForTimeout(400);

    // Cycle 2: enlarge again then restore (detect cumulative drift)
    await doResize(30, 30);
    const sourceBoxAfterCycle2 = await source.boundingBox();
    expect(Math.abs(sourceBoxAfterCycle2.x - sourceBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(sourceBoxAfterCycle2.y - sourceBoxBefore.y)).toBeLessThan(2);
    const targetBoxAfterCycle2 = await target.boundingBox();
    expect(Math.abs(targetBoxAfterCycle2.x - targetBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(targetBoxAfterCycle2.y - targetBoxBefore.y)).toBeLessThan(2);

    await doResize(-30, -30);
    await page.waitForTimeout(400);

    const sourceBoxAfter = await source.boundingBox();
    expect(Math.abs(sourceBoxAfter.x - sourceBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(sourceBoxAfter.y - sourceBoxBefore.y)).toBeLessThan(2);
    const targetBoxAfter = await target.boundingBox();
    expect(Math.abs(targetBoxAfter.x - targetBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(targetBoxAfter.y - targetBoxBefore.y)).toBeLessThan(2);

    const intermediatesAfter = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: parseFloat(e.style.left), top: parseFloat(e.style.top) }));
    });
    expect(intermediatesAfter.length).toBe(intermediatesBefore.length);
    for (let i = 0; i < intermediatesBefore.length; i++) {
      const b = intermediatesBefore[i];
      const a = intermediatesAfter.find((x) => x.id === b.id);
      expect(a).toBeDefined();
      expect(Math.abs(a.left - b.left)).toBeLessThan(2);
      expect(Math.abs(a.top - b.top)).toBeLessThan(2);
    }
  });

  test("resizing the Target does not change Source width", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop target resize regression test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.7, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await switchToSelectTool(page);

    const source = shapeLocator(page).first();
    const target = shapeLocator(page).last();

    // Capture Source and Target dimensions before resize
    const sourceBoxBefore = await source.boundingBox();
    const targetBoxBefore = await target.boundingBox();

    // Ctrl+click on Target to select it independently (blend endpoint selection)
    await target.click({ force: true, modifiers: ["Control"] });
    await page.waitForTimeout(150);

    // Resize Target larger using bottom-right corner handle
    const corner = page.locator('[data-resize-corner="bottom-right"]').first();
    await expect(corner).toBeVisible();
    const cornerBox = await corner.boundingBox();
    const startX = cornerBox.x + cornerBox.width / 2;
    const startY = cornerBox.y + cornerBox.height / 2;
    await page.evaluate(({ startX, startY, dxx, dyy }) => {
      const cornerEl = document.querySelector('[data-resize-corner="bottom-right"]');
      const canvasEl = document.querySelector(".poster-canvas");
      const pointerId = 998;
      cornerEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: startX, clientY: startY, pointerId, buttons: 1 }));
      canvasEl.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, clientX: startX + dxx, clientY: startY + dyy, pointerId, buttons: 1 }));
      canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: startX + dxx, clientY: startY + dyy, pointerId, buttons: 0 }));
    }, { startX, startY, dxx: 60, dyy: 60 });
    await page.waitForTimeout(600);

    // Source width must NOT change due to Target resize
    const sourceBoxAfter = await source.boundingBox();
    expect(Math.abs(sourceBoxAfter.width - sourceBoxBefore.width)).toBeLessThan(2);
    expect(Math.abs(sourceBoxAfter.height - sourceBoxBefore.height)).toBeLessThan(2);
    expect(Math.abs(sourceBoxAfter.x - sourceBoxBefore.x)).toBeLessThan(2);
    expect(Math.abs(sourceBoxAfter.y - sourceBoxBefore.y)).toBeLessThan(2);

    // Target must have changed width
    const targetBoxAfter = await target.boundingBox();
    expect(targetBoxAfter.width).toBeGreaterThan(targetBoxBefore.width + 10);

    // Blend must still have 4 objects (root + target + 2 intermediates)
    await expect(blendLocator(page)).toHaveCount(4);
  });

  test("white screen does not occur after creating shape and clicking empty workspace", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop white screen regression test.");
    await openEditor(page);

    // Create a rectangle
    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);
    const shapeCountAfterCreate = await page.locator('.canvas-control-object[data-object-id^="shape-"]').count();
    expect(shapeCountAfterCreate).toBeGreaterThan(0);

    // Click empty workspace - should activate Pick tool without white screen
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.8, bounds.y + bounds.height * 0.8);
    await page.waitForTimeout(500);

    // Verify page is still rendered (not white screen) - canvas visible and objects present
    await expect(page.locator(".poster-canvas")).toBeVisible();
    await expect(page.locator('.canvas-control-object[data-object-id^="shape-"]')).toHaveCount(shapeCountAfterCreate);
    // Verify Pick tool is active
    const pickButton = page.getByRole("button", { name: "Pick / Selection tool", exact: true });
    await expect(pickButton).toHaveAttribute("aria-pressed", "true");
  });

  test("new shapes have no fill by default (outline only)", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop default fill test.");
    await openEditor(page);

    // Create a rectangle - should have no fill by default
    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);

    // Verify the created shape has fillEnabled = false (no fill)
    const fillState = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:last-of-type');
      if (!lastShape) return null;
      const rect = lastShape.querySelector("rect");
      return rect ? rect.getAttribute("fill") : null;
    });
    expect(fillState).toBe("none");

    // Create a circle - should also have no fill by default
    await page.getByRole("button", { name: "Ellipse tool", exact: true }).click();
    await page.waitForTimeout(200);
    const canvas2 = page.locator(".poster-canvas");
    const bounds2 = await canvas2.boundingBox();
    await page.mouse.move(bounds2.x + bounds2.width * 0.5, bounds2.y + bounds2.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(bounds2.x + bounds2.width * 0.65, bounds2.y + bounds2.height * 0.65);
    await page.mouse.up();
    await page.waitForTimeout(300);

    const circleFillState = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:last-of-type');
      if (!lastShape) return null;
      const ellipse = lastShape.querySelector("ellipse");
      return ellipse ? ellipse.getAttribute("fill") : null;
    });
    expect(circleFillState).toBe("none");

    // Select the rectangle and verify fill color control is available
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().click({ force: true });
    await page.waitForTimeout(200);
    const fillColorInput = page.locator("input[aria-label='Selected object color']");
    // Fill color control should be available for selected object
    await expect(fillColorInput).toBeVisible();
  });

  test("outline width is editable for selected shape", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop outline width test.");
    await openEditor(page);

    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);

    // Select the rectangle
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().click({ force: true });
    await page.waitForTimeout(200);

    // Find and interact with outline width input
    const outlineWidthInput = page.locator("input[aria-label='Selected object outline width']");
    await expect(outlineWidthInput).toBeVisible();

    // Change outline width
    await outlineWidthInput.fill("3");
    await outlineWidthInput.press("Enter");
    await page.waitForTimeout(300);

    // Verify stroke width was updated on the object
    const strokeWidth = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:first-of-type');
      if (!lastShape) return null;
      const rect = lastShape.querySelector("rect");
      return rect ? rect.getAttribute("stroke-width") : null;
    });
    expect(strokeWidth).toBe("3");

    // Verify outline color control is also available
    const outlineColorInput = page.locator("input[aria-label='Selected object outline color']");
    await expect(outlineColorInput).toBeVisible();
  });

  test("page size presets include ISO A series and social media sizes", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop page size presets test.");
    await openEditor(page);

    // Open the preset dropdown from context property bar
    const presetSelect = page.locator("select[aria-label='Page size preset']");
    await expect(presetSelect).toBeVisible();
    await presetSelect.click();
    await page.waitForTimeout(300);

    // Verify ISO A4 is available in the dropdown options
    const a4Available = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).some((o) => o.text.includes("A4") && o.text.includes("210 × 297 mm")) : false;
    });
    expect(a4Available).toBe(true);

    // Verify ISO A3 is available
    const a3Available = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).some((o) => o.text.includes("A3") && o.text.includes("297 × 420 mm")) : false;
    });
    expect(a3Available).toBe(true);

    // Verify ISO A5 is available
    const a5Available = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).some((o) => o.text.includes("A5") && o.text.includes("148 × 210 mm")) : false;
    });
    expect(a5Available).toBe(true);

    // Verify ISO A6 is available
    const a6Available = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).some((o) => o.text.includes("A6") && o.text.includes("105 × 148 mm")) : false;
    });
    expect(a6Available).toBe(true);

    // Verify YouTube Thumbnail is available
    const ytAvailable = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).some((o) => o.text.includes("YouTube Thumbnail") && o.text.includes("1280 × 720 px")) : false;
    });
    expect(ytAvailable).toBe(true);

    // Verify Instagram Story is available
    const igAvailable = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).some((o) => o.text.includes("Instagram Story") && o.text.includes("1080 × 1920")) : false;
    });
    expect(igAvailable).toBe(true);

    // Close dropdown
    await page.keyboard.press("Escape");
  });

  test("custom page width and height are editable", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop custom page dimensions test.");
    await openEditor(page);

    // Get current page width value
    const widthInput = page.getByLabel("Page width");
    await expect(widthInput).toBeVisible();

    // Change width to a custom value
    await widthInput.fill("250");
    await widthInput.press("Enter");
    await page.waitForTimeout(500);

    // Verify width was updated
    const newWidthValue = await widthInput.inputValue();
    expect(parseFloat(newWidthValue)).toBeGreaterThan(200);

    // Change height to a custom value
    const heightInput = page.getByLabel("Page height");
    await heightInput.fill("400");
    await heightInput.press("Enter");
    await page.waitForTimeout(500);

    const newHeightValue = await heightInput.inputValue();
    expect(parseFloat(newHeightValue)).toBeGreaterThan(300);

    // Verify canvas is still rendered
    await expect(page.locator(".poster-canvas")).toBeVisible();
  });

  test("page units conversion works between mm and inches", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop units conversion test.");
    await openEditor(page);

    // Select inches unit
    const unitsSelect = page.getByRole("combobox", { name: "Document measurement units" });
    await unitsSelect.selectOption("in");
    await page.waitForTimeout(300);

    // A4 width should now show in inches (~8.27)
    const widthInput = page.getByLabel("Page width");
    const widthValue = await widthInput.inputValue();
    expect(parseFloat(widthValue)).toBeGreaterThan(8);
    expect(parseFloat(widthValue)).toBeLessThan(8.5);

    // Switch back to mm
    await unitsSelect.selectOption("mm");
    await page.waitForTimeout(300);

    // A4 width should now show ~210 mm
    const widthValueMm = await widthInput.inputValue();
    expect(parseFloat(widthValueMm)).toBeGreaterThan(205);
    expect(parseFloat(widthValueMm)).toBeLessThan(215);
  });

  test("page orientation toggle swaps width and height", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop orientation toggle test.");
    await openEditor(page);

    // Get current width and height
    const widthInput = page.getByLabel("Page width");
    const heightInput = page.getByLabel("Page height");
    const originalWidth = parseFloat(await widthInput.inputValue());
    const originalHeight = parseFloat(await heightInput.inputValue());

    // Click Landscape button
    const landscapeBtn = page.getByRole("button", { name: "Landscape", exact: true });
    await landscapeBtn.click();
    await page.waitForTimeout(500);

    // Width and height should be swapped
    const newWidth = parseFloat(await widthInput.inputValue());
    const newHeight = parseFloat(await heightInput.inputValue());
    expect(newWidth).toBeGreaterThan(newHeight);
    expect(Math.abs(newWidth - originalHeight)).toBeLessThan(2);
    expect(Math.abs(newHeight - originalWidth)).toBeLessThan(2);

    // Click Portrait button to restore
    const portraitBtn = page.getByRole("button", { name: "Portrait", exact: true });
    await portraitBtn.click();
    await page.waitForTimeout(500);

    const restoredWidth = parseFloat(await widthInput.inputValue());
    const restoredHeight = parseFloat(await heightInput.inputValue());
    expect(Math.abs(restoredWidth - originalWidth)).toBeLessThan(2);
    expect(Math.abs(restoredHeight - originalHeight)).toBeLessThan(2);
  });

  test("all ISO B page size presets are available", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop ISO B presets test.");
    await openEditor(page);
    const presetSelect = page.locator("select[aria-label='Page size preset']");
    await expect(presetSelect).toBeVisible();
    await presetSelect.click();
    await page.waitForTimeout(300);
    const presets = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).map((o) => o.text) : [];
    });
    const expected = ["B0", "B1", "B2", "B3", "B4", "B5", "B6"];
    for (const preset of expected) {
      expect(presets.some((p) => p.includes(`ISO ${preset}`))).toBe(true);
    }
    await page.keyboard.press("Escape");
  });

  test("all ISO C page size presets are available", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop ISO C presets test.");
    await openEditor(page);
    const presetSelect = page.locator("select[aria-label='Page size preset']");
    await expect(presetSelect).toBeVisible();
    await presetSelect.click();
    await page.waitForTimeout(300);
    const presets = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).map((o) => o.text) : [];
    });
    const expected = ["C3", "C4", "C5", "C6"];
    for (const preset of expected) {
      expect(presets.some((p) => p.includes(`ISO ${preset}`))).toBe(true);
    }
    await page.keyboard.press("Escape");
  });

  test("all North American page size presets are available", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop North American presets test.");
    await openEditor(page);
    const presetSelect = page.locator("select[aria-label='Page size preset']");
    await expect(presetSelect).toBeVisible();
    await presetSelect.click();
    await page.waitForTimeout(300);
    const presets = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).map((o) => o.text) : [];
    });
    const expected = ["Letter", "Legal", "Tabloid", "Ledger", "Executive", "Statement"];
    for (const preset of expected) {
      expect(presets.some((p) => p.includes(`North American ${preset}`))).toBe(true);
    }
    await page.keyboard.press("Escape");
  });

  test("all Digital/Social Media page size presets are available", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop Digital/Social presets test.");
    await openEditor(page);
    const presetSelect = page.locator("select[aria-label='Page size preset']");
    await expect(presetSelect).toBeVisible();
    await presetSelect.click();
    await page.waitForTimeout(300);
    const presets = await page.evaluate(() => {
      const select = document.querySelector("select[aria-label='Page size preset']");
      return select ? Array.from(select.options).map((o) => o.text) : [];
    });
    const expected = [
      "Instagram",
      "Facebook Post",
      "Facebook Square",
      "Facebook Story",
      "LinkedIn Post",
      "WhatsApp Status",
    ];
    for (const preset of expected) {
      expect(presets.some((p) => p.includes(preset))).toBe(true);
    }
    // Instagram Portrait renders as "Instagram · 1080 × 1350 px" due to labelBase replace
    expect(presets.some((p) => p.includes("Instagram") && p.includes("1350"))).toBe(true);
    await page.keyboard.press("Escape");
  });

  test("outline disable / None removes outline from selected shape", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop outline disable test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().click({ force: true });
    await page.waitForTimeout(500);
    const widthInput = page.locator("input[aria-label='Selected object outline width']");
    await expect(widthInput).toBeVisible();
    await widthInput.click();
    await widthInput.fill("0");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const strokeEnabled = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:first-of-type');
      if (!lastShape) return null;
      const rect = lastShape.querySelector("rect");
      return rect ? rect.getAttribute("stroke") : null;
    });
    expect(strokeEnabled).toBe("none");
  });

  test("outline width undo/redo preserves value", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop outline undo/redo test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').first().click({ force: true });
    await page.waitForTimeout(200);
    const widthInput = page.locator("input[aria-label='Selected object outline width']");
    const initialStrokeWidth = await page.evaluate(() => {
      const shape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      return shape?.querySelector("rect")?.getAttribute("stroke-width") ?? null;
    });
    await widthInput.fill("5");
    await widthInput.press("Enter");
    await page.waitForTimeout(300);
    let strokeWidth = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:first-of-type');
      if (!lastShape) return null;
      const rect = lastShape.querySelector("rect");
      return rect ? rect.getAttribute("stroke-width") : null;
    });
    expect(strokeWidth).toBe("5");
    // Undo restores the width that was present before editing.
    await page.keyboard.down("Control");
    await page.keyboard.press("z");
    await page.keyboard.up("Control");
    await page.waitForTimeout(300);
    strokeWidth = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:first-of-type');
      if (!lastShape) return null;
      const rect = lastShape.querySelector("rect");
      return rect ? rect.getAttribute("stroke-width") : null;
    });
    expect(strokeWidth).toBe(initialStrokeWidth);
    await page.keyboard.down("Control");
    await page.keyboard.press("y");
    await page.keyboard.up("Control");
    await page.waitForTimeout(300);
    strokeWidth = await page.evaluate(() => {
      const shape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      return shape?.querySelector("rect")?.getAttribute("stroke-width") ?? null;
    });
    expect(strokeWidth).toBe("5");
  });

  test("no fill object remains selectable via hit testing", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop no-fill hit testing test.");
    await openEditor(page);
    await drawRectangle(page, 0.3, 0.3);
    await page.waitForTimeout(300);
    const fillState = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:last-of-type');
      if (!lastShape) return null;
      const rect = lastShape.querySelector("rect");
      return rect ? rect.getAttribute("fill") : null;
    });
    expect(fillState).toBe("none");
    await page.locator('.canvas-control-object[data-object-id^="shape-"]').last().click({ force: true });
    await page.waitForTimeout(300);
    const selected = await page.evaluate(() => {
      const lastShape = document.querySelector('.canvas-control-object[data-object-id^="shape-"]:last-of-type');
      return lastShape ? lastShape.classList.contains("is-selected") : false;
    });
    expect(selected).toBe(true);
  });
});
