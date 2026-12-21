import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function drawRectangle(page, x1, y1, x2, y2) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * x1, bounds.y + bounds.height * y1);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * x2, bounds.y + bounds.height * y2, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function drawToolShape(page, tool, x1, y1, x2, y2) {
  await page.getByRole("button", { name: tool, exact: true }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * x1, bounds.y + bounds.height * y1);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * x2, bounds.y + bounds.height * y2, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function outlineClickPoint(object, shape) {
  return object.evaluate((wrapper, shapeType) => {
    const element = wrapper.querySelector(".canvas-vector-shape rect, .canvas-vector-shape ellipse, .canvas-vector-shape polygon, .canvas-vector-shape path");
    const svg = element.ownerSVGElement;
    let x = 50; let y = 0;
    if (shapeType === "ellipse") y = 1;
    if (shapeType === "polygon") {
      const points = (element.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number);
      x = (points[0] + points[2]) / 2;
      y = (points[1] + points[3]) / 2;
    }
    const local = svg.createSVGPoint();
    local.x = x; local.y = y;
    const client = local.matrixTransform(element.getScreenCTM());
    return { x: client.x, y: client.y };
  }, shape);
}

test.describe("Color sampling tools - CorelDRAW two-stage workflow", () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Color sampling tools are currently exposed in the desktop toolbox.");
  });

  test("activates eyedropper without selecting an object", async ({ page }) => {
    await openEditor(page);
    const toolsBtn = page.getByRole("button", { name: "Open advanced and color tools" });
    if (await toolsBtn.isVisible()) await toolsBtn.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    await expect(page.locator(".poster-canvas")).toHaveClass(/tool-eyedropper/);
  });

  test("exposes separate color and gradient sampling modes", async ({ page }) => {
    await openEditor(page);
    const toolsBtn = page.getByRole("button", { name: "Open advanced and color tools" });
    if (await toolsBtn.isVisible()) await toolsBtn.click();
    await expect(page.getByRole("button", { name: "Eyedropper", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Gradient eyedropper", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Gradient eyedropper", exact: true }).click();
    await expect(page.locator(".poster-canvas")).toHaveClass(/tool-gradientEyedropper/);
  });

  test("gradient eyedropper activates and shows apply cursor", async ({ page }) => {
    await openEditor(page);
    const toolsBtn = page.getByRole("button", { name: "Open advanced and color tools" });
    if (await toolsBtn.isVisible()) await toolsBtn.click();
    await page.getByRole("button", { name: "Gradient eyedropper", exact: true }).click();
    await expect(page.locator(".poster-canvas")).toHaveClass(/tool-gradientEyedropper/);
  });

  test("sampled fill applies at arbitrary interior positions and leaves the source unchanged", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.12, 0.2, 0.32, 0.48);
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.first();
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    const sourceFill = await source.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"));
    await drawRectangle(page, 0.52, 0.2, 0.82, 0.72);
    const target = objects.last();
    await target.click({ force: true });
    await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    const initialTargetFill = await target.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"));
    expect(initialTargetFill).not.toBe(sourceFill);
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.22, bounds.y + bounds.height * 0.34);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    const targetShape = target.locator("path, rect, ellipse, polygon").first();
    for (const [x, y] of [[0.58, 0.32], [0.76, 0.62]]) {
      await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
      await expect(targetShape).toHaveAttribute("fill", sampledColor);
    }
    const fillAfterApply = await targetShape.getAttribute("fill");
    await page.keyboard.press("Control+z");
    await expect(targetShape).toHaveAttribute("fill", initialTargetFill);
    await page.keyboard.press("Control+y");
    await expect(targetShape).toHaveAttribute("fill", fillAfterApply);
    const outlineBeforeApply = await targetShape.getAttribute("stroke");
    const palette = page.getByRole("region", { name: "Color palette" });
    await palette.getByRole("button", { name: "Outline", exact: true }).click();
    await page.mouse.click(bounds.x + bounds.width * 0.66, bounds.y + bounds.height * 0.45);
    await expect(targetShape).toHaveAttribute("stroke", outlineBeforeApply);
    await page.mouse.click(bounds.x + bounds.width * 0.52, bounds.y + bounds.height * 0.45);
    await expect(targetShape).toHaveAttribute("stroke", sampledColor);
    await expect(targetShape).toHaveAttribute("fill", fillAfterApply);
    expect(await source.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"))).toBe(sourceFill);
  });

  test("multiple objects receive the same sampled colour consecutively", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.12, 0.2, 0.32, 0.48);
    await drawRectangle(page, 0.5, 0.2, 0.7, 0.45);
    await drawRectangle(page, 0.5, 0.55, 0.8, 0.8);
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.nth(0);
    const target1 = objects.nth(1);
    const target2 = objects.nth(2);
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    const sourceFill = await source.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"));
    for (const target of [target1, target2]) {
      await target.click({ force: true });
      await page.getByRole("button", { name: "Fill Red", exact: true }).click();
      expect(await target.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"))).not.toBe(sourceFill);
    }
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.22, bounds.y + bounds.height * 0.34);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    await page.mouse.click(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.32);
    await expect(target1.locator("path, rect, ellipse, polygon").first()).toHaveAttribute("fill", sampledColor);
    await page.mouse.click(bounds.x + bounds.width * 0.65, bounds.y + bounds.height * 0.67);
    await expect(target2.locator("path, rect, ellipse, polygon").first()).toHaveAttribute("fill", sampledColor);
    expect(await source.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"))).toBe(sourceFill);
  });

  test("repeated sampling and applying without leaving the eyedropper tool", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.12, 0.2, 0.32, 0.48);
    await drawRectangle(page, 0.5, 0.2, 0.72, 0.45);
    await drawRectangle(page, 0.5, 0.55, 0.72, 0.8);
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source1 = objects.nth(0);
    const source2 = objects.nth(1);
    const target = objects.nth(2);

    await source1.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    await source2.click({ force: true });
    await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    await target.click({ force: true });
    await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    const shape = (element) => element.locator("path, rect, ellipse, polygon").first();
    const source1Fill = await source1.evaluate((el) => el.querySelector("path, rect, ellipse, polygon").getAttribute("fill"));
    const source2Fill = await source2.evaluate((el) => el.querySelector("path, rect, ellipse, polygon").getAttribute("fill"));
    const targetFill = await target.evaluate((el) => el.querySelector("path, rect, ellipse, polygon").getAttribute("fill"));
    expect(source1Fill).toBe("#c49a45");
    expect(source2Fill).toBe("#e53935");
    expect(targetFill).toBe("#e53935");

    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();

    // Sample Gold from source1 (enters apply mode), then apply to target (Red -> Gold).
    await page.mouse.click(bounds.x + bounds.width * 0.22, bounds.y + bounds.height * 0.34);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    expect((await sampled.textContent()).toLowerCase()).toBe(source1Fill.toLowerCase());
    await page.mouse.click(bounds.x + bounds.width * 0.61, bounds.y + bounds.height * 0.675);
    await expect(shape(await target)).toHaveAttribute("fill", source1Fill);

    // Re-sample Red from source2 without leaving the tool (shift+click in apply mode).
    await page.keyboard.down("Shift");
    await page.mouse.click(bounds.x + bounds.width * 0.61, bounds.y + bounds.height * 0.325);
    await page.keyboard.up("Shift");
    expect((await sampled.textContent()).toLowerCase()).toBe(source2Fill.toLowerCase());

    // Apply Red to target (Gold -> Red), then confirm both sources are unchanged.
    await page.mouse.click(bounds.x + bounds.width * 0.61, bounds.y + bounds.height * 0.675);
    await expect(shape(await target)).toHaveAttribute("fill", source2Fill);
    expect(await source1.evaluate((el) => el.querySelector("path, rect, ellipse, polygon").getAttribute("fill"))).toBe(source1Fill);
    expect(await source2.evaluate((el) => el.querySelector("path, rect, ellipse, polygon").getAttribute("fill"))).toBe(source2Fill);
  });


  test("zoom and pan do not break eyedropper hit-testing", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.2, 0.25, 0.4, 0.5);
    await drawRectangle(page, 0.55, 0.3, 0.8, 0.6);
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.nth(0);
    const target = objects.nth(1);
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    await target.click({ force: true });
    await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    expect(await target.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill"))).not.toBe(await source.evaluate((element) => element.querySelector("path, rect, ellipse, polygon")?.getAttribute("fill")));
    const zoomIn = page.locator(".editor-command-bar button[aria-label='Zoom in']");
    if (await zoomIn.count()) { await zoomIn.click(); await zoomIn.click(); await page.waitForTimeout(300); }
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.3, bounds.y + bounds.height * 0.37);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    await page.mouse.click(bounds.x + bounds.width * 0.67, bounds.y + bounds.height * 0.45);
    await expect(target.locator("path, rect, ellipse, polygon").first()).toHaveAttribute("fill", sampledColor);
  });

  test("samples a pasteboard vector and applies its color to a page object", async ({ page }) => {
    test.setTimeout(60000);
    await openEditor(page);
    await drawRectangle(page, 0.12, 0.22, 0.32, 0.48);
    await drawRectangle(page, 0.55, 0.25, 0.8, 0.6);
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.nth(0);
    const target = objects.nth(1);
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    const targetShape = target.locator("path, rect, ellipse, polygon").first();
    await target.click({ force: true });
    await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    await expect(targetShape).toHaveAttribute("fill", "#e53935");
    const wrap = page.locator(".canvas-wrap");
    const workspace = await wrap.boundingBox();
    const pageBox = await page.locator(".poster-canvas").boundingBox();
    const sourceBox = await source.boundingBox();
    const origin = { x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 };
    const destination = { x: pageBox.x - Math.min(24, (pageBox.x - workspace.x) / 2), y: origin.y };
    await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
    await page.mouse.move(origin.x, origin.y);
    await page.mouse.down();
    await page.mouse.move(destination.x, destination.y, { steps: 6 });
    await page.mouse.up();
    const movedBox = await source.boundingBox();
    expect(movedBox.x + movedBox.width / 2).toBeLessThan(pageBox.x);
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    await page.mouse.click(movedBox.x + movedBox.width / 2, movedBox.y + movedBox.height / 2);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    await page.mouse.click(pageBox.x + pageBox.width * 0.67, pageBox.y + pageBox.height * 0.42);
    await expect(targetShape).toHaveAttribute("fill", sampledColor);
  });

  test("Outline applies to rectangle, ellipse, and polygon strokes without changing fills", async ({ page }) => {
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page, 0.1, 0.15, 0.28, 0.4);
    await drawRectangle(page, 0.42, 0.15, 0.62, 0.4);
    await drawToolShape(page, "Ellipse tool", 0.42, 0.48, 0.62, 0.72);
    await drawToolShape(page, "Polygon tool", 0.7, 0.45, 0.9, 0.75);
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.nth(0);
    const targets = [objects.nth(1), objects.nth(2), objects.nth(3)];
    const targetTypes = ["rectangle", "ellipse", "polygon"];
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    for (const target of targets) {
      await target.click({ force: true });
      await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    }
    const fillBefore = await Promise.all(targets.map((target) => target.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("fill"))));
    const strokeBefore = await Promise.all(targets.map((target) => target.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("stroke-width"))));
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.19, bounds.y + bounds.height * 0.27);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    const palette = page.getByRole("region", { name: "Color palette" });
    await palette.getByRole("button", { name: "Outline", exact: true }).click();
    for (let index = 0; index < targets.length; index += 1) {
      const point = await outlineClickPoint(targets[index], targetTypes[index]);
      const geometry = targets[index].locator(".canvas-vector-shape").first().locator("rect, ellipse, polygon, path").first();
      await page.mouse.click(point.x, point.y);
      await expect(geometry).toHaveAttribute("stroke", sampledColor);
      await expect(geometry).toHaveAttribute("fill", fillBefore[index]);
      await expect(geometry).toHaveAttribute("stroke-width", strokeBefore[index]);
    }
    const lastPoint = await outlineClickPoint(targets[2], targetTypes[2]);
    const lastGeometry = targets[2].locator(".canvas-vector-shape").first().locator("polygon, path").first();
    await page.keyboard.press("Control+z");
    await expect(lastGeometry).not.toHaveAttribute("stroke", sampledColor);
    await page.keyboard.press("Control+y");
    await expect(lastGeometry).toHaveAttribute("stroke", sampledColor);
    expect(lastPoint.x).toBeGreaterThan(0);
  });

  test("eyedropper outline click with default fill target applies outline only (no palette toggle)", async ({ page }) => {
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page, 0.1, 0.15, 0.28, 0.4);          // source
    await drawRectangle(page, 0.42, 0.15, 0.62, 0.4);         // target[0] rectangle
    await drawToolShape(page, "Ellipse tool", 0.42, 0.48, 0.62, 0.72); // target[1] ellipse
    await drawToolShape(page, "Polygon tool", 0.7, 0.45, 0.9, 0.75);   // target[2] polygon
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.nth(0);
    const targets = [objects.nth(1), objects.nth(2), objects.nth(3)];
    const targetTypes = ["rectangle", "ellipse", "polygon"];
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    for (const target of targets) {
      await target.click({ force: true });
      await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    }
    const fillBefore = await Promise.all(targets.map((t) => t.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("fill"))));
    const strokeWidthBefore = await Promise.all(targets.map((t) => t.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("stroke-width"))));
    const strokeColorBefore = await Promise.all(targets.map((t) => t.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("stroke"))));
    // Sample with the DEFAULT fill target — do NOT toggle the palette Outline.
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.19, bounds.y + bounds.height * 0.27);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    const geometryOf = (target) => target.locator(".canvas-vector-shape").first().locator("rect, ellipse, polygon, path").first();
    // Outline clicks with the default fill target: must still apply outline only.
    for (let index = 0; index < 2; index += 1) {
      const point = await outlineClickPoint(targets[index], targetTypes[index]);
      await page.mouse.click(point.x, point.y);
      await expect(geometryOf(targets[index]), `outline ${index} stroke`).toHaveAttribute("stroke", sampledColor);
      await expect(geometryOf(targets[index]), `outline ${index} fill unchanged`).toHaveAttribute("fill", fillBefore[index]);
      await expect(geometryOf(targets[index]), `outline ${index} width unchanged`).toHaveAttribute("stroke-width", strokeWidthBefore[index]);
    }
    // Interior click on targets[2] (not outlined yet): must apply fill only, leaving its outline color/width.
    const interiorPoint = await targets[2].evaluate((wrapper) => {
      const element = wrapper.querySelector(".canvas-vector-shape rect, .canvas-vector-shape ellipse, .canvas-vector-shape polygon, .canvas-vector-shape path");
      const local = element.ownerSVGElement.createSVGPoint(); local.x = 50; local.y = 50;
      const client = local.matrixTransform(element.getScreenCTM());
      return { x: client.x, y: client.y };
    });
    await page.mouse.click(interiorPoint.x, interiorPoint.y);
    await expect(geometryOf(targets[2]), `interior fill`).toHaveAttribute("fill", sampledColor);
    await expect(geometryOf(targets[2]), `interior outline unchanged`).toHaveAttribute("stroke", strokeColorBefore[2]);
    await expect(geometryOf(targets[2]), `interior width unchanged`).toHaveAttribute("stroke-width", strokeWidthBefore[2]);
    // Consecutive + switching on targets[2]: outline, then interior, then outline again.
    const point2 = await outlineClickPoint(targets[2], targetTypes[2]);
    await page.mouse.click(point2.x, point2.y);
    await expect(geometryOf(targets[2]), `switch outline stroke`).toHaveAttribute("stroke", sampledColor);
    await expect(geometryOf(targets[2]), `switch outline fill unchanged`).toHaveAttribute("fill", sampledColor);
    const interior2 = await targets[2].evaluate((wrapper) => {
      const element = wrapper.querySelector(".canvas-vector-shape rect, .canvas-vector-shape ellipse, .canvas-vector-shape polygon, .canvas-vector-shape path");
      const local = element.ownerSVGElement.createSVGPoint(); local.x = 50; local.y = 50;
      const client = local.matrixTransform(element.getScreenCTM());
      return { x: client.x, y: client.y };
    });
    await page.mouse.click(interior2.x, interior2.y);
    await expect(geometryOf(targets[2]), `switch interior fill`).toHaveAttribute("fill", sampledColor);
    await expect(geometryOf(targets[2]), `switch interior stroke unchanged`).toHaveAttribute("stroke", sampledColor);
    await expect(geometryOf(targets[2]), `switch interior width unchanged`).toHaveAttribute("stroke-width", strokeWidthBefore[2]);
    const point3 = await outlineClickPoint(targets[2], targetTypes[2]);
    await page.mouse.click(point3.x, point3.y);
    await expect(geometryOf(targets[2]), `switch outline again stroke`).toHaveAttribute("stroke", sampledColor);
    await expect(geometryOf(targets[2]), `switch outline again fill unchanged`).toHaveAttribute("fill", sampledColor);
    await expect(geometryOf(targets[2]), `switch outline again width unchanged`).toHaveAttribute("stroke-width", strokeWidthBefore[2]);
  });

  test("eyedropper outline target works at 200% zoom with default fill target", async ({ page }) => {
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page, 0.15, 0.2, 0.35, 0.45);         // source
    await drawRectangle(page, 0.55, 0.25, 0.8, 0.6);          // target
    const objects = page.locator('.canvas-art-object[data-object-id^="shape-"]');
    const source = objects.nth(0);
    const target = objects.nth(1);
    await source.click({ force: true });
    await page.getByRole("button", { name: "Fill Gold", exact: true }).click();
    await target.click({ force: true });
    await page.getByRole("button", { name: "Fill Red", exact: true }).click();
    const fillBefore = await target.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("fill"));
    const strokeWidthBefore = await target.locator(".canvas-vector-shape").first().evaluate((svg) => svg.querySelector("rect, ellipse, polygon, path")?.getAttribute("stroke-width"));
    const zoomIn = page.locator(".editor-command-bar button[aria-label='Zoom in']");
    if (await zoomIn.count()) { await zoomIn.click(); await zoomIn.click(); await page.waitForTimeout(400); }
    const tools = page.getByRole("button", { name: /Open advanced and color tools/i }).first();
    await tools.click();
    await page.getByRole("button", { name: "Eyedropper", exact: true }).click();
    const canvas = page.locator(".poster-canvas");
    const bounds = await canvas.boundingBox();
    await page.mouse.click(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.32);
    const sampled = page.locator(".palette-sampled-color .sampled-color-hex").last();
    await expect(sampled).toBeVisible();
    const sampledColor = (await sampled.textContent()).toLowerCase();
    const point = await outlineClickPoint(target, "rectangle");
    const geometry = target.locator(".canvas-vector-shape").first().locator("rect, ellipse, polygon, path").first();
    await page.mouse.click(point.x, point.y);
    await expect(geometry, `200% outline stroke`).toHaveAttribute("stroke", sampledColor);
    await expect(geometry, `200% fill unchanged`).toHaveAttribute("fill", fillBefore);
    await expect(geometry, `200% width unchanged`).toHaveAttribute("stroke-width", strokeWidthBefore);
    const interiorPoint = await target.evaluate((wrapper) => {
      const element = wrapper.querySelector(".canvas-vector-shape rect, .canvas-vector-shape ellipse, .canvas-vector-shape polygon, .canvas-vector-shape path");
      const local = element.ownerSVGElement.createSVGPoint(); local.x = 50; local.y = 50;
      const client = local.matrixTransform(element.getScreenCTM());
      return { x: client.x, y: client.y };
    });
    await page.mouse.click(interiorPoint.x, interiorPoint.y);
    await expect(geometry, `200% interior fill`).toHaveAttribute("fill", sampledColor);
    await expect(geometry, `200% interior outline unchanged`).toHaveAttribute("stroke", sampledColor);
    await expect(geometry, `200% interior width unchanged`).toHaveAttribute("stroke-width", strokeWidthBefore);
  });
});
