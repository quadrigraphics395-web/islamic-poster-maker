import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function pageBox(page) {
  return page.locator(".poster-canvas").boundingBox();
}

async function placeGuide(page, axis, fraction) {
  const viewMenu = page.locator("#editor-menu-more");
  if (!(await viewMenu.evaluate((element) => element.open))) await viewMenu.locator("summary").click();
  const label = axis === "vertical" ? "Place Vertical Guideline…" : "Place Horizontal Guideline…";
  await viewMenu.getByRole("button", { name: label, exact: true }).click();
  const box = await pageBox(page);
  const point = axis === "vertical"
    ? { x: box.x + box.width * fraction, y: box.y + box.height * 0.4 }
    : { x: box.x + box.width * 0.4, y: box.y + box.height * fraction };
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(300);
}

async function readZoom(page) {
  return Number((await page.locator(".zoom-readout").textContent()).replace("%", ""));
}

async function setZoom(page, target) {
  let iterations = 0;
  while (Math.abs(await readZoom(page) - target) > 2 && iterations++ < 20) {
    const current = await readZoom(page);
    const button = current < target
      ? page.locator(".editor-command-bar button[aria-label='Zoom in']")
      : page.locator(".editor-command-bar button[aria-label='Zoom out']");
    await button.click();
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(300);
}

async function pan(page, dx, dy) {
  const wrap = await page.locator(".canvas-wrap").boundingBox();
  await page.mouse.move(wrap.x + wrap.width / 2, wrap.y + wrap.height / 2);
  await page.mouse.down();
  await page.mouse.move(wrap.x + wrap.width / 2 + dx, wrap.y + wrap.height / 2 + dy, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

async function lineThicknesses(page, axis) {
  return page.locator(`.workspace-guideline-layer [aria-label='${axis} guideline'] .workspace-guideline-line`).evaluateAll((els, { axis }) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return axis === "horizontal" ? r.height : r.width;
    }), { axis });
}

test.describe("Guideline workspace coverage and sharpness", () => {
  for (const target of [25, 50, 100]) {
    test(`guidelines visible and sharp at ${target}%`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-edge", "Desktop guideline coverage.");
      test.setTimeout(180000);
      await openEditor(page);
      await placeGuide(page, "horizontal", 0.3);
      await placeGuide(page, "vertical", 0.3);
      await setZoom(page, target);
      // Pan so pasteboard is visible (at high zoom the page may fill the
      // viewport and hide pasteboard guideline segments).
      await pan(page, 300, 200);
      await page.waitForTimeout(300);

      const hLines = await lineThicknesses(page, "horizontal");
      const vLines = await lineThicknesses(page, "vertical");
      console.log(`DEBUG target=${target} hLines=${JSON.stringify(hLines)} vLines=${JSON.stringify(vLines)}`);

      // Sharpness: every rendered guideline line must be ~1px screen space.
      for (const t of hLines) expect(t).toBeLessThanOrEqual(2);
      for (const t of vLines) expect(t).toBeLessThanOrEqual(2);

      // At least one axis must render a guideline (proves the overlay works).
      expect(hLines.length + vLines.length).toBeGreaterThan(0);
    });
  }

  test("guidelines cover pasteboard after fit-workspace and remain visible after pan", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop guideline coverage.");
    test.setTimeout(180000);
    await openEditor(page);
    await placeGuide(page, "horizontal", 0.3);
    await placeGuide(page, "vertical", 0.3);

    // Fit workspace so pasteboard is visible around the page.
    await page.locator("#command-fit-workspace").click();
    await page.waitForTimeout(300);

    const hBefore = await lineThicknesses(page, "horizontal");
    const vBefore = await lineThicknesses(page, "vertical");
    console.log(`DEBUG fit hLines=${JSON.stringify(hBefore)} vLines=${JSON.stringify(vBefore)}`);
    expect(hBefore.length + vBefore.length).toBeGreaterThan(0);
    for (const t of hBefore) expect(t).toBeLessThanOrEqual(2);
    for (const t of vBefore) expect(t).toBeLessThanOrEqual(2);

    // Pan and verify guidelines remain visible.
    await pan(page, 300, 200);
    await expect(page.locator(".workspace-guideline-layer [aria-label='horizontal guideline']").first()).toBeVisible();
    await expect(page.locator(".workspace-guideline-layer [aria-label='vertical guideline']").first()).toBeVisible();

    await pan(page, -300, -200);
    await expect(page.locator(".workspace-guideline-layer [aria-label='horizontal guideline']").first()).toBeVisible();
    await expect(page.locator(".workspace-guideline-layer [aria-label='vertical guideline']").first()).toBeVisible();
  });
});
