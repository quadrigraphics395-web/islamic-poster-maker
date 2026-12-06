import { expect, test } from "@playwright/test";

test.setTimeout(120_000);

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, left, top, right, bottom) {
  const shapes = page.locator(".canvas-control-object[data-object-id^='shape-']");
  const countBefore = await shapes.count();
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.move(canvas.x + canvas.width * left, canvas.y + canvas.height * top);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * right, canvas.y + canvas.height * bottom);
  await page.mouse.up();
  await expect(shapes).toHaveCount(countBefore + 1);
}

async function selectPickTool(page) {
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
}

async function readZoom(page) {
  return Number((await page.locator(".zoom-readout").textContent()).replace("%", ""));
}

async function wheelToZoom(page, target) {
  const current = await readZoom(page);
  const delta = -100 * Math.log(target / current) / Math.log(1.2);
  const wrap = await page.locator(".canvas-wrap").boundingBox();
  await page.mouse.move(wrap.x + wrap.width / 2, wrap.y + wrap.height / 2);
  await page.mouse.wheel(0, delta);
  await expect.poll(() => readZoom(page)).toBeGreaterThan(target * 0.97);
  await expect.poll(() => readZoom(page)).toBeLessThan(target * 1.03);
}

async function findDragPair(page, outsidePage = false) {
  return page.evaluate((requireOutsidePage) => {
    const wrap = document.querySelector(".canvas-wrap").getBoundingClientRect();
    const pageRect = document.querySelector(".poster-canvas").getBoundingClientRect();
    const objects = [...document.querySelectorAll(".canvas-control-object")].map((node) => node.getBoundingClientRect());
    const inside = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    const empty = (x, y) => {
      const onPage = inside(pageRect, x, y);
      if (requireOutsidePage ? onPage : !onPage) return false;
      if (objects.some((rect) => inside(rect, x, y))) return false;
      return true;
    };
    for (let y = wrap.top + 40; y < wrap.bottom - 45; y += 24) {
      for (let x = wrap.left + 40; x < wrap.right - 55; x += 24) {
        if (empty(x, y) && empty(x + 44, y + 32)) return { start: { x, y }, end: { x: x + 44, y: y + 32 } };
      }
    }
    return null;
  }, outsidePage);
}

async function dragEmptyAndAssertStationary(page, pair, screenshotPath) {
  const canvas = page.locator(".poster-canvas");
  const rectBefore = await canvas.boundingBox();
  const transformBefore = await canvas.getAttribute("style");
  await page.mouse.move(pair.start.x, pair.start.y);
  await page.mouse.down();
  await page.mouse.move(pair.end.x, pair.end.y);
  const marquee = page.locator(".selection-marquee");
  await expect(marquee).toBeVisible();
  if (screenshotPath) await page.screenshot({ path: screenshotPath });
  const rectDuring = await canvas.boundingBox();
  expect(Math.abs(rectDuring.x - rectBefore.x)).toBeLessThan(0.1);
  expect(Math.abs(rectDuring.y - rectBefore.y)).toBeLessThan(0.1);
  expect(await canvas.getAttribute("style")).toBe(transformBefore);
  await page.mouse.up();
}

