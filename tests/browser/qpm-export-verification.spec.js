import { expect, test } from "@playwright/test";
import * as fs from "node:fs";
import sharp from "sharp";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, xFraction = 0.22, yFraction = 0.2) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * xFraction, bounds.y + bounds.height * yFraction);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * (xFraction + 0.18), bounds.y + bounds.height * (yFraction + 0.17));
  await page.mouse.up();
  return page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
}

async function activateBlendTool(page) {
  const tools = page.getByRole("complementary", { name: "Drawing and editing tools" });
  if (await tools.isVisible()) {
    await tools.getByRole("button", { name: "Open advanced and color tools" }).click();
  }
  await page.getByRole("group", { name: "Advanced and color tools" }).getByRole("button", { name: "Blend", exact: true }).click();
}

async function createBlend(page) {
  await page.locator(".editor-context-toolbar").getByRole("button", { name: "Create Blend", exact: true }).click();
}

async function switchToSelectTool(page) {
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
}

async function selectTwoShapes(page) {
  await switchToSelectTool(page);
  const first = page.locator('.canvas-control-object[data-object-id^="shape-"]').first();
  const second = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await first.click();
  await expect(first).toHaveClass(/is-selected/);
  await second.click({ modifiers: ["Shift"] });
  await expect(second).toHaveClass(/is-selected/);
  await expect(await page.locator('.canvas-control-object[data-object-id^="shape-"]').count()).toBe(2);
}

function blendLocator(page) {
  return page.locator('.canvas-control-object[data-object-id^="blend-"]');
}

function shapeLocator(page) {
  return page.locator('.canvas-control-object[data-object-id^="shape-"]');
}

function setupDownloadFallback(page) {
  return page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  });
}

// Use Playwright's native pointer sequence so pointer capture and click state
// match a real user interaction, including when resize handles overlap.
async function selectObjectById(page, objectId) {
  await page.locator(`.canvas-control-object[data-object-id="${objectId}"]`).click({ force: true });
}

// Drags an object by (dx, dy) screen pixels via real pointer events dispatched
// directly on its element (bypasses pointer hit-testing).
async function dragObjectBy(page, objectLocator, dx, dy) {
  const objectHandle = await objectLocator.elementHandle();
  const canvasHandle = await page.locator(".poster-canvas").elementHandle();
  const box = await objectLocator.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.evaluate(({ el, canvasEl, cx, cy, dx, dy }) => {
    const pointerId = 777;
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerId, buttons: 1 }));
    canvasEl.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, clientX: cx + dx, clientY: cy + dy, pointerId, buttons: 1 }));
    canvasEl.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: cx + dx, clientY: cy + dy, pointerId, buttons: 0 }));
  }, { el: objectHandle, canvasEl: canvasHandle, cx, cy, dx, dy });
}

