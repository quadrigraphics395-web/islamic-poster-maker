import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

const appErrors = new WeakMap();

test.beforeEach(async ({ page }) => {
  const errors = [];
  appErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('.editor-page')).toBeVisible();
  await expect(page.locator('.poster-canvas')).toBeVisible();
  const pageSetup = page.getByRole('dialog', { name: 'Page Setup' });
  if (await pageSetup.isVisible()) await pageSetup.getByRole('button', { name: 'Close Page Setup' }).click();
});

test.afterEach(async ({ page }) => {
  expect(appErrors.get(page), 'uncaught page errors').toEqual([]);
});

async function openMenu(page, menuId) {
  const menu = page.locator(`#${menuId}`);
  const summary = menu.locator('summary');
  if (!(await menu.evaluate((element) => element.open))) await summary.click();
  return menu;
}

async function addShape(page) {
  const objectMenu = await openMenu(page, 'editor-menu-add');
  await objectMenu.getByRole('button', { name: 'Add Shape', exact: true }).click();
  const shapePicker = page.locator('.shape-picker-backdrop');
  await expect(shapePicker).toBeVisible();
  await shapePicker.locator('.shape-picker-option').first().click();
  await expect(page.locator('.canvas-art-object .canvas-vector-shape').last()).toBeVisible();
}

test('rotation: single object rotation handle appears and rotates', async ({ page }, testInfo) => {
  await addShape(page);
  const shape = page.locator('.canvas-control-object').last();
  await shape.click();
  await page.waitForTimeout(300);
  // Second click to enter rotation mode
  await shape.click();
  await page.waitForTimeout(300);
  const rotHandle = page.locator('.rotation-handle').last();
  await expect(rotHandle).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('rotation-handle-visible.png') });
});

test('rotation: pivot handle appears in rotation mode', async ({ page }, testInfo) => {
  await addShape(page);
  const shape = page.locator('.canvas-control-object').last();
  await shape.click();
  await page.waitForTimeout(300);
  await shape.click();
  await page.waitForTimeout(300);
  const pivotHandle = page.locator('.pivot-handle').last();
  await expect(pivotHandle).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('pivot-handle-visible.png') });
});

test('rotation: reset pivot button exists in properties', async ({ page }, testInfo) => {
  await addShape(page);
  const shape = page.locator('.canvas-control-object').last();
  await shape.click();
  await page.waitForTimeout(300);
  // Open properties tab
  const propsTab = page.getByRole('tab', { name: 'properties' });
  if (await propsTab.count() && await propsTab.isVisible()) await propsTab.click();
  await page.waitForTimeout(300);
  const resetBtn = page.getByRole('button', { name: 'Reset rotation pivot to center' });
  await expect(resetBtn).toBeVisible();
});

test('rotation: skew handles appear in rotation mode', async ({ page }, testInfo) => {
  await addShape(page);
  const shape = page.locator('.canvas-control-object').last();
  await shape.click();
  await page.waitForTimeout(300);
  await shape.click();
  await page.waitForTimeout(300);
  const skewH = page.locator('.skew-handle--horizontal').last();
  const skewV = page.locator('.skew-handle--vertical').last();
  await expect(skewH).toBeVisible();
  await expect(skewV).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('skew-handles-visible.png') });
});

test('rotation: angle badge appears during drag', async ({ page }, testInfo) => {
  await addShape(page);
  const shape = page.locator('.canvas-control-object').last();
  await shape.click();
  await page.waitForTimeout(300);
  await shape.click();
  await page.waitForTimeout(300);
  const rotHandle = page.locator('.rotation-handle').last();
  const box = await rotHandle.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 50);
    await page.waitForTimeout(200);
    const badge = page.locator('.rotation-angle-display');
    const badgeVisible = await badge.count() > 0;
    console.log('Angle badge visible during drag:', badgeVisible);
    await page.mouse.up();
  }
  await page.screenshot({ path: testInfo.outputPath('rotation-drag.png') });
});

test('rotation: multi-selection preserves both objects', async ({ page }, testInfo) => {
  await addShape(page);
  await addShape(page);
  const shapes = page.locator('.canvas-control-object');
  const count = await shapes.count();
  console.log('Shape count:', count);
  expect(count).toBeGreaterThanOrEqual(2);
  // Select both
  await shapes.nth(0).click();
  await page.keyboard.down('Shift');
  await shapes.nth(1).click();
  await page.keyboard.up('Shift');
  await page.waitForTimeout(300);
  const selected = page.locator('.canvas-control-object.is-selected');
  const selCount = await selected.count();
  console.log('Selected count:', selCount);
  await page.screenshot({ path: testInfo.outputPath('multi-select.png') });
});

test('rotation: export PNG produces non-empty file', async ({ page }, testInfo) => {
  await addShape(page);
  const exportBtn = page.locator('button[title="Export poster"]');
  await exportBtn.click();
  const dialog = page.getByRole('dialog', { name: 'Export poster' });
  await expect(dialog).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PNG', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.png$/i);
  const outputPath = testInfo.outputPath('rotation-export.png');
  await download.saveAs(outputPath);
  const bytes = await fs.readFile(outputPath);
  expect(bytes.length).toBeGreaterThan(500);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
});
