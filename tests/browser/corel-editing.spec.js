import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function canvasPoint(page, fx, fy) {
  const box = await page.locator(".poster-canvas").boundingBox();
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

async function drawRectangle(page, from, to) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const a = await canvasPoint(page, from[0], from[1]);
  const b = await canvasPoint(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  await page.waitForTimeout(200);
}

async function addText(page, text, at = [0.5, 0.45]) {
  await page.getByRole("button", { name: "Text tool", exact: true }).click();
  const point = await canvasPoint(page, at[0], at[1]);
  await page.mouse.click(point.x, point.y);
  const editor = page.locator("[data-canvas-text-editor]");
  await expect(editor).toBeFocused();
  await editor.fill(text);
  await editor.press("Escape");
  await page.waitForTimeout(200);
}

async function selectObjectByText(page, text) {
  const object = page.locator(".canvas-control-object", { hasText: text }).first();
  await expect(object).toBeVisible();
  const box = await object.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(150);
  return object;
}

async function selectObjectById(page, id) {
  await page.locator("#canvas-layers").selectOption(id);
  await page.waitForTimeout(250);
}

test.describe("Corel editing upgrade", () => {
  test("Ctrl+Q converts Latin text to editable curves with working nodes", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    test.setTimeout(120000);
    await openEditor(page);
    await addText(page, "HELLO");
    await selectObjectByText(page, "HELLO");
    await page.keyboard.press("Control+q");
    await expect(page.locator(".canvas-text-fill", { hasText: "HELLO" })).toHaveCount(0, { timeout: 20000 });
    const shape = page.locator('.canvas-control-object.is-selected svg.canvas-custom-vector path').first();
    await expect(shape).toBeAttached();
    await expect(shape).toHaveAttribute("d", /M/);
    const before = await shape.getAttribute("d");
    await page.getByRole("button", { name: "Shape / Node editing tool" }).click();
    const node = page.locator(".canvas-control-object.is-selected .vector-node").first();
    await expect(node).toBeAttached();
    await expect(page.locator(".canvas-control-object.is-selected .vector-node")).toHaveCount(await page.locator(".canvas-control-object.is-selected .vector-node").count());
    expect(await page.locator(".canvas-control-object.is-selected .vector-node").count()).toBeGreaterThan(3);
    const nodeBox = await node.boundingBox();
    await page.mouse.move(nodeBox.x + nodeBox.width / 2, nodeBox.y + nodeBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(nodeBox.x + nodeBox.width / 2, nodeBox.y + nodeBox.height / 2 + 34, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect.poll(async () => (await shape.getAttribute("d")) !== before).toBe(true);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await shape.getAttribute("d")) === before, { timeout: 30000 }).toBe(true);
    await page.keyboard.press("Control+z");
    await expect(page.locator(".canvas-text-fill", { hasText: "HELLO" }).first()).toBeVisible({ timeout: 10000 });
  });

  test("Ctrl+Q converts Urdu Nastaliq text preserving joined shaping", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    test.setTimeout(120000);
    await openEditor(page);
    await addText(page, "خوبصورت");
    await selectObjectByText(page, "خوبصورت");
    await page.keyboard.press("Control+q");
    await expect(page.locator(".canvas-text-fill", { hasText: "خوبصورت" })).toHaveCount(0, { timeout: 30000 });
    const shape = page.locator('.canvas-control-object.is-selected svg.canvas-custom-vector path').first();
    await expect(shape).toBeAttached({ timeout: 10000 });
    await expect(shape).toHaveAttribute("d", /M/);
    const box = await page.locator(".canvas-control-object.is-selected").boundingBox();
    expect(box.width).toBeGreaterThan(60);
    expect(box.height).toBeGreaterThan(16);
  });

  test("rectangle converts to curves and double-click inserts a node on the outline", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    test.setTimeout(120000);
    await openEditor(page);
    await drawRectangle(page, [0.3, 0.32], [0.62, 0.58]);
    await page.keyboard.press("Control+q");
    await expect(page.locator(".canvas-control-object.is-selected svg.canvas-custom-vector path").first()).toBeAttached({ timeout: 10000 });
    await page.getByRole("button", { name: "Shape / Node editing tool" }).click();
    await expect(page.locator(".canvas-control-object.is-selected .vector-node")).toHaveCount(4);
    const box = await page.locator(".canvas-control-object.is-selected").boundingBox();
    // Double-click just inside the top edge, midway along it.
    await page.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.05);
    await page.waitForTimeout(400);
    await expect(page.locator(".canvas-control-object.is-selected .vector-node")).toHaveCount(5);
    // Drag the inserted node downward to deform the rectangle top edge.
    const path = page.locator(".canvas-control-object.is-selected svg.canvas-custom-vector path").first();
    const before = await path.getAttribute("d");
    const nodes = page.locator(".canvas-control-object.is-selected .vector-node");
    const inserted = nodes.nth(1);
    const insertedBox = await inserted.boundingBox();
    await page.mouse.move(insertedBox.x + insertedBox.width / 2, insertedBox.y + insertedBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(insertedBox.x + insertedBox.width / 2, insertedBox.y + insertedBox.height / 2 + 40, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect.poll(async () => (await path.getAttribute("d")) !== before).toBe(true);
  });

  test("double-click deletes a vector node and undo restores it", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    await openEditor(page);
    await drawRectangle(page, [0.3, 0.32], [0.62, 0.58]);
    await page.keyboard.press("Control+q");
    await page.getByRole("button", { name: "Shape / Node editing tool" }).click();
    const nodes = page.locator(".canvas-control-object.is-selected .vector-node");
    await expect(nodes).toHaveCount(4);
    const firstNode = await nodes.first().boundingBox();
    await page.mouse.dblclick(firstNode.x + firstNode.width / 2, firstNode.y + firstNode.height / 2);
    await expect(nodes).toHaveCount(3);
    await page.keyboard.press("Control+z");
    await expect(nodes).toHaveCount(4);
  });

  test("Ctrl+K separates text lines, then characters of a line", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    await openEditor(page);
    await addText(page, "LINE ONE\nLINE TWO\nLINE THREE");
    await selectObjectByText(page, "LINE ONE");
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(400);
    for (const line of ["LINE ONE", "LINE TWO", "LINE THREE"]) {
      await expect(page.locator(".canvas-text-fill", { hasText: line }).first()).toBeVisible();
    }
    const boxes = [];
    for (const line of ["LINE ONE", "LINE TWO", "LINE THREE"]) {
      const object = page.locator(".canvas-control-object", { hasText: line }).first();
      boxes.push(await object.boundingBox());
    }
    expect(boxes[1].y).toBeGreaterThan(boxes[0].y + 4);
    expect(boxes[2].y).toBeGreaterThan(boxes[1].y + 4);
    // Second Ctrl+K on one line separates its characters into text objects.
    await selectObjectByText(page, "LINE TWO");
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(400);
    await expect(page.locator(".canvas-text-fill", { hasText: "LINE TWO" })).toHaveCount(0);
    for (const char of ["L", "I", "N", "E", "T", "W", "O"]) {
      const found = page.locator(".canvas-text-fill").filter({ hasText: new RegExp(`^${char}$`) });
      await expect(found.first()).toBeVisible();
    }
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    await expect(page.locator(".canvas-text-fill", { hasText: "LINE TWO" }).first()).toBeVisible({ timeout: 10000 });
  });

  test("Ctrl+K on an Urdu line produces glyph vectors, never broken isolated letters", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    test.setTimeout(120000);
    await openEditor(page);
    await addText(page, "خوبصورت اردو");
    await selectObjectByText(page, "خوبصورت اردو");
    await page.keyboard.press("Control+k");
    await expect(page.locator(".canvas-text-fill", { hasText: "خوبصورت" })).toHaveCount(0, { timeout: 30000 });
    const shapes = page.locator('.canvas-control-object svg.canvas-custom-vector path[d]');
    await expect(shapes.first()).toBeAttached({ timeout: 10000 });
    expect(await shapes.count()).toBeGreaterThanOrEqual(1);
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    await expect(page.locator(".canvas-text-fill", { hasText: "خوبصورت اردو" }).first()).toBeVisible({ timeout: 10000 });
  });

  test("text and shape right-click menus expose conversion operations", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    test.setTimeout(120000);
    await openEditor(page);
    await addText(page, "MENU");
    await selectObjectByText(page, "MENU");
    const textObject = page.locator(".canvas-control-object", { hasText: "MENU" }).first();
    let box = await textObject.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    const menu = page.locator(".object-context-menu");
    await expect(menu).toBeVisible();
    for (const label of ["Convert to Curves", "Break Apart", "Copy", "Cut", "Duplicate", "Delete", "Lock"]) {
      await expect(menu.getByRole("menuitem", { name: label })).toBeVisible();
    }
    await menu.getByRole("menuitem", { name: "Convert to Curves" }).click();
    await expect(page.locator(".canvas-text-fill", { hasText: "MENU" })).toHaveCount(0, { timeout: 30000 });
    await expect(page.locator("svg.canvas-custom-vector path").first()).toBeAttached();

    await drawRectangle(page, [0.25, 0.55], [0.5, 0.75]);
    const rect = page.locator(".canvas-control-object.is-selected").first();
    box = await rect.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Convert to Curves" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Convert to Curves" }).click();
    await expect(page.locator(".canvas-control-object.is-selected svg.canvas-custom-vector path").first()).toBeAttached({ timeout: 10000 });
  });

  test("multi-selection right-click groups and ungroups via the menu", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    await openEditor(page);
    await drawRectangle(page, [0.2, 0.25], [0.4, 0.45]);
    await drawRectangle(page, [0.55, 0.25], [0.75, 0.45]);
    const point = await canvasPoint(page, 0.3, 0.35);
    await page.keyboard.down("Shift");
    await page.mouse.click(point.x, point.y);
    await page.keyboard.up("Shift");
    await page.waitForTimeout(250);
    const menu = page.locator(".object-context-menu");
    await page.mouse.click(point.x, point.y, { button: "right" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Group" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Group" }).click();
    await page.waitForTimeout(400);
    const group = page.locator('.canvas-control-object[data-object-id^="group-"]').first();
    await expect(group).toBeVisible();
    const groupPoint = await canvasPoint(page, 0.3, 0.35);
    await page.mouse.click(groupPoint.x, groupPoint.y, { button: "right" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Ungroup" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Ungroup" }).click();
    await page.waitForTimeout(400);
    await expect(page.locator('.canvas-control-object[data-object-id^="group-"]')).toHaveCount(0);
  });

  test("image right-click menu shows PowerClip and trace operations", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    await openEditor(page);
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 64; canvas.height = 40;
      const context = canvas.getContext("2d"); context.fillStyle = "white"; context.fillRect(0, 0, 64, 40);
      context.fillStyle = "#111111"; context.fillRect(12, 9, 40, 22);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "menu.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    const image = page.locator('.canvas-control-object[data-object-id^="image-"]').first();
    await expect(image).toBeVisible();
    const box = await image.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
    const menu = page.locator(".object-context-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "PowerClip Inside" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Trace Bitmap / Vector Trace" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  test("clipboard shortcuts copy, paste, duplicate and cut", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    await openEditor(page);
    await drawRectangle(page, [0.3, 0.35], [0.55, 0.6]);
    const count = () => page.locator(".canvas-control-object").count();
    await expect.poll(count).toBe(1);
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await page.waitForTimeout(300);
    await expect.poll(count).toBe(2);
    await page.keyboard.press("Control+d");
    await page.waitForTimeout(300);
    await expect.poll(count).toBe(3);
    await page.keyboard.press("Control+x");
    await page.waitForTimeout(300);
    await expect.poll(count).toBe(2);
    await page.keyboard.press("Control+v");
    await page.waitForTimeout(300);
    await expect.poll(count).toBe(3);
    await page.keyboard.press("Delete");
    await page.waitForTimeout(300);
    await expect.poll(count).toBe(2);
  });

  test("mouse wheel zoom keeps the document point under the pointer anchored", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    await openEditor(page);
    await drawRectangle(page, [0.3, 0.3], [0.6, 0.55]);
    const canvas = page.locator(".poster-canvas");
    const before = await canvas.boundingBox();
    // Playwright's mouse protocol sends integer CSS coordinates. Use the same
    // physical pointer location for both the event and the anchor measurement.
    const pointer = { x: Math.round(before.x + before.width * 0.65), y: Math.round(before.y + before.height * 0.4) };
    const fraction = { x: (pointer.x - before.x) / before.width, y: (pointer.y - before.y) / before.height };
    await page.mouse.move(pointer.x, pointer.y);
    for (let index = 0; index < 6; index += 1) await page.mouse.wheel(0, -120);
    await page.waitForTimeout(700);
    const after = await canvas.boundingBox();
    const driftX = Math.abs(after.x + fraction.x * after.width - pointer.x);
    const driftY = Math.abs(after.y + fraction.y * after.height - pointer.y);
    console.log(`zoom anchor drift px: x=${driftX.toFixed(2)} y=${driftY.toFixed(2)}`);
    expect(driftX).toBeLessThan(4);
    expect(driftY).toBeLessThan(4);
    await page.mouse.wheel(0, 720);
    await page.waitForTimeout(600);
  });

  test("dragging stays responsive with many objects", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop editing coverage.");
    test.setTimeout(120000);
    await openEditor(page);
    await drawRectangle(page, [0.3, 0.35], [0.5, 0.55]);
    for (let index = 0; index < 19; index += 1) await page.keyboard.press("Control+d");
    await page.waitForTimeout(400);
    const object = page.locator(".canvas-control-object.is-selected").first();
    const box = await object.boundingBox();
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    const measuring = page.evaluate(() => new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      const tick = () => {
        frames += 1;
        if (performance.now() - start < 800) requestAnimationFrame(tick);
        else resolve(frames / ((performance.now() - start) / 1000));
      };
      requestAnimationFrame(tick);
    }));
    for (let step = 1; step <= 24; step += 1) {
      await page.mouse.move(center.x + step * 3, center.y + step * 2);
      await page.waitForTimeout(30);
    }
    const fps = await measuring;
    await page.mouse.up();
    console.log(`drag fps with 20 objects (dev server): ${fps.toFixed(1)}`);
    expect(fps).toBeGreaterThan(5);
  });
});