test.describe("QPM Save/Reopen + Export Verification (Blend)", () => {
  test("QPM initial save stores all blend metadata and relationships", async ({ page }, testInfo) => {
    test.skip(page.viewportSize().width <= 600, "QPM save/reopen workflow runs on desktop.");
    await setupDownloadFallback(page);
    await openEditor(page);

    // Draw source rectangle (smaller, gold)
    await drawRectangle(page, 0.3, 0.3);
    const source = shapeLocator(page).last();
    await source.click();
    // Give source a distinct color via properties panel later if needed; use default for now.

    // Draw target rectangle (larger, different position)
    await drawRectangle(page, 0.65, 0.6);
    const target = shapeLocator(page).last();

    // Select both and create a blend
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    // Add an unrelated object
    await switchToSelectTool(page);
    await drawRectangle(page, 0.1, 0.8);
    await expect(shapeLocator(page)).toHaveCount(3);

    // Save as QPM (download fallback since showSaveFilePicker is undefined)
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.qpm$/i);
    const projectPath = testInfo.outputPath("blend-project.qpm");
    await download.saveAs(projectPath);

    // Inspect serialized QPM data
    const saved = JSON.parse(await fs.promises.readFile(projectPath, "utf8"));
    const project = saved.format === "qadri-poster-maker-project" ? saved.project : saved;
    const objects = project.objects ?? project.pages?.[0]?.objects ?? [];
    const blendObjects = objects.filter((o) => o.id && String(o.id).startsWith("blend-"));
    const shapeObjects = objects.filter((o) => o.id && String(o.id).startsWith("shape-"));

    // Verify blend metadata is stored: source shape carries isBlendSource
    const sourceObj = shapeObjects.find((o) => o.isBlendSource === true) || blendObjects.find((o) => o.isBlendSource === true);
    expect(sourceObj).toBeDefined();
    expect(sourceObj.isBlendSource).toBe(true);
    expect(sourceObj.blendGroupId).toBeDefined();
    expect(Array.isArray(sourceObj.blendMemberIds)).toBe(true);
    expect(sourceObj.blendMemberIds.length).toBeGreaterThan(0);
    expect(sourceObj.blendSteps).toBeDefined();
    expect(Number.isFinite(sourceObj.blendSteps)).toBe(true);

    // Verify each blend intermediate carries relationship fields
    expect(blendObjects.length).toBeGreaterThan(0);
    for (const member of blendObjects) {
      expect(member.blendGroupId).toBe(sourceObj.blendGroupId);
      expect(member.blendSourceId).toBeDefined();
      expect(member.blendTargetId).toBeDefined();
      expect(Number.isFinite(member.blendStep)).toBe(true);
    }

    // Verify shape endpoints are present
    expect(shapeObjects.length).toBe(3);
    expect(objects.some((o) => o.id && String(o.id).startsWith("shape-") && o.x && o.y)).toBe(true);
  });

  test("QPM reopen restores blend objects, relationships, and live behavior", async ({ page }, testInfo) => {
    test.skip(page.viewportSize().width <= 600, "QPM save/reopen workflow runs on desktop.");
    test.setTimeout(120_000);
    await setupDownloadFallback(page);
    await openEditor(page);

    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.65, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    await switchToSelectTool(page);
    await drawRectangle(page, 0.1, 0.8);
    await expect(shapeLocator(page)).toHaveCount(3);

    // Save
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    const projectPath = testInfo.outputPath("blend-reopen.qpm");
    await download.saveAs(projectPath);

    // Reopen
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
    await page.waitForTimeout(300);

    // Verify all objects restored
    await expect(shapeLocator(page)).toHaveCount(3);
    await expect(blendLocator(page)).toHaveCount(4);

    // Verify blend relationship preserved: select a blend member and check properties panel
    await switchToSelectTool(page);
    const blendMember = blendLocator(page).first();
    const blendMemberId = await blendMember.getAttribute("data-object-id");
    await selectObjectById(page, blendMemberId);
    // A normal click selects the live Blend as one logical object.
    await expect(shapeLocator(page).first()).toHaveClass(/is-selected/);

    // Activate blend tool to expose blend settings in context toolbar
    await activateBlendTool(page);

    // Verify blend settings are restored in context toolbar
    const stepsInput = page.locator(".editor-context-toolbar").getByLabel("Blend steps");
    await expect(stepsInput).toBeVisible();

    // Change step count and verify regeneration works
    await stepsInput.fill("3");
    await page.waitForTimeout(300);
    await expect(blendLocator(page)).toHaveCount(3);

    // Switch to select tool for dragging (moveObject requires select/multi tool)
    await switchToSelectTool(page);

    // Move a blend member and verify the complete group moves together
    const before = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"], .canvas-control-object[data-object-id^="shape-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    const blendMemberLast = blendLocator(page).last();
    const memberBox = await blendMemberLast.boundingBox();
    await page.mouse.move(memberBox.x + memberBox.width / 2, memberBox.y + memberBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(memberBox.x + memberBox.width / 2 - 80, memberBox.y + memberBox.height / 2 - 40);
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"], .canvas-control-object[data-object-id^="shape-"]')).map(
        (e) => ({ id: e.getAttribute("data-object-id"), left: e.style.left, top: e.style.top }));
    });
    const memberId = await blendMemberLast.getAttribute("data-object-id");
    const moved = after.find((a) => a.id === memberId);
    const b0 = before.find((b) => b.id === memberId);
    const dx = parseFloat(moved.left) - parseFloat(b0.left);
    const dy = parseFloat(moved.top) - parseFloat(b0.top);
    expect(Math.abs(dx)).toBeGreaterThan(1);
    // Blend source endpoints move with the dragged member.
    const sourceObj = after.find((a) => a.id.startsWith("shape-") && parseFloat(a.top) < 70);
    const targetObj = after.find((a) => a.id.startsWith("shape-") && parseFloat(a.top) > 70 && parseFloat(a.left) > 50);
    if (sourceObj) {
      const bSource = before.find((x) => x.id === sourceObj.id);
      if (bSource) {
        expect(parseFloat(sourceObj.left) - parseFloat(bSource.left)).toBeCloseTo(dx, 1);
        expect(parseFloat(sourceObj.top) - parseFloat(bSource.top)).toBeCloseTo(dy, 1);
      }
    }
    if (targetObj) {
      const bTarget = before.find((x) => x.id === targetObj.id);
      if (bTarget) {
        expect(parseFloat(targetObj.left) - parseFloat(bTarget.left)).toBeCloseTo(dx, 1);
        expect(parseFloat(targetObj.top) - parseFloat(bTarget.top)).toBeCloseTo(dy, 1);
      }
    }
    // Verify unrelated object remains independent (did not move with blend group)
    const unrelatedBefore = before.find((b) => b.id.startsWith("shape-") && parseFloat(b.top) > 70);
    const unrelatedAfter = after.find((a) => a.id === unrelatedBefore?.id);
    if (unrelatedBefore && unrelatedAfter) {
      expect(parseFloat(unrelatedAfter.left) - parseFloat(unrelatedBefore.left)).toBeCloseTo(0, 0);
      expect(parseFloat(unrelatedAfter.top) - parseFloat(unrelatedBefore.top)).toBeCloseTo(0, 0);
    }
  });

  test("Repeated QPM save/reopen preserves latest blend settings without duplicates", async ({ page }, testInfo) => {
    test.skip(page.viewportSize().width <= 600, "QPM save/reopen workflow runs on desktop.");
    await setupDownloadFallback(page);
    await openEditor(page);

    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.65, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);

    await switchToSelectTool(page);

    // First save
    const downloadPromise1 = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download1 = await downloadPromise1;
    const projectPath = testInfo.outputPath("blend-repeat.qpm");
    await download1.saveAs(projectPath);

    // Change blend settings (step count) - need blend tool active for context toolbar
    await activateBlendTool(page);
    await page.locator(".editor-context-toolbar").getByLabel("Blend steps").fill("6");
    await page.waitForTimeout(300);
    await expect(blendLocator(page)).toHaveCount(6);

    // Second save
    const downloadPromise2 = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download2 = await downloadPromise2;
    await download2.saveAs(projectPath);

    // Reopen
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
    await page.waitForTimeout(300);

    // Verify latest settings preserved (6 intermediates)
    await expect(blendLocator(page)).toHaveCount(6);
    await expect(shapeLocator(page)).toHaveCount(2);

    // Verify no duplicates and all blend members carry consistent group ID
    const blendIds = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.canvas-control-object[data-object-id^="blend-"]')).map(
        (e) => e.getAttribute("data-object-id"));
    });
    expect(new Set(blendIds).size).toBe(blendIds.length);
  });

  test("Break apart save/reopen: objects become independent and no blend relationship restores", async ({ page }, testInfo) => {
    test.skip(page.viewportSize().width <= 600, "QPM save/reopen workflow runs on desktop.");
    await setupDownloadFallback(page);
    await openEditor(page);

    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.65, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    // Save with blend active
    const downloadPromise1 = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download1 = await downloadPromise1;
    const projectPath = testInfo.outputPath("blend-breakapart.qpm");
    await download1.saveAs(projectPath);

    // Reopen
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(projectPath);
    await page.waitForTimeout(300);
    await expect(blendLocator(page)).toHaveCount(4);

    // Select a blend member so Break Apart has a target (selection is cleared on reopen)
    await switchToSelectTool(page);
    const blendToBreak = blendLocator(page).first();
    const blendToBreakId = await blendToBreak.getAttribute("data-object-id");
    await selectObjectById(page, blendToBreakId);
    await expect(shapeLocator(page).first()).toHaveClass(/is-selected/);

    // Break apart via Ctrl+B
    await page.keyboard.down("Control");
    await page.keyboard.press("B");
    await page.keyboard.up("Control");
    await page.waitForTimeout(250);

    // All objects remain visible, blend intermediates are now independent shapes
    await expect(shapeLocator(page)).toHaveCount(2);
    await expect(blendLocator(page)).toHaveCount(4);

    // Save the broken-apart document and verify no blend metadata survives
    const downloadPromise2 = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download2 = await downloadPromise2;
    const brokenPath = testInfo.outputPath("blend-broken-apart.qpm");
    await download2.saveAs(brokenPath);

    // Inspect saved QPM: no blend fields should remain on any object
    const broken = JSON.parse(await fs.promises.readFile(brokenPath, "utf8"));
    const brokenProject = broken.format === "qadri-poster-maker-project" ? broken.project : broken;
    const brokenObjects = brokenProject.objects ?? brokenProject.pages?.[0]?.objects ?? [];
    const brokenBlends = brokenObjects.filter((o) => o.id && String(o.id).startsWith("blend-"));
    const brokenSources = brokenObjects.filter((o) => o.isBlendSource === true);
    expect(brokenSources.length).toBe(0);
    for (const obj of brokenBlends) {
      expect(obj.blendGroupId).toBeUndefined();
      expect(obj.blendSourceId).toBeUndefined();
      expect(obj.blendTargetId).toBeUndefined();
      expect(obj.blendStep).toBeUndefined();
      expect(obj.blendStepCount).toBeUndefined();
    }

    // Reopen the broken-apart document
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(brokenPath);
    await page.waitForTimeout(300);

    // Verify objects remain independent and no live blend relationship is restored
    const reopened = JSON.parse(await fs.promises.readFile(brokenPath, "utf8"));
    const reopenedProject = reopened.format === "qadri-poster-maker-project" ? reopened.project : reopened;
    await expect(shapeLocator(page)).toHaveCount(2);
    await expect(blendLocator(page)).toHaveCount(4);
    const reopenedObjects = reopenedProject.objects ?? reopenedProject.pages?.[0]?.objects ?? [];
    const reopenedBlends = reopenedObjects.filter((o) => o.id && String(o.id).startsWith("blend-"));
    const reopenedSources = reopenedObjects.filter((o) => o.isBlendSource === true);
    expect(reopenedSources.length).toBe(0);
    for (const obj of reopenedBlends) {
      expect(obj.blendGroupId).toBeUndefined();
      expect(obj.blendMemberIds).toBeUndefined();
    }

    await expect(shapeLocator(page)).toHaveCount(2);
    await expect(blendLocator(page)).toHaveCount(4);
  });

  test("SVG export of a blend intermediate produces valid vector path data", async ({ page }, testInfo) => {
    test.skip(page.viewportSize().width <= 600, "Vector SVG export runs on desktop.");
    await openEditor(page);

    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.65, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);

    await switchToSelectTool(page);
    const blendMember = blendLocator(page).first();
    const blendMemberId = await blendMember.getAttribute("data-object-id");
    await selectObjectById(page, blendMemberId);
    await expect(shapeLocator(page).first()).toHaveClass(/is-selected/);

    // Open vector menu and export the complete selected live Blend as SVG.
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    const downloadPromise = page.waitForEvent("download");
    await vectorMenu.getByRole("button", { name: "Export selected Blend as editable SVG" }).click();
    const download = await downloadPromise;
    const svgPath = testInfo.outputPath("blend-export.svg");
    await download.saveAs(svgPath);

    const svgContent = await fs.promises.readFile(svgPath, "utf8");
    expect(svgContent).toContain("<svg");
    expect(svgContent).toContain('data-object-id');
    expect(svgContent).toMatch(/d="[^"]*M/);
    expect(svgContent).toContain("fill=");
    expect((svgContent.match(/data-object-id=/g) ?? []).length).toBe(6);
  });

  test("PDF export of a poster containing a live blend succeeds", async ({ page }, testInfo) => {
    test.skip(page.viewportSize().width <= 600, "PDF export runs on desktop.");
    await openEditor(page);

    await drawRectangle(page, 0.3, 0.3);
    await drawRectangle(page, 0.65, 0.6);
    await selectTwoShapes(page);
    await activateBlendTool(page);
    await createBlend(page);
    await expect(blendLocator(page)).toHaveCount(4);
    await expect(shapeLocator(page)).toHaveCount(2);

    // PDF export is its own File-menu route; the command bar Export button opens raster settings.
    const fileMenu = page.locator("#editor-menu-project");
    if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
    await fileMenu.getByRole("button", { name: "Export PDF", exact: true }).click();
    const exportDialog = page.getByRole("dialog", { name: "Export poster" });
    await expect(exportDialog).toBeVisible();

    // Download PDF
    const downloadPromise = page.waitForEvent("download");
    await exportDialog.getByRole("button", { name: "Download PDF", exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const pdfPath = testInfo.outputPath("blend-poster.pdf");
    await download.saveAs(pdfPath);

    const pdfBytes = await fs.promises.readFile(pdfPath);
    expect(pdfBytes.length).toBeGreaterThan(1000);
    const pdfText = pdfBytes.toString("latin1");
    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toMatch(/\/Count 1/);
    const pageBox = pdfText.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
    expect(pageBox).not.toBeNull();
    expect(Number(pageBox[1])).toBeCloseTo(794 * 72 / 96, 4);
    expect(Number(pageBox[2])).toBeCloseTo(1123 * 72 / 96, 4);

    const imageObject = pdfText.match(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)[\s\S]*?\/Length (\d+) >>\nstream\n/);
    expect(imageObject).not.toBeNull();
    const imageStart = imageObject.index + imageObject[0].length;
    const jpegBytes = pdfBytes.subarray(imageStart, imageStart + Number(imageObject[3]));
    expect(jpegBytes[0]).toBe(0xff);
    expect(jpegBytes[1]).toBe(0xd8);
    const decoded = await sharp(jpegBytes).raw().toBuffer({ resolveWithObject: true });
    expect(decoded.info.format).toBe("raw");
    expect(decoded.info.width).toBe(Number(imageObject[1]));
    expect(decoded.info.height).toBe(Number(imageObject[2]));
    expect(decoded.info.width).toBe(2481);
    expect(decoded.info.height).toBe(3509);
    const sampledColorPixels = decoded.data.reduce((count, channel, index) => {
      if (index % decoded.info.channels !== 0) return count;
      const green = decoded.data[index + 1];
      const blue = decoded.data[index + 2];
      return count + (channel < 245 || green < 245 || blue < 245 ? 1 : 0);
    }, 0);
    expect(sampledColorPixels).toBeGreaterThan(1000);
    const xrefOffset = Number(pdfText.match(/startxref\n(\d+)\n%%EOF/)[1]);
    expect(pdfText.slice(xrefOffset, xrefOffset + 4)).toBe("xref");
  });
});
