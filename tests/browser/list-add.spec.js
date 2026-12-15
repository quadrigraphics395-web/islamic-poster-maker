import { test, expect } from '@playwright/test';
test('List add menu buttons', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(3000);
  const pageSetup = page.getByRole('dialog', { name: 'Page Setup' });
  if (await pageSetup.isVisible()) await pageSetup.getByRole('button', { name: 'Close Page Setup' }).click();
  const menu = page.locator('#editor-menu-add');
  const summary = menu.locator('summary');
  if (!(await menu.evaluate((element) => element.open))) await summary.click();
  await page.waitForTimeout(1000);
  const buttons = await menu.locator('button').allTextContents();
  console.log('Add menu buttons:', JSON.stringify(buttons));
});
