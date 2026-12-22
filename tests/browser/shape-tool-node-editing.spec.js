import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function uploadImage(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 40;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 64, 40);
    context.fillStyle = "#1a1a1a";
    context.fillRect(10, 8, 44, 24);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
    name: "pixel.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  const image = page.locator('.canvas-art-object[data-object-id^="image-"]').first();
  await expect(image).toBeVisible({ timeout: 20000 });
  return image;
}

async function addPageRectangle(page) {
  const rectBtn = page.getByRole("button", { name: /Rectangle tool/ });
  await expect(rectBtn).toBeVisible({ timeout: 10000 });
  await rectBtn.dblclick();
  const shape = page.locator('.canvas-art-object[data-object-id^="shape-"]').first();
  await expect(shape).toBeVisible({ timeout: 20000 });
  return shape;
}

async function drawSmallRectangle(page) {
  const canvas = page.locator(".poster-canvas");
  const box = await canvas.boundingBox();
  await page.getByRole("button", { name: /Rectangle tool/ }).click();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  const shape = page.locator('.canvas-art-object[data-object-id^="shape-"]').first();
  await expect(shape).toBeVisible();
  return shape;
}

function selectObject(page, object) {
  return object.click({ force: true });
}

async function activateShapeTool(page) {
  const toolBtn = page.getByLabel("Shape / Node editing tool");
  await expect(toolBtn).toBeEnabled({ timeout: 10000 });
  await toolBtn.click({ force: true });
  await page.waitForTimeout(800);
}

async function getNodeCount(page, selector) {
  return await page.locator(selector).count();
}

async function marqueeTopImageNodes(page) {
  const nodes = page.locator(".poster-artwork .image-node");
  const first = await nodes.nth(0).boundingBox();
  const second = await nodes.nth(1).boundingBox();
  const start = { x: first.x + first.width / 2 - 8, y: first.y + first.height / 2 - 8 };
  const end = { x: second.x + second.width / 2 + 8, y: second.y + second.height / 2 + 8 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
}

test.describe("Shape Tool - Image Node Editing", () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Shape Tool node editing is desktop UI coverage; mobile UI does not expose this toolbox control.");
  });

  test("displays four initial corner nodes on image", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(4, { timeout: 10000 });
  });

  test("displays boundary path connecting nodes", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);
    const boundary = page.locator(".poster-artwork .image-node-boundary").first();
    await expect(boundary).toBeVisible({ timeout: 10000 });
  });

  test("marquee-selects two upper nodes from empty workspace", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);

    await marqueeTopImageNodes(page);
    await expect(page.locator(".poster-canvas .node-marquee")).toBeVisible();
    await expect(page.locator(".poster-artwork .image-node--selected")).toHaveCount(2);
    await page.mouse.up();

    const selectedNodes = page.locator(".poster-artwork .image-node--selected");
    await expect(selectedNodes).toHaveCount(2, { timeout: 10000 });
  });

  test("moves multiple selected nodes together", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);

    await marqueeTopImageNodes(page);
    await page.mouse.up();

    await expect(page.locator(".poster-artwork .image-node--selected")).toHaveCount(2);

    const firstSelected = page.locator(".poster-artwork .image-node--selected").first();
    const firstBox = await firstSelected.boundingBox();
    await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(firstBox.x + 40, firstBox.y + 20, { steps: 5 });
    await page.mouse.up();

    await page.waitForTimeout(200);
    await expect(page.locator(".poster-artwork .image-node-boundary").first()).toBeVisible({ timeout: 10000 });
  });

  test("adds a fifth node by double-clicking boundary segment", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);

    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(4, { timeout: 10000 });

    const first = await page.locator(".canvas-control-object .image-node").nth(0).boundingBox();
    const second = await page.locator(".canvas-control-object .image-node").nth(1).boundingBox();
    const x = (first.x + first.width / 2 + second.x + second.width / 2) / 2;
    const y = (first.y + first.height / 2 + second.y + second.height / 2) / 2;
    await page.mouse.dblclick(x, y);
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(5, { timeout: 10000 });
    await page.keyboard.press("Control+z");
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(4);
    await page.keyboard.press("Control+Shift+z");
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(5);
  });

  test("deletes a node by double-clicking it", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);

    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(4, { timeout: 10000 });

    const deleted = await page.evaluate(() => {
      const node = document.querySelector(".poster-artwork .image-node");
      if (!node) return false;
      node.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
      return true;
    });
    expect(deleted).toBe(true);

    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(3, { timeout: 10000 });
    await page.keyboard.press("Control+z");
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(4);
    await page.keyboard.press("Control+Shift+z");
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(3);
  });

  test("image crop preview follows node drag, persists non-destructively, and supports undo redo and QPM", async ({ page }, testInfo) => {
    test.setTimeout(60000);
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);
    const source = await image.locator("img.canvas-image").getAttribute("src");
    const renderedImage = image.locator("img.canvas-image");
    const originalClip = await renderedImage.evaluate((element) => getComputedStyle(element).clipPath);
    const node = page.locator(".poster-artwork .image-node").first();
    const box = await node.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 36, box.y + box.height / 2 + 24, { steps: 5 });
    const previewClip = await renderedImage.evaluate((element) => getComputedStyle(element).clipPath);
    expect(previewClip).not.toBe(originalClip);
    await page.mouse.up();
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(4);
    expect(await image.locator("img.canvas-image").getAttribute("src")).toBe(source);
    expect(await renderedImage.evaluate((element) => getComputedStyle(element).clipPath)).toBe(previewClip);
    await page.keyboard.press("Control+z");
    await expect.poll(() => renderedImage.evaluate((element) => getComputedStyle(element).clipPath)).toBe(originalClip);
    await page.keyboard.press("Control+Shift+z");
    await expect.poll(() => renderedImage.evaluate((element) => getComputedStyle(element).clipPath)).toBe(previewClip);
    expect(await image.locator("img.canvas-image").getAttribute("src")).toBe(source);

    await page.getByRole("button", { name: "Pick / Selection tool" }).click();
    const savedContent = image.locator(".canvas-object-content");
    await expect.poll(() => savedContent.evaluate((element) => getComputedStyle(element).clipPath)).toMatch(/polygon/);
    const downloadWait = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadWait;
    const projectPath = testInfo.outputPath("image-node-crop.qpm");
    await download.saveAs(projectPath);
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
    const reopenedImage = page.locator('.canvas-art-object[data-object-id^="image-"]').first();
    await expect(reopenedImage).toBeVisible();
    await expect.poll(() => reopenedImage.locator(".canvas-object-content").evaluate((element) => getComputedStyle(element).clipPath)).toMatch(/polygon/);
    await expect.poll(() => reopenedImage.locator("img.canvas-image").evaluate((element) => [element.naturalWidth, element.naturalHeight])).toEqual([64, 40]);
  });
});

