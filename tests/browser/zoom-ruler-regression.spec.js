import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function readZoom(page) {
  return Number((await page.locator(".editor-command-bar .command-zoom-value").textContent()).replace("%", ""));
}

async function wheelToZoom(page, target) {
  const wrap = await page.locator(".canvas-wrap").boundingBox();
  await page.mouse.move(wrap.x + wrap.width / 2, wrap.y + wrap.height / 2);
  const zoomIn = page.locator(".editor-command-bar button[aria-label='Zoom in']");
  const zoomOut = page.locator(".editor-command-bar button[aria-label='Zoom out']");
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const current = await readZoom(page);
    if (current < target && current * 1.2 > target * 0.9) break;
    if (current > target && current / 1.2 < target * 1.1) break;
    const button = current < target ? zoomIn : zoomOut;
    await button.click();
    await expect.poll(() => readZoom(page)).not.toBe(current);
  }
  const current = await readZoom(page);
  const requestedDelta = -100 * Math.log(target / current) / Math.log(1.2);
  const deltaY = Math.max(-240, Math.min(240, Math.round(requestedDelta)));
  if (deltaY) {
    await page.mouse.move(wrap.x + wrap.width / 2, wrap.y + wrap.height / 2);
    await page.mouse.wheel(0, deltaY);
  }
  await expect.poll(() => readZoom(page)).toBeGreaterThan(target * 0.98);
  await expect.poll(() => readZoom(page)).toBeLessThan(target * 1.02);
}

test.describe("desktop zoom and ruler regressions", () => {
  test.setTimeout(90000);

  test("toolbar, wheel, and keyboard zoom stop at 2000% and zoom out", async ({ page }) => {
    await openEditor(page);
    const zoomIn = page.locator(".editor-command-bar button[aria-label='Zoom in']");
    const wrap = await page.locator(".canvas-wrap").boundingBox();
    await page.mouse.move(wrap.x + wrap.width / 2, wrap.y + wrap.height / 2);
    const beforeSingleWheel = await readZoom(page);
    await page.mouse.wheel(0, -100000);
    await expect.poll(() => readZoom(page)).toBeGreaterThan(beforeSingleWheel);
    const afterSingleWheel = await readZoom(page);
    const oneEventCapTarget = Math.min(2000, beforeSingleWheel * Math.pow(1.2, 2.4));
    expect(Math.abs(afterSingleWheel - oneEventCapTarget)).toBeLessThan(2);
    expect(afterSingleWheel).toBeLessThan(2000);
    for (let attempt = 0; attempt < 24 && await readZoom(page) < 2000; attempt += 1) {
      const beforeWheel = await readZoom(page);
      await page.mouse.wheel(0, -100000);
      await expect.poll(() => readZoom(page)).toBeGreaterThan(beforeWheel);
    }
    await expect(page.locator(".editor-command-bar .command-zoom-value")).toHaveText("2000%");
    await page.locator(".editor-command-bar button[aria-label='Zoom out']").click();
    await zoomIn.click();
    await expect(page.locator(".editor-command-bar .command-zoom-value")).toHaveText("2000%");
    await zoomIn.click();
    await expect(page.locator(".editor-command-bar .command-zoom-value")).toHaveText("2000%");

    await page.mouse.wheel(0, 1);
    await page.mouse.wheel(0, -1000);
    await expect(page.locator(".editor-command-bar .command-zoom-value")).toHaveText("2000%");
    const zoomedWrap = await page.locator(".canvas-wrap").boundingBox();
    await page.mouse.move(zoomedWrap.x + zoomedWrap.width * 0.8, zoomedWrap.y + zoomedWrap.height * 0.8);
    await page.mouse.wheel(0, 500);
    await expect.poll(() => readZoom(page)).toBeLessThan(2000);

    await page.mouse.wheel(0, -100000);
    await page.keyboard.press("Control++");
    await expect(page.locator(".editor-command-bar .command-zoom-value")).toHaveText("2000%");
    await page.keyboard.press("Control+Minus");
    await expect.poll(() => readZoom(page)).toBeLessThan(2000);
    await page.keyboard.press("Control+0");
    expect(await readZoom(page)).toBeGreaterThan(0);
  });

  for (const target of [25, 100, 400, 800, 1200, 1500, 2000]) {
    test(`rulers stay above page and artwork at ${target}% while panned`, async ({ page }) => {
      await openEditor(page);
      await wheelToZoom(page, target);
      const horizontal = page.locator("[data-ruler-axis='horizontal']");
      const vertical = page.locator("[data-ruler-axis='vertical']");
      const layering = await page.evaluate(() => {
        const plane = document.querySelector(".workspace-plane");
        const horizontalRuler = document.querySelector("[data-ruler-axis='horizontal']");
        const verticalRuler = document.querySelector("[data-ruler-axis='vertical']");
        return {
          plane: Number(getComputedStyle(plane).zIndex),
          horizontal: Number(getComputedStyle(horizontalRuler).zIndex),
          vertical: Number(getComputedStyle(verticalRuler).zIndex),
        };
      });
      expect(layering.horizontal).toBeGreaterThan(layering.plane);
      expect(layering.vertical).toBeGreaterThan(layering.plane);
      await expect(horizontal).toBeVisible();
      await expect(vertical).toBeVisible();
      await page.keyboard.press("h");
      const wrapBounds = await page.locator(".canvas-wrap").boundingBox();
      await page.mouse.move(wrapBounds.x + 100, wrapBounds.y + 100);
      await page.mouse.down();
      await page.mouse.move(wrapBounds.x + 130, wrapBounds.y + 120);
      await page.mouse.up();
      await expect(horizontal).toBeVisible();
      await expect(vertical).toBeVisible();
    });
  }
});
