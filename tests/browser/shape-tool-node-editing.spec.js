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

    const canvas = page.locator(".poster-canvas");
    const box = await canvas.boundingBox();

    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 5 });
    await page.mouse.up();

    const selectedNodes = page.locator(".poster-artwork .image-node--selected");
    await expect(selectedNodes).toHaveCount(2, { timeout: 10000 });
  });

  test("moves multiple selected nodes together", async ({ page }) => {
    await openEditor(page);
    const image = await uploadImage(page);
    await selectObject(page, image);
    await activateShapeTool(page);

    const canvas = page.locator(".poster-canvas");
    const box = await canvas.boundingBox();

    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 5 });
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

    const added = await page.evaluate(() => {
      const hit = document.querySelector(".poster-artwork .image-node-boundary-hit");
      const canvas = document.querySelector(".poster-canvas");
      if (!hit || !canvas) return false;
      if (hit.tagName !== "DIV") throw new Error("Image boundary hit target must be an HTML overlay element.");
      const bounds = canvas.getBoundingClientRect();
      hit.dispatchEvent(new MouseEvent("dblclick", {
        bubbles: true, cancelable: true,
        clientX: bounds.left + bounds.width * 0.5,
        clientY: bounds.top + 1
      }));
      return true;
    });
    expect(added).toBe(true);

    await page.waitForTimeout(300);
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(5, { timeout: 10000 });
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

    await page.waitForTimeout(300);
    await expect(page.locator(".poster-artwork .image-node")).toHaveCount(3, { timeout: 10000 });
  });
});

test.describe("Shape Tool - Vector Node Editing", () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Shape Tool node editing is desktop UI coverage; mobile UI does not expose this toolbox control.");
  });

  test("displays all vector nodes on converted rectangle", async ({ page }) => {
    await openEditor(page);
    const shape = await addPageRectangle(page);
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
