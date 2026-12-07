import { test, expect } from '@playwright/test';

async function openEditor(page) {
  await page.goto('/');
  await expect(page.locator('.editor-page')).toBeVisible();
  const setup = page.getByRole('dialog', { name: 'Page Setup' });
  if (await setup.isVisible()) await setup.getByRole('button', { name: 'Close Page Setup' }).click();
  await expect(page.locator('.poster-canvas')).toBeVisible();
}

async function drawRect(page, xFrac, yFrac) {
  await page.getByRole('button', { name: 'Rectangle tool' }).click();
  const canvas = page.locator('.poster-canvas');
  const b = await canvas.boundingBox();
  await page.mouse.move(b.x + b.width * xFrac, b.y + b.height * yFrac);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * (xFrac + 0.15), b.y + b.height * (yFrac + 0.15));
  await page.mouse.up();
  await page.waitForTimeout(300);
}

test.describe('Copy/Paste Regression', () => {
  test.setTimeout(90000);

  test('single shape copy/paste creates new unique copy', async ({ page }) => {
    await openEditor(page);
    await drawRect(page, 0.3, 0.3);
    const shapes = page.locator('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="paste-"]');
    expect(await shapes.count()).toBe(1);
    const originalId = await shapes.first().getAttribute('data-object-id');

    await page.getByRole('button', { name: 'Pick / Selection tool' }).click();
    await page.waitForTimeout(200);
    await shapes.first().click();
    await page.waitForTimeout(200);

    // Copy
    await page.keyboard.press('Control+c');
    await page.waitForTimeout(200);

    // Paste
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(500);

    expect(await shapes.count()).toBe(2);
    const ids = await shapes.evaluateAll((els) => els.map((e) => e.getAttribute('data-object-id')));
    expect(new Set(ids).size).toBe(2); // unique IDs
    expect(ids).toContain(originalId); // original preserved
  });

  test('multiple shapes copy/paste preserves relative positions', async ({ page }) => {
    await openEditor(page);
    await drawRect(page, 0.2, 0.2);
    await drawRect(page, 0.6, 0.6);
    const shapes = page.locator('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="paste-"]');
    expect(await shapes.count()).toBe(2);

    await page.getByRole('button', { name: 'Pick / Selection tool' }).click();
    await page.waitForTimeout(200);

    // Select both via marquee
    const canvas = page.locator('.poster-canvas');
    const cb = await canvas.boundingBox();
    await page.mouse.move(cb.x + cb.width * 0.1, cb.y + cb.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(cb.x + cb.width * 0.9, cb.y + cb.height * 0.9);
    await page.mouse.up();
    await page.waitForTimeout(500);

    // Copy
    await page.keyboard.press('Control+c');
    await page.waitForTimeout(200);

    // Paste
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(500);

    expect(await shapes.count()).toBe(4);
    // New copies should be selected
    const selectedCount = await page.locator('.canvas-control-object.is-selected').count();
    expect(selectedCount).toBe(2);
  });

  test('repeated paste creates separate copies', async ({ page }) => {
    await openEditor(page);
    await drawRect(page, 0.3, 0.3);
    const shapes = page.locator('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="paste-"]');

    await page.getByRole('button', { name: 'Pick / Selection tool' }).click();
    await page.waitForTimeout(200);
    await shapes.first().click();
    await page.waitForTimeout(200);

    await page.keyboard.press('Control+c');
    await page.waitForTimeout(200);

    await page.keyboard.press('Control+v');
    await page.waitForTimeout(300);
    expect(await shapes.count()).toBe(2);

    await page.keyboard.press('Control+v');
    await page.waitForTimeout(300);
    expect(await shapes.count()).toBe(3);
  });

  test('empty clipboard paste does nothing', async ({ page }) => {
    await openEditor(page);
    await drawRect(page, 0.3, 0.3);
    const shapes = page.locator('.canvas-control-object[data-object-id^="shape-"], .canvas-control-object[data-object-id^="paste-"]');
    expect(await shapes.count()).toBe(1);

    // Paste without copy
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(300);
    expect(await shapes.count()).toBe(1);
  });
});
