import { expect, test } from "@playwright/test";

async function setDisplayedZoom(page, target) {
  const wrap = page.locator(".canvas-wrap");
  const current = Number((await page.locator(".zoom-readout").innerText()).replace("%", ""));
  const delta = -100 * Math.log(target / current) / Math.log(1.2);
  const bounds = await wrap.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, delta);
  await expect.poll(async () => Number((await page.locator(".zoom-readout").innerText()).replace("%", "")))
    .toBeGreaterThanOrEqual(target - 1);
  await expect.poll(async () => Number((await page.locator(".zoom-readout").innerText()).replace("%", "")))
    .toBeLessThanOrEqual(target + 1);
}

async function createTallRectangle(page) {
  const toolbox = page.getByRole("complementary", { name: "Drawing and editing tools" });
  await toolbox.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.68, bounds.y + bounds.height * 0.186);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.80, bounds.y + bounds.height * 0.374);
  await page.mouse.up();
  const object = page.locator(".canvas-control-object.is-selected").last();
  await expect(object.locator(".resize-handle")).toHaveCount(8);
  const objectId = await object.getAttribute("data-object-id");
  await expect(page.locator(`.canvas-art-object[data-object-id="${objectId}"] .canvas-primitive-vector`)).toBeVisible();
  return object;
}

async function getVisibleGeometry(object) {
  const objectId = await object.getAttribute("data-object-id");
  const artObject = object.page().locator(`.canvas-art-object[data-object-id="${objectId}"]`);
  const art = await artObject.locator(".canvas-primitive-vector").boundingBox();
  const handles = await object.evaluate((element) => {
    const handleCenters = Object.fromEntries([...element.querySelectorAll(".resize-handle")].map((handle) => {
      const marker = handle.querySelector(".resize-handle-visual").getBoundingClientRect();
      return [handle.dataset.resizeCorner, {
        x: marker.left + marker.width / 2,
        y: marker.top + marker.height / 2,
      }];
    }));
    return handleCenters;
  });
  return {
    art,
    handles,
  };
}

async function assertHandlesMatchVisibleArt(object, tolerance = 1.5) {
  const { art, handles } = await getVisibleGeometry(object);
  const expected = {
    "top-left": { x: art.x, y: art.y },
    "top-center": { x: art.x + art.width / 2, y: art.y },
    "top-right": { x: art.x + art.width, y: art.y },
    "right-center": { x: art.x + art.width, y: art.y + art.height / 2 },
    "bottom-right": { x: art.x + art.width, y: art.y + art.height },
    "bottom-center": { x: art.x + art.width / 2, y: art.y + art.height },
    "bottom-left": { x: art.x, y: art.y + art.height },
    "left-center": { x: art.x, y: art.y + art.height / 2 },
  };
  for (const [corner, point] of Object.entries(expected)) {
    expect(Math.abs(handles[corner].x - point.x), `${corner} visual x gap`).toBeLessThanOrEqual(tolerance);
    expect(Math.abs(handles[corner].y - point.y), `${corner} visual y gap`).toBeLessThanOrEqual(tolerance);
  }
}

async function dragHandle(page, object, corner, dx, dy) {
  const marker = await object.locator(`.resize-handle--${corner} .resize-handle-visual`).boundingBox();
  const start = { x: marker.x + marker.width / 2, y: marker.y + marker.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy);
  await page.mouse.up();
  await page.waitForTimeout(100);
  return { x: start.x + dx, y: start.y + dy };
}

async function undoResize(page) {
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await page.waitForTimeout(100);
}

