import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function uploadDrawing(page, kind = "filled", format = "png") {
  const png = await page.evaluate(({ drawing, format }) => {
    const canvas = document.createElement("canvas"); canvas.width = 64; canvas.height = 40;
    const context = canvas.getContext("2d"); context.fillStyle = "white"; context.fillRect(0, 0, 64, 40);
    context.fillStyle = "#111111";
    if (drawing === "filled") { context.fillRect(12, 9, 40, 22); context.clearRect(25, 15, 14, 10); context.fillStyle = "white"; context.fillRect(25, 15, 14, 10); }
    else context.fillRect(10, 17, 44, 6);
    return canvas.toDataURL(`image/${format}`).split(",")[1];
  }, { drawing: kind, format });
  const extension = format === "jpeg" ? "jpg" : format;
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: `${kind}.${extension}`, mimeType: `image/${format}`, buffer: Buffer.from(png, "base64") });
  await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
}

async function openTraceDialog(page) {
  await page.getByRole("button", { name: "Image Settings" }).click();
  await page.getByRole("button", { name: "Trace Bitmap / Vector Trace" }).click();
  return page.getByRole("dialog", { name: "Trace Bitmap" });
}

test.describe("Bitmap tracing", () => {
  test("outline trace applies as editable native closed paths and can be undone and QPM saved", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop trace workspace coverage.");
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    page.on("dialog", (dialog) => dialog.accept());
    await openEditor(page);
    await uploadDrawing(page);
    const dialog = await openTraceDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await expect(dialog.locator(".image-trace-preview svg path").first()).toHaveAttribute("d", /M/);
    await expect(dialog.getByText(/\d+ nodes/)).toBeVisible();
    const applyButton = dialog.getByRole("button", { name: "Apply Trace" });
    await expect(applyButton).toBeEnabled();
    const comparison = dialog.getByRole("slider", { name: "Before and after comparison" });
    await comparison.focus();
    await comparison.press("Home");
    await expect.poll(() => dialog.locator(".image-trace-preview img").evaluate((image) => getComputedStyle(image).opacity)).toBe("1");
    await expect.poll(() => dialog.locator('.image-trace-preview svg[aria-label="Vector trace preview"]').evaluate((svg) => getComputedStyle(svg).opacity)).toBe("0");
    await comparison.press("End");
    const detail = dialog.getByRole("slider", { name: "Detail" });
    await detail.focus();
    await detail.press("ArrowLeft");
    await expect(applyButton).toBeDisabled();
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await expect(applyButton).toBeEnabled();
    await dialog.getByRole("button", { name: "Apply Trace" }).click();
    await expect(dialog).toHaveCount(0);
    const traceObjects = page.locator('.canvas-art-object[data-object-id^="trace-path-"]');
    await expect(traceObjects.first()).toBeVisible();
    await expect(page.locator('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path').first()).toHaveAttribute("d", /M/);
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    const qpmPath = testInfo.outputPath("native-bitmap-trace.qpm");
    await download.saveAs(qpmPath);
    const qpm = JSON.parse(await fs.readFile(qpmPath, "utf8"));
    const tracedGroup = qpm.project.objects.find((object) => object.type === "group" && object.children?.some((child) => child.type === "shape" && child.shape === "custom"));
    expect(tracedGroup).toBeTruthy();
    expect(tracedGroup.children.every((child) => child.type === "shape" && child.paths?.length && !child.src)).toBe(true);
    const editMenu = page.locator("#editor-menu-edit");
    if (!(await editMenu.evaluate((element) => element.open))) await editMenu.locator("summary").click();
    await editMenu.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.locator('.canvas-art-object[data-object-id^="trace-path-"]')).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(qpmPath);
    await expect(page.locator('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path').first()).toHaveAttribute("d", /M/);
  });

  test("centerline trace previews as open stroked vector paths", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop trace workspace coverage.");
    await openEditor(page);
    await uploadDrawing(page, "stroke");
    const dialog = await openTraceDialog(page);
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Method").selectOption("centerline");
    await dialog.getByText("Preview ready").waitFor({ timeout: 15000 });
    await expect(dialog.locator(".image-trace-preview svg path").first()).toHaveAttribute("fill", "none");
    await dialog.getByRole("button", { name: "Apply Trace" }).click();
    await expect(dialog).toHaveCount(0);
    const vectorPath = page.locator('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path').first();
    await expect(vectorPath).toHaveAttribute("fill", "none");
    await expect(vectorPath).toHaveAttribute("stroke", /#/);
  });

  test("JPEG input decodes, previews, and enables a valid outline Apply", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop image tracing coverage.");
    await openEditor(page);
    await uploadDrawing(page, "jpeg-source", "jpeg");
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await expect(dialog.getByRole("button", { name: "Apply Trace" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("SVG input is locally rasterized with transparency and creates editable outline paths", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop SVG tracing coverage.");
    await openEditor(page);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="40" viewBox="0 0 64 40"><rect width="64" height="40" fill="#fff"/><path fill="#d02030" d="M12 8h40v24H12z"/><circle cx="32" cy="20" r="5" fill="#fff"/></svg>';
    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await expect(dialog.getByRole("button", { name: "Apply Trace" })).toBeEnabled();
    await expect(dialog.locator('.image-trace-preview svg[aria-label="Vector trace preview"] path').first()).toHaveAttribute("d", /M/);
    await dialog.getByRole("button", { name: "Apply Trace" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path').first()).toHaveAttribute("d", /M/);
  });

  test("malformed SVG shows its rasterization error and keeps Apply disabled", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop worker error coverage.");
    await openEditor(page);
    await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: "broken.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg><path") });
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByRole("alert")).toContainText("malformed");
    await expect(dialog.getByRole("button", { name: "Apply Trace" })).toBeDisabled();
  });

  test("worker initialization errors are visible and do not enable Apply", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop worker error coverage.");
    await page.addInitScript(() => {
      window.Worker = class { constructor() { throw new Error("Simulated trace worker startup error"); } };
    });
    await openEditor(page);
    await uploadDrawing(page);
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByRole("alert")).toContainText("Simulated trace worker startup error");
    await expect(dialog.getByRole("button", { name: "Apply Trace" })).toBeDisabled();
  });

  test("cancel stops an active preview worker", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop worker cancellation coverage.");
    await page.addInitScript(() => {
      window.__traceWorkerState = { terminated: false };
      window.Worker = class {
        postMessage() {}
        terminate() { window.__traceWorkerState.terminated = true; }
      };
    });
    await openEditor(page);
    await uploadDrawing(page);
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByRole("status").getByText(/Tracing preview/)).toBeVisible({ timeout: 5000 });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__traceWorkerState.terminated)).toBe(true);
  });

  test("outline traced paths are native editable vectors recolorable via the palette", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop trace workspace coverage.");
    test.setTimeout(180_000);
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    page.on("dialog", (dialog) => dialog.accept());
    await openEditor(page);
    await uploadDrawing(page);
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await dialog.getByRole("button", { name: "Apply Trace" }).click();
    await expect(dialog).toHaveCount(0);

    const traceObjects = page.locator('.canvas-art-object[data-object-id^="trace-path-"]');
    await expect(traceObjects.first()).toBeVisible();
    // Original bitmap is kept underneath and does not cover the vector group.
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();

    const tracePaths = () => page.evaluate(() => [...document.querySelectorAll('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path')].map((path) => ({
      id: path.closest("[data-object-id]")?.dataset.objectId,
      fill: path.getAttribute("fill"),
      stroke: path.getAttribute("stroke"),
      d: path.getAttribute("d"),
    })));
    const openVectorPalette = async () => {
      const menu = page.locator("#editor-menu-vector");
      if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
      return menu.locator(".qadri-color-palette.is-compact");
    };
    const clickTraceCenter = async () => {
      const box = await traceObjects.first().boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(250);
      return page.evaluate(() => document.querySelector('.canvas-control-object.is-selected[data-object-id]')?.dataset.objectId);
    };
    const openVectorMenu = async () => {
      const menu = page.locator("#editor-menu-vector");
      if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
      await page.waitForTimeout(150);
      return menu;
    };

    const before = await tracePaths();
    expect(before.length).toBeGreaterThanOrEqual(1);
    expect(before.every((path) => path.fill && path.fill !== "none" && /M/.test(path.d ?? ""))).toBe(true);
    const originalFills = before.map((path) => path.fill);

    // Group selected after Apply: palette must be enabled for groups (regression:
    // canApply only checked top-level types, disabling every swatch for groups).
    let palette = await openVectorPalette();
    const yellowFill = palette.getByRole("button", { name: "Fill Yellow", exact: true });
    await expect(yellowFill).toBeEnabled();
    await yellowFill.click();
    await page.waitForTimeout(300);
    expect((await tracePaths()).every((path) => path.fill.toLowerCase() === "#ffdf35")).toBe(true);

    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    expect((await tracePaths()).map((path) => path.fill)).toEqual(originalFills);
    await page.keyboard.press("Control+Shift+z");
    await page.waitForTimeout(300);
    expect((await tracePaths()).every((path) => path.fill.toLowerCase() === "#ffdf35")).toBe(true);

    // Outline color via right-click on a swatch applies to strokes, fills unchanged.
    palette = await openVectorPalette();
    await palette.getByRole("button", { name: "Fill Blue", exact: true }).click({ button: "right" });
    await page.waitForTimeout(300);
    let after = await tracePaths();
    expect(after.every((path) => (path.stroke ?? "").toLowerCase() === "#2875d2" && path.fill.toLowerCase() === "#ffdf35")).toBe(true);
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    expect((await tracePaths()).every((path) => (path.stroke ?? "none") === "none")).toBe(true);

    // Individual component inside the group: enter group editing, click one child.
    const vectorMenuForEdit = await openVectorMenu();
    await vectorMenuForEdit.getByRole("button", { name: "Edit group contents" }).click();
    await page.waitForTimeout(250);
    const editedId = await clickTraceCenter();
    expect(editedId).toBeTruthy();
    palette = await openVectorPalette();
    const blueFill = palette.getByRole("button", { name: "Fill Blue", exact: true });
    await expect(blueFill).toBeEnabled();
    await blueFill.click();
    await page.waitForTimeout(300);
    after = await tracePaths();
    expect(after.find((path) => path.id === editedId)?.fill.toLowerCase()).toBe("#2875d2");
    for (const path of after.filter((entry) => entry.id !== editedId)) {
      expect(path.fill.toLowerCase()).toBe("#ffdf35");
    }
    const vectorMenuForExit = await openVectorMenu();
    await vectorMenuForExit.getByRole("button", { name: "Exit group editing" }).click();
    await page.waitForTimeout(250);

    // Ungroup, then recolor a single top-level component.
    await clickTraceCenter();
    const vectorMenuForUngroup = await openVectorMenu();
    await vectorMenuForUngroup.getByRole("button", { name: "Ungroup", exact: true }).click();
    await page.waitForTimeout(300);
    await expect(traceObjects).toHaveCount(before.length);
    const singleId = await clickTraceCenter();
    expect(singleId).toBeTruthy();
    palette = await openVectorPalette();
    await palette.getByRole("button", { name: "Fill Green", exact: true }).click();
    await page.waitForTimeout(300);
    after = await tracePaths();
    expect(after.find((path) => path.id === singleId)?.fill.toLowerCase()).toBe("#23844a");

    // QPM save/reopen preserves native paths and recolored fills.
    const downloadPromise = page.waitForEvent("download");
    await page.locator('.editor-command-bar button[title="Save project file"]').click();
    const download = await downloadPromise;
    const qpmPath = testInfo.outputPath("trace-recolor.qpm");
    await download.saveAs(qpmPath);
    const qpmText = await fs.readFile(qpmPath, "utf8");
    expect(qpmText).toContain("#23844a");
    const qpmJson = JSON.parse(qpmText);
    const flatChildren = (qpmJson.project.objects ?? []).flatMap((object) => object.type === "group" ? (object.children ?? []) : [object]);
    const savedTraceChildren = flatChildren.filter((object) => object.type === "shape" && object.shape === "custom");
    expect(savedTraceChildren.length).toBe(before.length);
    expect(savedTraceChildren.every((child) => child.paths?.length && !child.src)).toBe(true);
    expect(savedTraceChildren.some((child) => (child.color ?? "").toLowerCase() === "#23844a")).toBe(true);
    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(qpmPath);
    await page.waitForTimeout(400);
    const reopened = await tracePaths();
    expect(reopened.length).toBe(before.length);
    expect(reopened.some((path) => path.fill.toLowerCase() === "#23844a")).toBe(true);
    expect(reopened.every((path) => path.fill && path.fill !== "none")).toBe(true);

    // SVG export of the selected traced component stays vector (no raster image).
    const exportId = await clickTraceCenter();
    expect(exportId).toBeTruthy();
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    const svgDownloadPromise = page.waitForEvent("download");
    await vectorMenu.getByRole("button", { name: "Export selected vector as editable SVG" }).click();
    const svgDownload = await svgDownloadPromise;
    const svgPath = testInfo.outputPath("trace-component.svg");
    await svgDownload.saveAs(svgPath);
    const svgText = await fs.readFile(svgPath, "utf8");
    expect(svgText).toContain("<path");
    expect(svgText).not.toContain("<image");
    expect(svgText.toLowerCase()).toContain((await tracePaths()).find((path) => path.id === exportId)?.fill.toLowerCase());

    // Deleting one component leaves the others intact.
    const countBeforeDelete = (await tracePaths()).length;
    await clickTraceCenter();
    await page.keyboard.press("Delete");
    await page.waitForTimeout(300);
    expect((await tracePaths()).length).toBe(countBeforeDelete - 1);
  });

  test("centerline traced paths stay open stroked editable vectors", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop trace workspace coverage.");
    test.setTimeout(120_000);
    await openEditor(page);
    await uploadDrawing(page, "stroke");
    const dialog = await openTraceDialog(page);
    await dialog.getByLabel("Method").selectOption("centerline");
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await dialog.getByRole("button", { name: "Apply Trace" }).click();
    await expect(dialog).toHaveCount(0);

    const traceObjects = page.locator('.canvas-art-object[data-object-id^="trace-path-"]');
    await expect(traceObjects.first()).toBeVisible();
    const centerlinePaths = () => page.evaluate(() => [...document.querySelectorAll('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path')].map((path) => ({
      fill: path.getAttribute("fill"),
      stroke: path.getAttribute("stroke"),
      strokeWidth: path.getAttribute("stroke-width"),
    })));
    let paths = await centerlinePaths();
    expect(paths.length).toBeGreaterThanOrEqual(1);
    expect(paths.every((path) => path.fill === "none" && path.stroke && path.stroke !== "none")).toBe(true);

    // Stroke recolor via palette outline target on the selected group.
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    const palette = vectorMenu.locator(".qadri-color-palette.is-compact");
    await palette.getByRole("button", { name: "Outline", exact: true }).click();
    const yellowOutline = palette.getByRole("button", { name: "Outline Yellow", exact: true });
    await expect(yellowOutline).toBeEnabled();
    await yellowOutline.click();
    await page.waitForTimeout(300);
    paths = await centerlinePaths();
    expect(paths.every((path) => path.fill === "none" && (path.stroke ?? "").toLowerCase() === "#ffdf35")).toBe(true);

    // Stroke width stays editable in the context toolbar after ungrouping/selecting one path.
    const vectorMenu2 = page.locator("#editor-menu-vector");
    if (!(await vectorMenu2.evaluate((element) => element.open))) await vectorMenu2.locator("summary").click();
    await page.waitForTimeout(150);
    await vectorMenu2.getByRole("button", { name: "Ungroup", exact: true }).click();
    await page.waitForTimeout(300);
    const box = await traceObjects.first().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(250);
    const widthInput = page.getByLabel("Selected object outline width");
    await expect(widthInput).toBeVisible();
    await widthInput.fill("6");
    await page.waitForTimeout(300);
    paths = await centerlinePaths();
    expect(paths.some((path) => path.strokeWidth === "6")).toBe(true);
    expect(paths.every((path) => path.fill === "none")).toBe(true);
  });

  test("trace without keeping the original bitmap leaves independently editable vectors", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop trace workspace coverage.");
    test.setTimeout(120_000);
    await openEditor(page);
    await uploadDrawing(page);
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await dialog.getByLabel("Keep original bitmap").uncheck();
    await dialog.getByRole("button", { name: "Apply Trace" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toHaveCount(0);
    const tracePaths = page.locator('.canvas-art-object[data-object-id^="trace-path-"] svg.canvas-vector-shape path');
    await expect(tracePaths.first()).toBeVisible();
    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    const palette = vectorMenu.locator(".qadri-color-palette.is-compact");
    const orangeFill = palette.getByRole("button", { name: "Fill Orange", exact: true });
    await expect(orangeFill).toBeEnabled();
    await orangeFill.click();
    await page.waitForTimeout(300);
    const fills = await tracePaths.evaluateAll((paths) => paths.map((path) => path.getAttribute("fill")));
    expect(fills.length).toBeGreaterThanOrEqual(1);
    expect(fills.every((fill) => (fill ?? "").toLowerCase() === "#f28c28")).toBe(true);
  });

  test("trace dialog sliders are slim and remain functional", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop trace workspace coverage.");
    await openEditor(page);
    await uploadDrawing(page);
    const dialog = await openTraceDialog(page);
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    const detail = dialog.getByRole("slider", { name: "Detail" });
    // Chromium does not report ::-webkit-slider-* geometry via getComputedStyle,
    // so measure the rendered pixels: track rows and thumb run in a screenshot.
    const shot = await detail.screenshot();
    const pixels = await page.evaluate(async (dataUrl) => {
      const image = new Image();
      image.src = dataUrl;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const isTrack = (d, i) => d[i] === 215 && d[i + 1] === 224 && d[i + 2] === 215;
      const isThumbFill = (d, i) => d[i] === 166 && d[i + 1] === 129 && d[i + 2] === 62;
      const columnX = Math.floor(image.width * 0.85);
      let trackRows = 0;
      for (let y = 0; y < image.height; y++) {
        const d = context.getImageData(columnX, y, 1, 1).data;
        if (isTrack(d, 0)) trackRows++;
      }
      let thumbMaxRun = 0;
      for (let y = 0; y < image.height; y++) {
        let run = 0;
        for (let x = 0; x < image.width; x++) {
          const d = context.getImageData(x, y, 1, 1).data;
          run = isThumbFill(d, 0) ? run + 1 : 0;
          if (run > thumbMaxRun) thumbMaxRun = run;
        }
      }
      return { trackRows, thumbMaxRun };
    }, `data:image/png;base64,${shot.toString("base64")}`);
    expect(pixels.trackRows).toBe(4);
    expect(pixels.thumbMaxRun).toBeGreaterThanOrEqual(8);
    expect(pixels.thumbMaxRun).toBeLessThanOrEqual(12);
    const before = await detail.inputValue();
    await detail.focus();
    await detail.press("ArrowRight");
    await detail.press("ArrowRight");
    await expect.poll(() => detail.inputValue()).not.toBe(before);
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
  });

  test("mobile page tabs, Add Page, toolbar, and Docker stay usable without overflow", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile layout checks run in the emulated phone project.");
    await openEditor(page);
    await expect(page.locator(".editor-menu-bar")).toBeVisible();
    await expect(page.locator(".editor-command-bar")).toBeHidden();
    await expect(page.locator(".properties-panel")).toBeVisible();
    const pageTabs = page.getByRole("navigation", { name: "Document pages" });
    await expect(pageTabs).toBeVisible();
    await expect(pageTabs.getByRole("button", { name: "Add Page" })).toBeVisible();
    await pageTabs.getByRole("button", { name: "Add Page" }).click();
    await expect(pageTabs.getByRole("tab")).toHaveCount(2);
    const layout = await page.evaluate(() => {
      const selectors = [".editor-menu-bar", ".canvas-view-controls", ".workspace-page-tabs", ".properties-panel"];
      const boxes = selectors.map((selector) => {
        const element = document.querySelector(selector);
        if (!element || !element.getClientRects().length) return { selector, hidden: true };
        const rect = element.getBoundingClientRect();
        return { selector, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      });
      return { viewport: window.innerWidth, document: document.documentElement.scrollWidth, boxes };
    });
    expect(layout.document).toBeLessThanOrEqual(layout.viewport + 2);
    for (const box of layout.boxes.filter((entry) => !entry.hidden)) {
      expect(box.left, `${box.selector} left edge`).toBeGreaterThanOrEqual(-1);
      expect(box.right, `${box.selector} right edge`).toBeLessThanOrEqual(layout.viewport + 1);
    }
  });

  test("mobile tracing dialog opens with basic controls usable", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile tracing dialog check.");
    await openEditor(page);
    await uploadDrawing(page);
    // On mobile the image properties (with the Trace button) are already shown;
    // the desktop "Image Settings" tab button is only present on wider layouts.
    if (await page.getByRole("button", { name: "Image Settings" }).count()) {
      await page.getByRole("button", { name: "Image Settings" }).click();
    }
    await page.getByRole("button", { name: "Trace Bitmap / Vector Trace" }).click();
    const dialog = page.getByRole("dialog", { name: "Trace Bitmap" });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).toBeTruthy();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    await expect(dialog.getByLabel("Method")).toBeVisible();
    await expect(dialog.getByText("Preview ready")).toBeVisible({ timeout: 15000 });
    await expect(dialog.getByRole("button", { name: "Apply Trace" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
});
