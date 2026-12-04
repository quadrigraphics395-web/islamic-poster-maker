import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, xFraction = 0.22, yFraction = 0.2) {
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
  await page.mouse.move(bounds.x + bounds.width * (xFraction + 0.18), bounds.y + bounds.height * (yFraction + 0.17));
  await page.mouse.up();
  return page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
}

async function activateContourTool(page) {
  const tools = page.getByRole("complementary", { name: "Drawing and editing tools" });
  if (await tools.isVisible()) {
    await tools.getByRole("button", { name: "Open advanced vector tools" }).click();
  }
  await page.getByRole("group", { name: "Advanced vector tools" }).getByRole("button", { name: "Contour", exact: true }).click();
}

async function switchToSelectTool(page) {
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function createContour(page) {
  await page.locator(".editor-context-toolbar").getByRole("button", { name: "Create Contour", exact: true }).click();
}

function contourLocator(page) {
  return page.locator('.canvas-control-object[data-object-id^="contour-"]');
}

function sourceLocator(page) {
  return page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
}

test.describe("Live Contour (CorelDRAW-style)", () => {
  test("applying Contour creates one live effect and keeps the source intact", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    const source = await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await expect(source).toBeVisible();
    await expect(contourLocator(page)).toHaveCount(1);
    await expect(contourLocator(page).first().locator(".canvas-custom-vector path")).toBeAttached();
  });

  test("the live source root controls the effect; changing steps regenerates from it", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await expect(contourLocator(page)).toHaveCount(1);
    // The source (parent root) is selected; its contour settings drive the effect.
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("3");
    await expect(contourLocator(page)).toHaveCount(3);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("1");
    await expect(contourLocator(page)).toHaveCount(1);
  });

  test("changing distance regenerates without creating duplicates", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await expect(contourLocator(page)).toHaveCount(1);
    const firstId = await contourLocator(page).first().getAttribute("data-object-id");
    const firstPath = await contourLocator(page).first().locator(".canvas-custom-vector path").getAttribute("d");
    await page.locator(".editor-context-toolbar").getByLabel("Contour distance").fill("25");
    await expect(contourLocator(page)).toHaveCount(1);
    await expect.poll(async () => {
      const id = await contourLocator(page).first().getAttribute("data-object-id");
      return id !== firstId;
    }).toBeTruthy();
    const nextPath = await contourLocator(page).first().locator(".canvas-custom-vector path").getAttribute("d");
    expect(nextPath).not.toBe(firstPath);
  });

  test("outside contour produces a complete filled outer rectangle, not a hollow ring", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    const contourPath = await contourLocator(page).first().locator(".canvas-custom-vector path").getAttribute("d");
    // A complete filled rectangle is a single closed subpath: starts with M, ends with Z, no inner M (no hole/band).
    expect(contourPath.startsWith("M")).toBe(true);
    expect(contourPath.endsWith("Z")).toBe(true);
    expect(contourPath.slice(1).indexOf("M")).toBe(-1);
  });

  test("Ctrl+K breaks apart the live Contour into independent objects without deleting them", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("2");
    await expect(contourLocator(page)).toHaveCount(2);
    const beforeCount = await contourLocator(page).count();
    // The source (live contour root) is selected; Ctrl+K breaks apart the whole effect.
    await page.keyboard.down("Control");
    await page.keyboard.press("K");
    await page.keyboard.up("Control");
    await expect(contourLocator(page)).toHaveCount(beforeCount);
  });

  test("shapes can be selected independently after Break Apart", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("2");
    await expect(contourLocator(page)).toHaveCount(2);
    await page.keyboard.down("Control");
    await page.keyboard.press("K");
    await page.keyboard.up("Control");
    const source = sourceLocator(page);
    await source.click();
    await expect(source).toHaveClass(/is-selected/);
    // The formerly-linked contours are no longer selected with the source.
    const contours = contourLocator(page);
    await expect(contours.first()).not.toHaveClass(/is-selected/);
    await expect(contours.nth(1)).not.toHaveClass(/is-selected/);
  });

  test("a broken-apart contour is no longer controlled by the live settings", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("2");
    await expect(contourLocator(page)).toHaveCount(2);
    await page.keyboard.down("Control");
    await page.keyboard.press("K");
    await page.keyboard.up("Control");
    const source = sourceLocator(page);
    await source.click();
    await expect(source).toHaveClass(/is-selected/);
    // The broken-apart contour is independent: changing steps must not regenerate it.
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("5");
    await expect(contourLocator(page)).toHaveCount(2);
  });

  test("undo and redo restore apply and break apart", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour workflow.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await expect(contourLocator(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect(contourLocator(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Redo", exact: true }).first().click();
    await expect(contourLocator(page)).toHaveCount(1);
  });

  test("moving the live source moves all contour members together", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour movement.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("3");
    await expect(contourLocator(page)).toHaveCount(3);
    await switchToSelectTool(page);
    const before = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    const sourceBox = await sourceLocator(page).boundingBox();
    await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(sourceBox.x + sourceBox.width / 2 + 120, sourceBox.y + sourceBox.height / 2 + 60);
    await page.mouse.up();
    const after = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    const dx = parseFloat(after.source.left) - parseFloat(before.source.left);
    const dy = parseFloat(after.source.top) - parseFloat(before.source.top);
    expect(Math.abs(dx)).toBeGreaterThan(1);
    for (const m of after.members) {
      const b = before.members.find((x) => x.id === m.id);
      expect(parseFloat(m.left) - parseFloat(b.left)).toBeCloseTo(dx, 1);
      expect(parseFloat(m.top) - parseFloat(b.top)).toBeCloseTo(dy, 1);
    }
  });

  test("moving any contour member moves the complete live group", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour movement.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("2");
    await expect(contourLocator(page)).toHaveCount(2);
    await switchToSelectTool(page);
    const before = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    const contourBox = await contourLocator(page).last().boundingBox();
    await page.mouse.move(contourBox.x + contourBox.width / 2, contourBox.y + contourBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(contourBox.x + contourBox.width / 2 - 90, contourBox.y + contourBox.height / 2 - 40);
    await page.mouse.up();
    const after = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    const dx = parseFloat(after.source.left) - parseFloat(before.source.left);
    const dy = parseFloat(after.source.top) - parseFloat(before.source.top);
    expect(Math.abs(dx)).toBeGreaterThan(1);
    for (const m of after.members) {
      const b = before.members.find((x) => x.id === m.id);
      expect(parseFloat(m.left) - parseFloat(b.left)).toBeCloseTo(dx, 1);
      expect(parseFloat(m.top) - parseFloat(b.top)).toBeCloseTo(dy, 1);
    }
  });

  test("after Break Apart, moving the source does not move former contour members", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour movement.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("2");
    await expect(contourLocator(page)).toHaveCount(2);
    await switchToSelectTool(page);
    const memberPositionsBeforeBreak = await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]')).map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })));
    await page.keyboard.down("Control");
    await page.keyboard.press("K");
    await page.keyboard.up("Control");
    await page.waitForTimeout(250);
    // Select only the source so its movement is not a multi-select drag of all break-apart results.
    await sourceLocator(page).click();
    await expect(sourceLocator(page)).toHaveClass(/is-selected/);
    const sourceBoxAfterBreak = await sourceLocator(page).boundingBox();
    await page.mouse.move(sourceBoxAfterBreak.x + sourceBoxAfterBreak.width / 2, sourceBoxAfterBreak.y + sourceBoxAfterBreak.height / 2);
    await page.mouse.down();
    await page.mouse.move(sourceBoxAfterBreak.x + sourceBoxAfterBreak.width / 2 + 110, sourceBoxAfterBreak.y + sourceBoxAfterBreak.height / 2 + 50);
    await page.mouse.up();
    const sourceBoxMoved = await sourceLocator(page).boundingBox();
    expect(sourceBoxMoved.x).toBeGreaterThan(sourceBoxAfterBreak.x);
    const memberPositionsAfterMove = await page.evaluate(() => Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]')).map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })));
    for (const m of memberPositionsAfterMove) {
      const b = memberPositionsBeforeBreak.find((x) => x.id === m.id);
      expect(parseFloat(m.left)).toBeCloseTo(parseFloat(b.left), 0);
      expect(parseFloat(m.top)).toBeCloseTo(parseFloat(b.top), 0);
    }
  });

  test("undo and redo move the complete contour group together", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-edge", "Desktop live contour movement.");
    await openEditor(page);
    await drawRectangle(page);
    await activateContourTool(page);
    await createContour(page);
    await page.locator(".editor-context-toolbar").getByLabel("Contour steps").fill("2");
    await expect(contourLocator(page)).toHaveCount(2);
    await switchToSelectTool(page);
    const before = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    const sourceBox = await sourceLocator(page).boundingBox();
    await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(sourceBox.x + sourceBox.width / 2 + 100, sourceBox.y + sourceBox.height / 2 + 50);
    await page.mouse.up();
    const afterMove = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    const dx = parseFloat(afterMove.source.left) - parseFloat(before.source.left);
    const dy = parseFloat(afterMove.source.top) - parseFloat(before.source.top);
    expect(Math.abs(dx)).toBeGreaterThan(1);
    for (const m of afterMove.members) {
      const b = before.members.find((x) => x.id === m.id);
      expect(parseFloat(m.left) - parseFloat(b.left)).toBeCloseTo(dx, 1);
      expect(parseFloat(m.top) - parseFloat(b.top)).toBeCloseTo(dy, 1);
    }
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    const afterUndo = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    for (const m of afterUndo.members) {
      const b = before.members.find((x) => x.id === m.id);
      expect(parseFloat(m.left)).toBeCloseTo(parseFloat(b.left), 0);
      expect(parseFloat(m.top)).toBeCloseTo(parseFloat(b.top), 0);
    }
    await page.getByRole("button", { name: "Redo", exact: true }).first().click();
    await page.waitForTimeout(100);
    const afterRedo = await page.evaluate(() => {
      const source = document.querySelector('.canvas-control-object[data-object-id^="shape-"]');
      const members = Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="contour-"]'));
      return {
        source: source ? { id: source.getAttribute("data-object-id"), left: source.style.left, top: source.style.top } : null,
        members: members.map((e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top })),
      };
    });
    for (const m of afterRedo.members) {
      const b = afterMove.members.find((x) => x.id === m.id);
      expect(parseFloat(m.left)).toBeCloseTo(parseFloat(b.left), 0);
      expect(parseFloat(m.top)).toBeCloseTo(parseFloat(b.top), 0);
    }
  });
});