test("all eight handles align to the visible rectangle at 34%, other zooms, and after pan", async ({ page }) => {
  await page.setViewportSize({ width: 1533, height: 768 });
  await page.goto("/");
  await setDisplayedZoom(page, 34);
  const object = await createTallRectangle(page);

  await test.info().attach("selected-rectangle-34.png", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  for (const zoom of [34, 50, 100]) {
    if (zoom !== 34) await setDisplayedZoom(page, zoom);
    await assertHandlesMatchVisibleArt(object);
  }
  const wrapBounds = await page.locator(".canvas-wrap").boundingBox();
  await page.mouse.move(wrapBounds.x + wrapBounds.width / 2, wrapBounds.y + wrapBounds.height / 2);
  await page.mouse.wheel(0, -10000);
  await expect(page.locator(".zoom-readout")).toHaveText("2000%");
  await assertHandlesMatchVisibleArt(object, 2);

  await setDisplayedZoom(page, 34);
  await page.getByRole("button", { name: "Pan tool" }).click();
  const canvasBounds = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.move(canvasBounds.x + 30, canvasBounds.y + 30);
  await page.mouse.down();
  await page.mouse.move(canvasBounds.x + 55, canvasBounds.y + 45);
  await page.mouse.up();
  await page.getByRole("button", { name: "Pan tool" }).click();
  await assertHandlesMatchVisibleArt(object);
  await test.info().attach("selected-rectangle-34-panned.png", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
});

test("each middle handle changes only its visual axis and corners resize both axes", async ({ page }) => {
  await page.setViewportSize({ width: 1533, height: 768 });
  await page.goto("/");
  await setDisplayedZoom(page, 34);
  const object = await createTallRectangle(page);
  const cases = [
    { corner: "right-center", dx: 12, dy: 0, dimension: "width", fixed: "left-center" },
    { corner: "left-center", dx: -12, dy: 0, dimension: "width", fixed: "right-center" },
    { corner: "top-center", dx: 0, dy: -12, dimension: "height", fixed: "bottom-center" },
    { corner: "bottom-center", dx: 0, dy: 12, dimension: "height", fixed: "top-center" },
  ];

  for (const item of cases) {
    const before = await getVisibleGeometry(object);
    const fixedBefore = before.handles[item.fixed];
    const pointerTarget = await dragHandle(page, object, item.corner, item.dx, item.dy);
    const after = await getVisibleGeometry(object);
    const changed = item.dimension === "width" ? "height" : "width";
    expect(after.art[item.dimension], `${item.corner} changes the active dimension`).toBeGreaterThan(before.art[item.dimension] + 4);
    expect(Math.abs(after.art[changed] - before.art[changed]), `${item.corner} preserves the other visible dimension`).toBeLessThan(1.5);
    expect(Math.hypot(after.handles[item.corner].x - pointerTarget.x, after.handles[item.corner].y - pointerTarget.y), `${item.corner} tracks the pointer`).toBeLessThan(1.5);
    expect(Math.abs(after.handles[item.fixed].x - fixedBefore.x), `${item.corner} anchors the opposite handle horizontally`).toBeLessThan(1.5);
    expect(Math.abs(after.handles[item.fixed].y - fixedBefore.y), `${item.corner} anchors the opposite handle vertically`).toBeLessThan(1.5);
    if (item.corner === "right-center") {
      await test.info().attach("right-center-pointer-follow-34.png", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    }
    await undoResize(page);
  }

  const corners = [
    { corner: "top-left", dx: -12, dy: -12, fixed: "bottom-right" },
    { corner: "top-right", dx: 12, dy: -12, fixed: "bottom-left" },
    { corner: "bottom-left", dx: -12, dy: 12, fixed: "top-right" },
    { corner: "bottom-right", dx: 12, dy: 12, fixed: "top-left" },
  ];
  for (const item of corners) {
    const before = await getVisibleGeometry(object);
    const fixedBefore = before.handles[item.fixed];
    const pointerTarget = await dragHandle(page, object, item.corner, item.dx, item.dy);
    const after = await getVisibleGeometry(object);
    expect(after.art.width, `${item.corner} changes visible width`).toBeGreaterThan(before.art.width + 4);
    expect(after.art.height, `${item.corner} changes visible height`).toBeGreaterThan(before.art.height + 4);
    expect(Math.hypot(after.handles[item.corner].x - pointerTarget.x, after.handles[item.corner].y - pointerTarget.y), `${item.corner} tracks the pointer`).toBeLessThan(1.5);
    expect(Math.abs(after.handles[item.fixed].x - fixedBefore.x), `${item.corner} anchors opposite x`).toBeLessThan(1.5);
    expect(Math.abs(after.handles[item.fixed].y - fixedBefore.y), `${item.corner} anchors opposite y`).toBeLessThan(1.5);
    await undoResize(page);
  }
});

test("active handles track the pointer at alternate zooms and after pan", async ({ page }) => {
  await page.setViewportSize({ width: 1533, height: 768 });
  await page.goto("/");
  await setDisplayedZoom(page, 34);
  const object = await createTallRectangle(page);
  const scenarios = [
    { zoom: 50 },
    { zoom: 100 },
    { zoom: 34, pan: true },
  ];

  for (const scenario of scenarios) {
    await setDisplayedZoom(page, scenario.zoom);
    if (scenario.pan) {
      await page.getByRole("button", { name: "Pan tool" }).click();
      const bounds = await page.locator(".poster-canvas").boundingBox();
      await page.mouse.move(bounds.x + 30, bounds.y + 30);
      await page.mouse.down();
      await page.mouse.move(bounds.x + 55, bounds.y + 45);
      await page.mouse.up();
      await page.getByRole("button", { name: "Pan tool" }).click();
    }

    for (const item of [
      { corner: "right-center", dx: 12, dy: 0, fixed: "left-center" },
      { corner: "bottom-right", dx: 12, dy: 12, fixed: "top-left" },
    ]) {
      const before = await getVisibleGeometry(object);
      const pointerTarget = await dragHandle(page, object, item.corner, item.dx, item.dy);
      const after = await getVisibleGeometry(object);
      expect(Math.hypot(after.handles[item.corner].x - pointerTarget.x, after.handles[item.corner].y - pointerTarget.y), `${scenario.zoom}% ${item.corner} tracks the pointer`).toBeLessThan(1.5);
      expect(Math.abs(after.handles[item.fixed].x - before.handles[item.fixed].x), `${scenario.zoom}% ${item.corner} anchors opposite x`).toBeLessThan(1.5);
      expect(Math.abs(after.handles[item.fixed].y - before.handles[item.fixed].y), `${scenario.zoom}% ${item.corner} anchors opposite y`).toBeLessThan(1.5);
      await undoResize(page);
    }
  }
});