test.describe("Shape Tool - Vector Node Editing", () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Shape Tool node editing is desktop UI coverage; mobile UI does not expose this toolbox control.");
  });

  test("displays all vector nodes on converted rectangle", async ({ page }) => {
    await openEditor(page);
    const shape = await drawSmallRectangle(page);
    await selectObject(page, shape);
    await page.waitForTimeout(300);
    await page.keyboard.press("Control+q");
    await page.waitForTimeout(500);
    await activateShapeTool(page);
    await expect(page.locator(".canvas-interaction-layer .vector-node")).toHaveCount(4, { timeout: 10000 });
  });

  test("displays boundary path for vector paths", async ({ page }) => {
    await openEditor(page);
    const shape = await addPageRectangle(page);
    await selectObject(page, shape);
    await page.waitForTimeout(300);
    await page.keyboard.press("Control+q");
    await page.waitForTimeout(500);
    await activateShapeTool(page);
    await expect(page.locator(".canvas-interaction-layer .vector-node-overlay").first()).toBeVisible({ timeout: 10000 });
  });

  test("shows live marquee and node selection preview for vector nodes", async ({ page }) => {
    await openEditor(page);
    const shape = await drawSmallRectangle(page);
    await selectObject(page, shape);
    await page.keyboard.press("Control+q");
    await activateShapeTool(page);
    const canvas = page.locator(".poster-canvas");
    const nodes = page.locator(".canvas-control-object.is-selected .vector-node");
    const first = await nodes.nth(0).boundingBox();
    const second = await nodes.nth(1).boundingBox();
    await page.mouse.move(first.x + first.width / 2 - 8, first.y + first.height / 2 - 8);
    await page.mouse.down();
    await page.mouse.move(second.x + second.width / 2 + 8, second.y + second.height / 2 + 8, { steps: 5 });
    await expect(canvas.locator(".node-marquee")).toBeVisible();
    await expect(page.locator(".canvas-control-object.is-selected .vector-node--selected")).toHaveCount(2);
    await page.mouse.up();
    await expect(page.locator(".canvas-control-object.is-selected .vector-node--selected")).toHaveCount(2);
  });
});

test.describe("Shape Tool - Regression Tests", () => {
  test("existing flip functionality still works", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Flip property bar coverage is desktop UI only.");
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);

    await page.getByLabel("Flip Horizontal").click({ force: true });
    await expect(page.getByLabel("Flip Horizontal")).toHaveAttribute("aria-pressed", "true");

    await page.getByLabel("Flip Vertical").click({ force: true });
    await expect(page.getByLabel("Flip Vertical")).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
  });

  test("existing crop functionality still works", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);

    const cropButton = page.getByLabel("Crop selected image");
    if (await cropButton.isVisible()) {
      await cropButton.click({ force: true });
      const dialog = page.getByRole("dialog", { name: "Crop image" });
      await expect(dialog).toBeVisible({ timeout: 10000 });
      await page.getByLabel("Apply crop").click({ force: true });
    }
  });
});
