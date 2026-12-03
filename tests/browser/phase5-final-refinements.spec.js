import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const evidenceDirectory = path.resolve("QADRI_PHASE5_FINAL_REFINEMENTS_VISUAL_EVIDENCE");

async function startEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function saveScreenshot(page, name) {
  await fs.mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({
    path: path.join(evidenceDirectory, `${name}-${page.viewportSize().width <= 600 ? "mobile" : "desktop"}.png`),
    fullPage: true,
  });
}

async function setDisplayedZoom(page, target) {
  const readout = page.locator(".zoom-readout");
  const wrap = page.locator(".canvas-wrap");
  const current = Number((await readout.innerText()).replace("%", ""));
  const bounds = await wrap.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -100 * Math.log(target / current) / Math.log(1.2));
  await expect.poll(async () => Number((await readout.innerText()).replace("%", "")))
    .toBeGreaterThanOrEqual(target - 1);
  await expect.poll(async () => Number((await readout.innerText()).replace("%", "")))
    .toBeLessThanOrEqual(target + 1);
}

async function dragPointer(page, start, end) {
  if (page.viewportSize().width <= 600) {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ id: 21, x: start.x, y: start.y, radiusX: 1, radiusY: 1, force: 1 }],
    });
    await page.waitForTimeout(50);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ id: 21, x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, radiusX: 1, radiusY: 1, force: 1 }],
    });
    await page.waitForTimeout(50);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ id: 21, x: end.x, y: end.y, radiusX: 1, radiusY: 1, force: 1 }],
    });
    await page.waitForTimeout(50);
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
    return;
  }
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
}

async function drawPrimitive(page, shape, start, end) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-vector");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: shape, exact: true }).click();
  } else {
    const toolbox = page.getByRole("complementary", { name: "Drawing and editing tools" });
    await toolbox.getByRole("button", { name: `${shape} tool` }).click();
  }
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await dragPointer(
    page,
    { x: bounds.x + bounds.width * start.x, y: bounds.y + bounds.height * start.y },
    { x: bounds.x + bounds.width * end.x, y: bounds.y + bounds.height * end.y },
  );
  const object = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(object).toBeVisible();
  return object;
}

async function selectDrawnShapes(page) {
  const shapes = page.locator('.canvas-control-object[data-object-id^="shape-"]');
  const ids = await shapes.evaluateAll((items) => items.map((item) => item.dataset.objectId));
  const arrange = page.locator("#editor-menu-arrange");
  if (!(await arrange.evaluate((element) => element.open))) await arrange.locator("summary").click();
  await page.locator("#toolbar-canvas-layers").selectOption(ids);
  const vector = page.locator("#editor-menu-vector");
  if (!(await vector.evaluate((element) => element.open))) await vector.locator("summary").click();
  return vector;
}

function resizeOffset(corner, distance = 22) {
  return {
    x: corner.includes("left") ? -distance : corner.includes("right") ? distance : 0,
    y: corner.includes("top") ? -distance : corner.includes("bottom") ? distance : 0,
  };
}

function oppositeCorner(corner) {
  const opposite = {
    "top-left": "bottom-right",
    "top-center": "bottom-center",
    "top-right": "bottom-left",
    "right-center": "left-center",
    "bottom-left": "top-right",
    "bottom-center": "top-center",
    "bottom-right": "top-left",
    "left-center": "right-center",
  };
  return opposite[corner];
}

async function objectSize(object, type) {
  if (type === "text") {
    return object.locator(".canvas-text").evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  }
  return object.evaluate((element) => element.offsetWidth);
}