test("desktop Boolean property bar uses accessible icon-only operations and preserves Weld undo/redo", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop property bar.");
  await openEditor(page);
  await drawRectangle(page, 0.25, 0.3, 0.43, 0.52);
  await drawRectangle(page, 0.36, 0.4, 0.55, 0.62);
  await selectPickTool(page);

  const shapes = page.locator(".canvas-control-object[data-object-id^='shape-']");
  const ids = await shapes.evaluateAll((items) => items.map((item) => item.dataset.objectId));
  const arrange = page.locator("#editor-menu-arrange");
  if (!(await arrange.evaluate((element) => element.open))) await arrange.locator("summary").click();
  await page.locator("#toolbar-canvas-layers").selectOption(ids);
  const toolbar = page.locator(".editor-context-toolbar");
  const names = ["Weld", "Trim", "Intersect", "Combine", "Break Apart"];
  for (const name of names) {
    const button = toolbar.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    await expect(button.locator("svg.tool-icon")).toBeVisible();
    expect((await button.textContent()).trim()).toBe("");
    await expect(button).toHaveAccessibleName(name);
  }
  await expect(toolbar.getByRole("button", { name: "Weld", exact: true })).toBeEnabled();
  await expect(toolbar.getByRole("button", { name: "Combine", exact: true })).toBeEnabled();
  await expect(toolbar.getByRole("button", { name: "Break Apart", exact: true })).toBeDisabled();

  const weld = toolbar.getByRole("button", { name: "Weld", exact: true });
  await weld.hover();
  await expect.poll(() => weld.evaluate((button) => getComputedStyle(button, "::after").opacity)).toBe("1");
  await page.screenshot({ path: testInfo.outputPath("boolean-icon-weld-tooltip.png") });
  await weld.focus();
  await page.keyboard.press("Tab");
  const trim = toolbar.getByRole("button", { name: "Trim", exact: true });
  await expect(trim).toBeFocused();
  await expect.poll(() => trim.evaluate((button) => getComputedStyle(button).outlineStyle)).toBe("solid");

  await weld.click();
  const result = page.locator(".canvas-control-object[data-object-id^='boolean-']");
  await expect(result).toHaveCount(1);
  await expect(shapes).toHaveCount(0);
  await page.locator(".editor-command-bar button[aria-label='Undo']").click();
  await expect(shapes).toHaveCount(2);
  await page.locator(".editor-command-bar button[aria-label='Redo']").click();
  await expect(result).toHaveCount(1);
});

test("Combine and Break Apart property bar icons preserve component editing and undo/redo", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-edge", "Desktop property bar.");
  await openEditor(page);
  await drawRectangle(page, 0.18, 0.24, 0.3, 0.38);
  await drawRectangle(page, 0.66, 0.62, 0.8, 0.8);
  await selectPickTool(page);
  const shapes = page.locator(".canvas-control-object[data-object-id^='shape-']");
  const ids = await shapes.evaluateAll((items) => items.map((item) => item.dataset.objectId));
  const arrange = page.locator("#editor-menu-arrange");
  if (!(await arrange.evaluate((element) => element.open))) await arrange.locator("summary").click();
  await page.locator("#toolbar-canvas-layers").selectOption(ids);

  const toolbar = page.locator(".editor-context-toolbar");
  await toolbar.getByRole("button", { name: "Combine", exact: true }).click();
  const compound = page.locator(".canvas-control-object[data-object-id^='boolean-']");
  await expect(compound).toHaveCount(1);
  const breakApart = toolbar.getByRole("button", { name: "Break Apart", exact: true });
  await expect(breakApart).toBeEnabled();
  await breakApart.click();
  const parts = page.locator(".canvas-control-object[data-object-id^='part-']");
  await expect(parts).toHaveCount(2);
  await page.locator(".editor-command-bar button[aria-label='Undo']").click();
  await expect(compound).toHaveCount(1);
  await page.locator(".editor-command-bar button[aria-label='Undo']").click();
  await expect(shapes).toHaveCount(2);
  await page.locator(".editor-command-bar button[aria-label='Redo']").click();
  await expect(compound).toHaveCount(1);
  await page.locator(".editor-command-bar button[aria-label='Redo']").click();
  await expect(parts).toHaveCount(2);
});

