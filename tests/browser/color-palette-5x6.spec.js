import { test, expect } from '@playwright/test';

test.describe('Color Palette - 5x6 Color Family Flyout', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);
  });

  async function addSelectedRectangle(page) {
    await page.getByRole('button', { name: 'Rectangle tool' }).click();
    const canvas = page.locator('.poster-canvas');
    const bounds = await canvas.boundingBox();
    await page.mouse.move(bounds.x + bounds.width * 0.24, bounds.y + bounds.height * 0.24);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.42, bounds.y + bounds.height * 0.4, { steps: 4 });
    await page.mouse.up();
    const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
    await expect(shape).toBeVisible();
    await page.getByRole('button', { name: 'Pick / Selection tool', exact: true }).click();
    await shape.click();
    return shape.locator('.canvas-primitive-vector rect');
  }

  test('desktop command toolbar icons are compact and toolbox controls remain usable', async ({ page }, testInfo) => {
    const commandButtons = page.locator('.editor-command-actions .editor-command-item > button');
    const toolboxButtons = page.locator('.editor-toolbox > button');
    await expect(commandButtons.first()).toBeVisible();
    await expect(toolboxButtons.first()).toBeVisible();

    for (const [label, buttons, expectedSize] of [['top actions', commandButtons, 30], ['left toolbox', toolboxButtons, 19]]) {
      const boxes = await buttons.evaluateAll((elements) => elements.map((button) => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }));
      expect(boxes.length, `${label} button count`).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(box.width, `${label} width`).toBe(expectedSize);
        expect(box.height, `${label} height`).toBe(expectedSize);
      }

      const iconRects = await buttons.locator('svg.tool-icon').evaluateAll((icons) => icons.map((icon) => {
        const rect = icon.getBoundingClientRect();
        const parent = icon.parentElement.getBoundingClientRect();
        return { width: rect.width, height: rect.height, x: rect.x, y: rect.y, parentX: parent.x, parentY: parent.y, parentRight: parent.right, parentBottom: parent.bottom };
      }));
      for (const icon of iconRects) {
        expect(icon.width).toBeGreaterThan(0);
        expect(icon.height).toBeGreaterThan(0);
        expect(icon.width).toBeLessThanOrEqual(label === 'top actions' ? 17 : 13);
        expect(icon.height).toBeLessThanOrEqual(label === 'top actions' ? 17 : 13);
        expect(icon.x).toBeGreaterThanOrEqual(icon.parentX);
        expect(icon.y).toBeGreaterThanOrEqual(icon.parentY);
        expect(icon.x + icon.width).toBeLessThanOrEqual(icon.parentRight);
        expect(icon.y + icon.height).toBeLessThanOrEqual(icon.parentBottom);
      }
      console.log(`${label}: ${boxes.length} button surfaces at ${expectedSize}x${expectedSize}; ${iconRects.length} contained icons`);
    }

    const zoom = page.locator('.editor-command-actions').getByRole('button', { name: 'Zoom in', exact: true });
    const zoomReadout = page.locator('.command-zoom-value');
    const beforeZoom = await zoomReadout.textContent();
    await zoom.click();
    await expect(zoomReadout).not.toHaveText(beforeZoom);

    const rectangleTool = page.getByRole('button', { name: 'Rectangle tool' });
    await rectangleTool.click();
    await expect(rectangleTool).toHaveAttribute('aria-pressed', 'true');

    const advancedToggle = page.getByRole('button', { name: 'Open advanced and color tools' });
    await advancedToggle.click();
    const advancedButtons = page.locator('.advanced-toolbox-flyout .toolbox-flyout-item > button');
    await expect(advancedButtons.first()).toBeVisible();
    const advancedBoxes = await advancedButtons.evaluateAll((elements) => elements.map((button) => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }));
    expect(advancedBoxes).toHaveLength(8);
    for (const box of advancedBoxes) {
      expect(box.width).toBe(19);
      expect(box.height).toBe(19);
    }
    await page.screenshot({ path: testInfo.outputPath('toolbar-controls-19px.png') });
    await page.locator('.toolbox-flyout-item > label').filter({ hasText: 'Contour' }).click();
    await expect(advancedToggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('compact palette keeps 19px swatches and its shade flyout inside the viewport', async ({ page }) => {
    const vectorMenu = page.locator('#editor-menu-vector');
    await vectorMenu.locator('summary').click();
    const compactPalette = vectorMenu.locator('.qadri-color-palette.is-compact');
    await expect(compactPalette).toBeVisible();
    const swatch = compactPalette.locator('.palette-swatch:not(.palette-swatch-none)').first();
    const swatchBox = await swatch.boundingBox();
    expect(swatchBox.width).toBe(19);
    expect(swatchBox.height).toBe(19);

    await swatch.dispatchEvent('pointerdown', { button: 0, pointerType: 'touch' });
    await page.waitForTimeout(500);
    await swatch.dispatchEvent('pointerup', { button: 0, pointerType: 'touch' });
    const flyout = page.locator('.shade-flyout');
    await expect(flyout).toBeVisible();
    const flyoutBox = await flyout.boundingBox();
    const shadeBoxes = await flyout.locator('.shade-swatch').evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }));
    expect(shadeBoxes).toHaveLength(30);
    for (const box of shadeBoxes) {
      expect(box.width).toBe(19);
      expect(box.height).toBe(19);
    }
    expect(flyoutBox.x).toBeGreaterThanOrEqual(0);
    expect(flyoutBox.x + flyoutBox.width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
    expect(flyoutBox.width).toBe(113);
    const firstRowGap = await flyout.locator('.shade-swatch').nth(1).evaluate((element) => {
      const first = element.previousElementSibling.getBoundingClientRect();
      const current = element.getBoundingClientRect();
      return current.x - first.right;
    });
    expect(firstRowGap).toBe(2);
  });

  test('quick click fills, right click outlines, shade selection applies, and Escape/outside click close', async ({ page }) => {
    const rect = await addSelectedRectangle(page);
    const palette = page.locator('.desktop-color-rail .qadri-color-palette');
    const swatches = palette.locator('.palette-swatch:not(.palette-swatch-none)');
    await palette.getByRole('button', { name: 'Fill', exact: true }).click();

    const red = swatches.nth(6);
    await red.click();
    await expect(rect).toHaveAttribute('fill', '#e53935');
    await swatches.nth(18).click({ button: 'right' });
    await expect(rect).toHaveAttribute('stroke', '#2875d2');

    const beforeHold = await rect.getAttribute('fill');
    const green = swatches.nth(13);
    await green.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    const flyout = page.locator('.shade-flyout');
    await flyout.waitFor({ state: 'visible' });
    await expect(rect).toHaveAttribute('fill', beforeHold);

    const shade = flyout.locator('.shade-swatch').nth(11);
    const shadeHex = await shade.evaluate((button) => button.style.getPropertyValue('--swatch-color'));
    await shade.click();
    await expect(rect).toHaveAttribute('fill', shadeHex);
    await expect(flyout).toBeHidden();

    const blue = swatches.nth(18);
    await blue.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await expect(flyout).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(flyout).toBeHidden();

    const yellow = swatches.nth(11);
    await yellow.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await expect(flyout).toBeVisible();
    await page.locator('.poster-canvas').click({ position: { x: 10, y: 10 } });
    await expect(flyout).toBeHidden();
  });

  test('Color Family flyout opens on LEFT with 5x6=30 shades', async ({ page }, testInfo) => {
    const railPalette = page.locator('.desktop-color-rail .qadri-color-palette');
    await railPalette.waitFor({ state: 'visible', timeout: 10000 });

    const rail = page.locator('.desktop-color-rail');
    const railBox = await rail.boundingBox();
    const runtime = await page.evaluate(() => ({
      href: window.location.href,
      appResources: performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => /\/src\/(App\.jsx|App\.css)/.test(name)),
      serviceWorker: navigator.serviceWorker?.controller?.scriptURL ?? null,
    }));
    console.log('Live app runtime:', runtime);
    expect(runtime.href).toBe('http://127.0.0.1:4173/');
    expect(runtime.appResources.some((name) => name.includes('/src/App.css'))).toBe(true);
    expect(runtime.serviceWorker).toBeNull();
    expect(railBox.width).toBe(54);

    // Test with Red swatch (index 6 in BASE_COLORS - White, Black, Charcoal, Grey, Light Grey, Cream, Red)
    const swatch = railPalette.locator('.palette-swatch:not(.palette-swatch-none)').nth(6);
    await swatch.waitFor({ state: 'visible', timeout: 10000 });
    const swatchBox = await swatch.boundingBox();
    expect(swatchBox.width).toBe(19);
    expect(swatchBox.height).toBe(19);
    await page.screenshot({ path: testInfo.outputPath('palette-rail.png') });

    // Hold to open flyout
    await swatch.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(500);

    const flyout = page.locator('.shade-flyout');
    await flyout.waitFor({ state: 'visible', timeout: 5000 });

    const flyoutBox = await flyout.boundingBox();
    console.log('Flyout box:', flyoutBox);
    console.log('Rail box:', railBox);
    console.log('Swatch box:', swatchBox);
    expect(flyoutBox.width).toBe(113);

    // Verify flyout is on LEFT side
    const flyoutRightEdge = flyoutBox.x + flyoutBox.width;
    const railLeftEdge = railBox.x;
    const gap = railLeftEdge - flyoutRightEdge;
    console.log(`Flyout right edge: ${flyoutRightEdge}, Rail left edge: ${railLeftEdge}, Gap: ${gap}px`);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(10);

    // Verify 5 columns x 6 rows = 30 shades
    const shades = flyout.locator('.shade-swatch');
    const shadeCount = await shades.count();
    console.log(`Shade count: ${shadeCount}`);
    expect(shadeCount).toBe(30);
    await page.screenshot({ path: testInfo.outputPath('palette-family-5x6.png') });

    // Verify grid layout - check first row has 5 items
    const firstRowShades = [];
    for (let i = 0; i < 5; i++) {
      const shade = shades.nth(i);
      const box = await shade.boundingBox();
      firstRowShades.push(box);
      expect(box.width).toBe(19);
      expect(box.height).toBe(19);
    }
    console.log('First row shade positions:', firstRowShades);

    // Verify all shades in first row have similar Y (same row)
    const firstRowY = firstRowShades[0].y;
    for (const box of firstRowShades) {
      expect(Math.abs(box.y - firstRowY)).toBeLessThan(5);
    }

    // Verify 6 rows by checking Y positions
    const rowYs = [];
    for (let row = 0; row < 6; row++) {
      const shade = shades.nth(row * 5);
      const box = await shade.boundingBox();
      rowYs.push(box.y);
    }
    console.log('Row Y positions:', rowYs);
    expect(rowYs.length).toBe(6);
    for (let i = 1; i < rowYs.length; i++) {
      expect(rowYs[i]).toBeGreaterThan(rowYs[i-1]);
    }

    // Verify all 30 shades are distinct
    const shadeColors = [];
    for (let i = 0; i < 30; i++) {
      const shade = shades.nth(i);
      const style = await shade.getAttribute('style');
      const colorMatch = style?.match(/--swatch-color:\s*([^;]+)/);
      if (colorMatch) shadeColors.push(colorMatch[1]);
    }
    const uniqueColors = new Set(shadeColors);
    console.log(`Unique colors: ${uniqueColors.size} / ${shadeColors.length}`);
    expect(uniqueColors.size).toBe(30);

    // Click a shade - should close flyout
    await shades.nth(12).click(); // Middle shade
    await page.waitForTimeout(500);
    const flyoutClosed = !(await flyout.isVisible());
    expect(flyoutClosed).toBe(true);

    console.log('✓ All Color Family flyout tests passed');
  });

  test('Light-to-dark progression verified for Red, Blue, Green, Yellow', async ({ page }) => {
    const railPalette = page.locator('.desktop-color-rail .qadri-color-palette');
    await railPalette.waitFor({ state: 'visible', timeout: 10000 });

    // Test colors: Red (6), Blue (17), Green (12), Yellow (10) - 0-indexed in BASE_COLORS
    const testColors = [
      { name: 'Red', index: 6 },
      { name: 'Blue', index: 17 },
      { name: 'Green', index: 12 },
      { name: 'Yellow', index: 10 },
    ];

    for (const color of testColors) {
      const swatch = railPalette.locator('.palette-swatch:not(.palette-swatch-none)').nth(color.index);
      await swatch.waitFor({ state: 'visible' });

      await swatch.hover();
      await page.mouse.down();
      await page.waitForTimeout(600);
      await page.mouse.up();
      await page.waitForTimeout(500);

      const flyout = page.locator('.shade-flyout');
      await flyout.waitFor({ state: 'visible', timeout: 5000 });

      const shades = flyout.locator('.shade-swatch');
      const shadeCount = await shades.count();
      expect(shadeCount).toBe(30);

      // Get lightness of first row (should be lightest) and last row (should be darkest)
      const firstRowShade = shades.nth(0); // Row 1, Col 1
      const lastRowShade = shades.nth(29); // Row 6, Col 5

      const firstStyle = await firstRowShade.getAttribute('style');
      const lastStyle = await lastRowShade.getAttribute('style');

      console.log(`${color.name} - First shade: ${firstStyle}, Last shade: ${lastStyle}`);

      const lightness = (style) => {
        const hex = style.match(/#[\da-f]{6}/i)?.[0];
        expect(hex).toBeTruthy();
        const channels = hex.slice(1).match(/../g).map((part) => Number.parseInt(part, 16) / 255);
        return (Math.max(...channels) + Math.min(...channels)) / 2;
      };
      expect(lightness(firstStyle)).toBeGreaterThan(lightness(lastStyle));

      // Close flyout
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }

    console.log('✓ Light-to-dark progression verified for all test colors');
  });

  test('Base palette keeps all 32 original colors and base/family swatches are exactly 19px', async ({ page }, testInfo) => {
    const railPalette = page.locator('.desktop-color-rail .qadri-color-palette');
    await railPalette.waitFor({ state: 'visible', timeout: 10000 });

    const swatches = railPalette.locator('.palette-swatch:not(.palette-swatch-none)');
    expect(await swatches.count()).toBe(32);
    const hexes = await swatches.evaluateAll((buttons) => buttons.map((button) => button.style.getPropertyValue('--swatch-color')));
    expect(hexes).toEqual([
      '#ffffff', '#111111', '#343a40', '#808080', '#d9dedb', '#fff4dc', '#e53935', '#9f2020',
      '#ff725e', '#f28c28', '#f5b82e', '#ffdf35', '#a8c936', '#23844a', '#174d37', '#168c8c',
      '#29c6d1', '#55a9ed', '#2875d2', '#173b6c', '#5147b8', '#854cb8', '#bd65d4', '#ed6ca2',
      '#bd4967', '#79543a', '#c49a45', '#d8bf91', '#a4b7a2', '#9ed8ba', '#b8d8ef', '#d5c6ed',
    ]);
    const swatch = swatches.first();
    await swatch.waitFor({ state: 'visible' });

    const box = await swatch.boundingBox();
    console.log('Base swatch box:', box);

    expect(box.width).toBe(19);
    expect(box.height).toBe(19);
    await page.screenshot({ path: testInfo.outputPath('palette-rail-19px.png') });

    // Check flyout swatch size matches
    await swatch.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(500);

    const flyout = page.locator('.shade-flyout');
    await flyout.waitFor({ state: 'visible' });

    const flyoutShade = flyout.locator('.shade-swatch').first();
    const flyoutBox = await flyoutShade.boundingBox();
    console.log('Flyout swatch box:', flyoutBox);

    expect(flyoutBox.width).toBe(19);
    expect(flyoutBox.height).toBe(19);

    console.log('✓ Base and flyout swatches have matching dimensions');
  });

  test('Page Size separator displays multiplication symbol ×', async ({ page }, testInfo) => {
    // Check the page size display in the toolbar
    const pageSetupItem = page.locator('.editor-command-item:has(.page-setup-action)');
    const pageSizeButton = pageSetupItem.locator('button.page-setup-action');
    await pageSizeButton.waitFor({ state: 'visible', timeout: 10000 });

    const text = await pageSetupItem.textContent();
    console.log('Page Size button text:', text);

    // Should contain × not �
    expect(text).toContain('×');
    expect(text).not.toContain('�');

    // Also check the Page Setup dialog
    await pageSetupItem.locator('button#command-page-setup').click();
    await page.waitForTimeout(500);

    const dialog = page.locator('.document-size-dialog, .size-picker-physical').first();
    await dialog.waitFor({ state: 'visible', timeout: 5000 });
    await page.screenshot({ path: testInfo.outputPath('page-size-controls.png') });

    const dialogText = await dialog.textContent();
    console.log('Dialog text:', dialogText);
    expect(dialogText).toContain('×');
    expect(dialogText).not.toContain('�');

    // Close dialog
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    console.log('✓ Page Size separator displays × correctly');
  });

  test('Pointer interaction: move from swatch to flyout without closing', async ({ page }) => {
    const railPalette = page.locator('.desktop-color-rail .qadri-color-palette');
    await railPalette.waitFor({ state: 'visible', timeout: 10000 });

    const swatch = railPalette.locator('.palette-swatch:not(.palette-swatch-none)').first();
    await swatch.waitFor({ state: 'visible' });

    // Hold to open
    await swatch.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(500);

    const flyout = page.locator('.shade-flyout');
    await flyout.waitFor({ state: 'visible', timeout: 5000 });

    const flyoutBox = await flyout.boundingBox();

    // Move mouse from swatch to flyout (flyout is on LEFT)
    // Move to center of flyout
    await page.mouse.move(flyoutBox.x + flyoutBox.width / 2, flyoutBox.y + flyoutBox.height / 2);
    await page.waitForTimeout(300);

    // Flyout should still be visible
    const stillVisible = await flyout.isVisible();
    expect(stillVisible).toBe(true);

    // Click a shade
    const shade = flyout.locator('.shade-swatch').nth(10);
    await shade.click();
    await page.waitForTimeout(300);

    // Should close
    const closed = !(await flyout.isVisible());
    expect(closed).toBe(true);

    console.log('✓ Pointer interaction works correctly');
  });
});
