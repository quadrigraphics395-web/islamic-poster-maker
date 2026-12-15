import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">
  <rect x="20" y="30" width="120" height="80" fill="#c0392b"/>
  <circle cx="220" cy="70" r="40" fill="#2471a3"/>
  <path d="M 290 150 C 320 60, 350 60, 380 150 Z" fill="#229954" stroke="#145a32" stroke-width="4"/>
</svg>`;

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function importSvg(page, markup, name = "sample.svg") {
  await page.locator('input[accept=".svg,image/svg+xml"]').setInputFiles({
    name,
    mimeType: "image/svg+xml",
    buffer: Buffer.from(markup),
  });
  await expect(page.locator(".canvas-control-object[data-object-id^='svg-']").first()).toBeVisible({ timeout: 15000 });
  const notice = page.locator(".svg-import-notice");
  if (await notice.isVisible()) await notice.getByRole("button", { name: "Dismiss SVG import message" }).click();
}

async function renderedFills(page) {
  return page.evaluate(() => [...document.querySelectorAll(".canvas-art-object svg path, .canvas-art-object svg circle, .canvas-art-object svg rect")]
    .map((element) => (element.getAttribute("fill") ?? "").toLowerCase())
    .filter(Boolean));
}

test.describe("SVG import and export verification", () => {
  test("representative SVG imports as visible editable vectors, exports, and re-imports validly", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop SVG verification coverage.");
    test.setTimeout(180000);
    await openEditor(page);
    await importSvg(page, SAMPLE_SVG);

    const imported = page.locator(".canvas-control-object[data-object-id^='svg-']");
    await expect(imported.first()).toBeVisible();
    const count = await imported.count();
    expect(count).toBeGreaterThanOrEqual(1);

    // Dimensions/position: imported content sits on the page with real size.
    const canvasBox = await page.locator(".poster-canvas").boundingBox();
    const firstBox = await imported.first().boundingBox();
    expect(firstBox.width).toBeGreaterThan(30);
    expect(firstBox.height).toBeGreaterThan(15);
    expect(firstBox.x).toBeGreaterThanOrEqual(canvasBox.x - 4);
    expect(firstBox.y).toBeGreaterThanOrEqual(canvasBox.y - 4);

    // Rendering: the three source fills are present in the rendered artwork.
    const fills = await renderedFills(page);
    for (const color of ["#c0392b", "#2471a3", "#229954"]) {
      expect(fills.join(" ").toLowerCase()).toContain(color);
    }

    // Editable in the editor: selecting and dragging moves the object.
    await imported.first().click();
    await page.waitForTimeout(250);
    const beforeMove = await imported.first().boundingBox();
    await page.mouse.move(beforeMove.x + beforeMove.width / 2, beforeMove.y + beforeMove.height / 2);
    await page.mouse.down();
    await page.mouse.move(beforeMove.x + beforeMove.width / 2 + 36, beforeMove.y + beforeMove.height / 2 + 18, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(350);
    const afterMove = await imported.first().boundingBox();
    expect(Math.abs(afterMove.x - beforeMove.x)).toBeGreaterThan(8);

    // Export the selected vector as editable SVG.
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    const downloadPromise = page.waitForEvent("download", { timeout: 20000 });
    await vectorMenu.getByRole("button", { name: "Export selected vector as editable SVG" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.svg$/i);
    const exportedPath = testInfo.outputPath("roundtrip-export.svg");
    await download.saveAs(exportedPath);
    const exportedText = await fs.readFile(exportedPath, "utf8");
    const parseError = await page.evaluate((text) => new DOMParser().parseFromString(text, "image/svg+xml").querySelector("parsererror")?.textContent ?? null, exportedText);
    expect(parseError).toBeNull();
    expect(exportedText).toContain("<path");
    expect(exportedText.toLowerCase()).not.toContain("<image");

    // Remove the originals and re-import the exported SVG.
    await page.keyboard.press("Delete");
    await page.waitForTimeout(300);
    await expect(page.locator(".canvas-control-object[data-object-id^='svg-']")).toHaveCount(0);
    await importSvg(page, exportedText, "roundtrip-export.svg");
    await expect(page.locator(".canvas-control-object[data-object-id^='svg-']").first()).toBeVisible({ timeout: 15000 });
    const reimportedFills = await renderedFills(page);
    expect(reimportedFills.length).toBeGreaterThan(0);
    const reimportBox = await page.locator(".canvas-control-object[data-object-id^='svg-']").first().boundingBox();
    expect(reimportBox.width).toBeGreaterThan(10);
  });

  test("EPS files remain unsupported with a clear message and import nothing", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop import coverage.");
    await openEditor(page);
    await page.locator('input[type="file"][accept=".svg,.png,.jpg,.jpeg,.eps,image/svg+xml,image/png,image/jpeg"]').setInputFiles({
      name: "legacy.eps",
      mimeType: "application/postscript",
      buffer: Buffer.from("%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 100 100\nshowpage\n"),
    });
    const fileMenu = page.locator("#editor-menu-project");
    if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
    await expect(page.getByText(/EPS import is not available/).first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator(".canvas-control-object")).toHaveCount(0);
  });
});
