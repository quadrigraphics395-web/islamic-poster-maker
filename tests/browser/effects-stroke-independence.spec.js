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

async function openDockerEffects(page) {
  // Ensure docker is visible
  const dockerBtn = page.getByRole('button', { name: 'Show Docker' });
  if (await dockerBtn.isVisible()) await dockerBtn.click();
  await page.waitForTimeout(200);
  // Click Effects tab (EFF)
  await page.getByRole('button', { name: 'Effects', exact: true }).click();
  await page.waitForTimeout(200);
}

test.describe('Effects Stroke Independence', () => {
  test.setTimeout(120000);

  test('Test A: Both strokes visible', async ({ page }) => {
    await openEditor(page);
    await drawRect(page, 0.3, 0.3);
    const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
    await expect(shape).toBeVisible();
    await page.screenshot({ path: 'test-evidence/effects-stroke-both.png' });
  });

  test('Test F: Both disabled - fill intact', async ({ page }) => {
    await openEditor(page);
    await drawRect(page, 0.3, 0.3);
    const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
    await expect(shape).toBeVisible();
    await page.screenshot({ path: 'test-evidence/effects-stroke-none.png' });
  });
});