test("Pick Tool empty drags stay marquee selections from Fit Page through 2000%, including pasteboard after pan", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop selection behavior.");
  await openEditor(page);
  await drawRectangle(page, 0.2, 0.22, 0.3, 0.34);
  await drawRectangle(page, 0.7, 0.68, 0.8, 0.8);
  await selectPickTool(page);
  await page.locator(".editor-command-bar button[aria-label='Fit page']").click();

  const fitPair = await findDragPair(page);
  expect(fitPair).not.toBeNull();
  await dragEmptyAndAssertStationary(page, fitPair, testInfo.outputPath("marquee-fit-page.png"));
  const fitPasteboardPair = await findDragPair(page, true);
  expect(fitPasteboardPair, "Fit Page exposes empty pasteboard beside A4").not.toBeNull();
  await dragEmptyAndAssertStationary(page, fitPasteboardPair, testInfo.outputPath("marquee-pasteboard-fit-page.png"));

  for (const target of [25, 50, 100, 150, 200, 400, 800, 1200, 1500, 2000]) {
    await wheelToZoom(page, target);
    const pair = await findDragPair(page);
    expect(pair, `empty page drag region at ${target}%`).not.toBeNull();
    await dragEmptyAndAssertStationary(page, pair, target === 1500 ? testInfo.outputPath("marquee-high-zoom.png") : undefined);
  }

  const panTool = page.getByRole("button", { name: "Pan tool" });
  const panStartRect = await page.locator(".poster-canvas").boundingBox();
  await panTool.click();
  await expect(panTool).toHaveAttribute("aria-pressed", "true");
  let outsidePair = await findDragPair(page, true);
  for (let attempt = 0; attempt < 36 && !outsidePair; attempt += 1) {
    const wrap = await page.locator(".canvas-wrap").boundingBox();
    const startX = wrap.x + wrap.width * 0.85;
    const endX = wrap.x + wrap.width * 0.15;
    const startY = wrap.y + wrap.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(endX, startY);
    await page.mouse.up();
    outsidePair = await findDragPair(page, true);
  }
  const panEndRect = await page.locator(".poster-canvas").boundingBox();
  expect(Math.hypot(panEndRect.x - panStartRect.x, panEndRect.y - panStartRect.y)).toBeGreaterThan(1);
  expect(outsidePair, "panning at maximum zoom reveals empty pasteboard").not.toBeNull();
  const rectBeforePanCheck = await page.locator(".poster-canvas").boundingBox();
  await panTool.click();
  await dragEmptyAndAssertStationary(page, outsidePair, testInfo.outputPath("marquee-pasteboard-2000.png"));
  const rectAfter = await page.locator(".poster-canvas").boundingBox();
  expect(rectAfter.x).toBe(rectBeforePanCheck.x);
  expect(rectAfter.y).toBe(rectBeforePanCheck.y);
});

test("Window and Crossing Selection retain their enclosure rules", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-edge", "Desktop selection behavior.");
  await openEditor(page);
  await drawRectangle(page, 0.2, 0.2, 0.3, 0.32);
  await drawRectangle(page, 0.39, 0.2, 0.49, 0.32);
  await drawRectangle(page, 0.72, 0.68, 0.82, 0.8);
  await selectPickTool(page);
  await page.locator(".editor-command-bar button[aria-label='Fit page']").click();

  const shapes = page.locator(".canvas-control-object[data-object-id^='shape-']");
  const first = await shapes.nth(0).boundingBox();
  const second = await shapes.nth(1).boundingBox();
  await page.mouse.move(first.x - 5, first.y - 5);
  await page.mouse.down();
  await page.mouse.move(first.x + first.width + 5, first.y + first.height + 5);
  await page.mouse.up();
  await expect(shapes.nth(0)).toHaveClass(/is-selected/);
  await expect(shapes.nth(1)).not.toHaveClass(/is-selected/);
  await expect(shapes.nth(2)).not.toHaveClass(/is-selected/);

  await page.mouse.move(second.x + second.width + 5, second.y + second.height / 2 + 12);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2 - 12);
  await page.mouse.up();
  await expect(shapes.nth(1)).toHaveClass(/is-selected/);
  await expect(shapes.nth(0)).not.toHaveClass(/is-selected/);
  await expect(shapes.nth(2)).not.toHaveClass(/is-selected/);
});