async function handleCenter(object, corner) {
  const bounds = await object.locator(`.resize-handle--${corner} .resize-handle-visual`).boundingBox();
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

async function verifyAllResizeAnchors(page, object, type) {
  const corners = [
    "top-left", "top-center", "top-right", "right-center",
    "bottom-right", "bottom-center", "bottom-left", "left-center",
  ];
  await expect(object.locator(".resize-handle")).toHaveCount(8);
  for (const corner of corners) {
    const opposite = oppositeCorner(corner);
    const fixedAnchorBefore = await handleCenter(object, opposite);
    const beforeSize = await objectSize(object, type);
    const start = await handleCenter(object, corner);
    const offset = resizeOffset(corner);
    await dragPointer(page, start, { x: start.x + offset.x, y: start.y + offset.y });
    await expect.poll(() => objectSize(object, type)).toBeGreaterThan(beforeSize + 0.5);
    const fixedAnchorAfter = await handleCenter(object, opposite);
    expect(Math.hypot(
      fixedAnchorAfter.x - fixedAnchorBefore.x,
      fixedAnchorAfter.y - fixedAnchorBefore.y,
    ), `${type} ${corner} resize must keep its opposite handle fixed`).toBeLessThan(4);
    const resizedSize = await objectSize(object, type);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect.poll(async () => Math.abs(await objectSize(object, type) - beforeSize)).toBeLessThan(1.1);
    if (corner === "top-left") {
      await page.getByRole("button", { name: "Redo", exact: true }).first().click();
      await expect.poll(async () => Math.abs(await objectSize(object, type) - resizedSize)).toBeLessThan(1.1);
      await page.getByRole("button", { name: "Undo", exact: true }).first().click();
      await expect.poll(async () => Math.abs(await objectSize(object, type) - beforeSize)).toBeLessThan(1.1);
    }
  }
}

test("new workspace and A4 page render white with a subtle page boundary", async ({ page }) => {
  await startEditor(page);
  const appearance = await page.evaluate(() => {
    const stage = document.querySelector(".editor-stage");
    const wrap = document.querySelector(".canvas-wrap");
    const canvas = document.querySelector(".poster-canvas");
    const stageStyle = getComputedStyle(stage);
    const wrapStyle = getComputedStyle(wrap);
    const canvasStyle = getComputedStyle(canvas);
    return {
      stageBackground: stageStyle.backgroundColor,
      stagePattern: stageStyle.backgroundImage,
      workspaceBackground: wrapStyle.backgroundColor,
      workspacePattern: wrapStyle.backgroundImage,
      pageBackground: canvasStyle.backgroundColor,
      pageOutline: canvasStyle.outlineColor,
      pageShadow: canvasStyle.boxShadow,
    };
  });
  expect(appearance.stageBackground).toBe("rgb(255, 255, 255)");
  expect(appearance.stagePattern).toBe("none");
  expect(appearance.workspaceBackground).toBe("rgb(255, 255, 255)");
  expect(appearance.workspacePattern).toBe("none");
  expect(appearance.pageBackground).toBe("rgb(255, 255, 255)");
  expect(appearance.pageOutline).not.toBe("rgb(255, 255, 255)");
  expect(appearance.pageShadow).toContain("rgba");
  await saveScreenshot(page, "white-workspace");
});

test("Weld preserves an exposed circle boundary to subpixel precision", async ({ page }) => {
  await startEditor(page);
  await setDisplayedZoom(page, 34);
  await drawPrimitive(page, "Rectangle", { x: 0.30, y: 0.40 }, { x: 0.70, y: 0.68 });
  const ellipse = await drawPrimitive(page, "Ellipse", { x: 0.375, y: 0.28 }, { x: 0.625, y: 0.46 });
  const ellipseSource = await ellipse.evaluate((element) => {
    const shape = element.querySelector(".canvas-primitive-vector ellipse");
    const bounds = shape.getBoundingClientRect();
    return {
      centerX: bounds.left + bounds.width / 2,
      centerY: bounds.top + bounds.height / 2,
      radiusX: bounds.width / 2,
      radiusY: bounds.height / 2,
    };
  });
  const rectangle = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
  const rectangleTop = await rectangle.evaluate((element) => {
    const bounds = element.querySelector(".canvas-primitive-vector rect").getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top };
  });

  const vector = await selectDrawnShapes(page);
  await vector.getByRole("button", { name: "Weld", exact: true }).click();
  const result = page.locator('.canvas-control-object[data-object-id^="boolean-"]');
  await expect(result).toHaveCount(1);
  const path = result.locator(".canvas-custom-vector path").first();
  await expect(path).toHaveAttribute("d", /[Cc]/);
  const fidelity = await page.evaluate(({ ellipseSource, rectangleTop }) => {
    const object = document.querySelector('.canvas-control-object[data-object-id^="boolean-"]');
    const pathElement = object.querySelector(".canvas-custom-vector path");
    const pathMatrix = pathElement.getScreenCTM();
    const sampleCount = 5000;
    const length = pathElement.getTotalLength();
    let maxRadialError = 0;
    let exposedSamples = 0;
    for (let index = 0; index <= sampleCount; index += 1) {
      const point = pathElement.getPointAtLength(length * index / sampleCount);
      const screenPoint = new DOMPoint(point.x, point.y).matrixTransform(pathMatrix);
      if (screenPoint.y >= rectangleTop.y - 0.5) continue;
      const normalizedRadius = Math.hypot(
        (screenPoint.x - ellipseSource.centerX) / ellipseSource.radiusX,
        (screenPoint.y - ellipseSource.centerY) / ellipseSource.radiusY,
      );
      const error = Math.abs(normalizedRadius - 1) * Math.min(ellipseSource.radiusX, ellipseSource.radiusY);
      maxRadialError = Math.max(maxRadialError, error);
      exposedSamples += 1;
    }
    return { maxRadialError, exposedSamples, totalLength: length };
  }, { ellipseSource, rectangleTop });
  expect(fidelity.exposedSamples).toBeGreaterThan(100);
  expect(fidelity.maxRadialError).toBeLessThan(0.15);
  await saveScreenshot(page, "weld-circle-34-percent");
});

test("text and image resizing keeps all eight opposite handles fixed on desktop and mobile", async ({ page }) => {
  test.setTimeout(120_000);
  await startEditor(page);
  await setDisplayedZoom(page, 34);
  const addMenu = page.locator("#editor-menu-add");
  if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
  await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
  const text = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  const textContent = page.locator("#poster-text");
  const textSection = page.locator(".properties-panel details").filter({ has: textContent });
  if (!(await textSection.evaluate((element) => element.open))) await textSection.locator("summary").click();
  await textContent.fill("Resize");
  await textContent.press("Tab");
  await expect(text.locator(".resize-handle")).toHaveCount(8);
  await verifyAllResizeAnchors(page, text, "text");
  await saveScreenshot(page, "text-resize");

  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
    name: "resize-logo.png",
    mimeType: "image/png",
    buffer: await fs.readFile(path.resolve("public/logo.png")),
  });
  const image = page.locator('.canvas-control-object[data-object-id^="image-"]').last();
  await expect(image.locator(".resize-handle")).toHaveCount(8);
  const imageId = await image.getAttribute("data-object-id");
  await expect(page.locator(`.canvas-art-object[data-object-id="${imageId}"] .canvas-image`)).toBeVisible();
  await verifyAllResizeAnchors(page, image, "image");
  await saveScreenshot(page, "image-resize");
});
