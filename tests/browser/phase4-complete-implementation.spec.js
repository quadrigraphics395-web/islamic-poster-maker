import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function activateTextTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-add");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Text Tool", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Text tool", exact: true }).click();
  }
}

async function activateRectangleTool(page) {
  if (page.viewportSize().width <= 600) {
    const menu = page.locator("#editor-menu-vector");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Rectangle", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Rectangle tool" }).click();
  }
}

async function clickWorkspace(page, point) {
  if (page.viewportSize().width <= 600) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

test("Fit Workspace shows the complete pasteboard on desktop and mobile", async ({ page }) => {
  await openEditor(page);
  await page.locator('button[aria-label="Fit Workspace"]:visible').first().click();
  const wrap = await page.locator(".canvas-wrap").boundingBox();
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  expect(pageBox.width * 5).toBeLessThanOrEqual(wrap.width * 0.91);
  expect(pageBox.height * 5).toBeLessThanOrEqual(wrap.height * 0.91);
  await expect(page.locator('button[aria-label="Fit Workspace"]:visible').first()).toBeVisible();
});

test("multilingual pasteboard text and formatting survive QPM save and reopen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "QPM file round-trip runs on desktop Edge.");
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  });
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const point = {
    x: pageBox.x - Math.min(18, (pageBox.x - wrapBox.x) * 0.6),
    y: pageBox.y + pageBox.height * 0.55,
  };
  await activateTextTool(page);
  await clickWorkspace(page, point);
  const editor = page.locator("[data-canvas-text-editor]");
  await expect(editor).toBeVisible();
  await editor.fill("بِسْمِ اللَّهِ — हिंदी — English");
  await editor.press("Escape");
  await page.getByLabel("Selected object X position").fill("-18");
  await page.getByLabel("Selected object X position").blur();
  const fontSection = page.locator(".properties-panel details.text-section").filter({
    has: page.locator("summary").filter({ hasText: /^Font$/ }),
  });
  if (!(await fontSection.evaluate((element) => element.open))) await fontSection.locator("summary").click();
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  await page.getByLabel("Selected object color").fill("#123456");

  const downloadPromise = page.waitForEvent("download");
  await page.locator('.editor-command-bar button[title="Save project file"]').click();
  const download = await downloadPromise;
  const projectPath = testInfo.outputPath("multilingual-pasteboard.qpm");
  await download.saveAs(projectPath);
  const saved = JSON.parse(await fs.readFile(projectPath, "utf8"));
  const storedObject = saved.project.objects.find((object) => object.type === "text" && object.text === "بِسْمِ اللَّهِ — हिंदी — English");
  expect(storedObject.x).toBeLessThan(0);
  expect(storedObject.fontFamily).toContain("Noto Nastaliq Urdu");
  expect(storedObject.color).toBe("#123456");

  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
  const reopened = page.locator('.canvas-control-object[data-object-id^="text-"]').last();
  await expect(reopened.locator(".canvas-text-fill")).toHaveText("بِسْمِ اللَّهِ — हिंदी — English");
  expect(Number.parseFloat(await reopened.evaluate((element) => element.style.left))).toBeLessThan(0);
  await reopened.click();
  await expect(page.locator("#poster-text")).toHaveValue("بِسْمِ اللَّهِ — हिंदी — English");
  await expect(page.locator("#font-family")).toHaveValue(storedObject.fontFamily);
});

test("Full Workspace PNG includes off-page objects while PDF stays page-only", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Bounded full-workspace PNG pixel verification runs on desktop Edge.");
  await openEditor(page);
  const pageBox = await page.locator(".poster-canvas").boundingBox();
  const wrapBox = await page.locator(".canvas-wrap").boundingBox();
  const start = { x: pageBox.x - Math.min(20, (pageBox.x - wrapBox.x) * 0.65), y: pageBox.y + pageBox.height * 0.5 };
  const end = { x: pageBox.x - 3, y: start.y + 16 };
  await activateRectangleTool(page);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  await page.getByLabel("Selected object X position").fill("-25");
  await page.getByLabel("Selected object X position").blur();
  await page.getByLabel("Selected object Y position").fill("50");
  await page.getByLabel("Selected object Y position").blur();
  await page.getByLabel("Selected object color").fill("#ff00ff");

  await page.locator('.editor-command-bar button[title="Export poster"]').click();
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  await dialog.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Main Page", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("button", { name: "Full Workspace", exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "PNG", exact: true }).click();
  await dialog.getByRole("button", { name: "Full Workspace", exact: true }).click();
  await expect(dialog.getByText(/bounded to 18 megapixels/i)).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download PNG", exact: true }).click();
  const download = await downloadPromise;
  const outputPath = testInfo.outputPath("full-workspace.png");
  await download.saveAs(outputPath);
  const base64 = (await fs.readFile(outputPath)).toString("base64");
  const pixels = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixel = (x, y) => Array.from(context.getImageData(x, y, 1, 1).data);
    let magentaFound = false;
    const pageWidth = image.naturalWidth / 5;
    const pageHeight = image.naturalHeight / 5;
    const regionX = Math.floor(pageWidth * 1.55);
    const regionY = Math.floor(pageHeight * 2.35);
    const regionWidth = Math.ceil(pageWidth * 1.95) - regionX;
    const regionHeight = Math.ceil(pageHeight * 2.65) - regionY;
    const region = context.getImageData(regionX, regionY, regionWidth, regionHeight).data;
    for (let index = 0; index < region.length; index += 4) {
      if (region[index] > 245 && region[index + 1] < 12 && region[index + 2] > 245) {
        magentaFound = true;
        break;
      }
    }
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      pasteboard: pixel(2, 2),
      magentaFound,
    };
  }, base64);
  expect(pixels.width % 5).toBe(0);
  expect(pixels.height % 5).toBe(0);
  expect(pixels.pasteboard.slice(0, 3)).toEqual([116, 124, 119]);
  expect(pixels.magentaFound).toBe(true);
});
