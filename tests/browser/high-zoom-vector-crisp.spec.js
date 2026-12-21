import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function drawShape(page, tool, x1, y1, x2, y2) {
  await page.getByRole("button", { name: tool }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * x1, bounds.y + bounds.height * y1);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * x2, bounds.y + bounds.height * y2, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function currentZoomPercent(page) {
  return page.evaluate(() => {
    const bar = document.querySelector(".editor-command-bar");
    if (!bar) return null;
    const matches = [...bar.innerText.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
    return matches.length ? matches[matches.length - 1] : null;
  });
}

async function zoomTo(page, targetPercent) {
  const zoomIn = page.locator(".editor-command-bar button[aria-label='Zoom in']");
  let current = await currentZoomPercent(page);
  for (let attempt = 0; attempt < 60 && (current === null || current < targetPercent); attempt += 1) {
    await zoomIn.click();
    await page.waitForTimeout(100);
    current = await currentZoomPercent(page);
  }
  return current;
}

test.describe("High-zoom vector crispness (Issue 3)", () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop vector crispness checks.");
  });

  test("rect/ellipse/polygon stay native SVG with document-coordinate strokes at 400%+ zoom", async ({ page }) => {
    test.setTimeout(120000);
    await openEditor(page);

    await drawShape(page, "Rectangle tool", 0.2, 0.2, 0.5, 0.5);
    await drawShape(page, "Ellipse tool", 0.55, 0.2, 0.85, 0.5);
    await drawShape(page, "Polygon tool", 0.2, 0.55, 0.5, 0.85);

    const zoomPercent = await zoomTo(page, 400);
    expect(zoomPercent, "zoom should reach at least 400%").toBeGreaterThanOrEqual(400);

    const report = await page.locator(".canvas-art-object .canvas-vector-shape").evaluateAll((els) => els.map((el) => {
      const shape = el.querySelector("rect, ellipse, polygon, path");
      if (!shape) return null;
      return {
        tag: shape.tagName.toLowerCase(),
        vectorEffect: shape.getAttribute("vector-effect"),
        strokeWidth: shape.getAttribute("stroke-width"),
        isRaster: Boolean(el.querySelector("img, canvas")),
      };
    }).filter(Boolean));

    expect(report.length).toBeGreaterThanOrEqual(3);
    for (const v of report) {
      expect(v.isRaster, `${v.tag} should stay a native vector (not rasterized)`).toBe(false);
      expect(v.vectorEffect, `${v.tag} should use document-coordinate strokes (vector-effect=none)`).toBe("none");
      expect(Number(v.strokeWidth)).toBeGreaterThan(0);
    }
  });

  test("stroke width is a stable document value and vector-effect=none at 400% (not non-scaling)", async ({ page }) => {
    test.setTimeout(120000);
    await openEditor(page);
    await drawShape(page, "Rectangle tool", 0.3, 0.3, 0.7, 0.7);

    const rect = page.locator(".canvas-art-object .canvas-vector-shape rect").first();
    const widthBefore = await rect.getAttribute("stroke-width");
    const vectorEffectBefore = await rect.getAttribute("vector-effect");

    await zoomTo(page, 400);
    const widthAfter = await rect.getAttribute("stroke-width");
    const vectorEffectAfter = await rect.getAttribute("vector-effect");

    // The serialized stroke-width is a document value; the guard is that it scales
    // (vector-effect=none) rather than holding a constant screen width
    // (vector-effect=non-scaling-stroke), which caused high-zoom thinness/blur.
    expect(widthAfter).toBe(widthBefore);
    expect(vectorEffectAfter).toBe("none");
    expect(vectorEffectBefore).toBe("none");
  });

  test("thick strokes stay document-scaled and native at 400% zoom", async ({ page }) => {
    test.setTimeout(120000);
    await openEditor(page);
    await drawShape(page, "Rectangle tool", 0.3, 0.3, 0.7, 0.7);

    const section = page.locator(".contextual-properties");
    const widthInput = section.getByLabel("Stroke width", { exact: true }).first();
    if (await widthInput.count()) {
      const before = Number(await widthInput.inputValue());
      const target = Math.min(12, Math.max(before, 6));
      if (target !== before) {
        await widthInput.fill(String(target));
        await widthInput.press("Enter");
      }
    }

    const rect = page.locator(".canvas-art-object .canvas-vector-shape rect").first();
    const attrs = await rect.evaluate((el) => ({
      strokeWidth: el.getAttribute("stroke-width"),
      vectorEffect: el.getAttribute("vector-effect"),
      isRaster: Boolean(el.closest(".canvas-art-object")?.querySelector("img, canvas")),
    }));

    await zoomTo(page, 400);
    const after = await rect.evaluate((el) => ({
      strokeWidth: el.getAttribute("stroke-width"),
      vectorEffect: el.getAttribute("vector-effect"),
      isRaster: Boolean(el.closest(".canvas-art-object")?.querySelector("img, canvas")),
    }));

    expect(after.vectorEffect).toBe("none");
    expect(after.isRaster).toBe(false);
    expect(Number(after.strokeWidth)).toBeGreaterThan(0);
    expect(after.strokeWidth).toBe(attrs.strokeWidth);
  });
});
