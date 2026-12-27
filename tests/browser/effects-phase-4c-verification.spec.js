import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawShape(page, toolName, x = 0.25, y = 0.25) {
  await page.getByRole("button", { name: new RegExp(toolName.replace(" tool", " tool"), "i") }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * (x + 0.18), bounds.y + bounds.height * (y + 0.18), { steps: 4 });
  await page.mouse.up();
  const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(shape).toBeVisible();
  await shape.click();
  return shape;
}

async function shapeSettings(page) {
  const docker = page.locator(".properties-docker");
  await docker.getByRole("tab", { name: "properties", exact: true }).click();
  const section = page.locator('[data-docker-section="shape"]');
  if (!(await section.evaluate((element) => element.open))) await section.locator("summary").click();
  return section;
}

async function captureEffectUndoState(page, label) {
  const state = await page.evaluate((checkpoint) => {
    const width = document.querySelector('#effect-stroke-width');
    const section = document.querySelector('[data-docker-section="shape"]');
    const selected = document.querySelector('.canvas-control-object.is-selected, .canvas-control-object[aria-selected="true"]');
    const id = selected?.getAttribute('data-object-id') ?? document.querySelector('.canvas-control-object[data-object-id]')?.getAttribute('data-object-id') ?? null;
    const art = id ? document.querySelector(`.canvas-art-object[data-object-id="${CSS.escape(id)}"] .canvas-vector-shape`) : null;
    return { checkpoint, selectedId: id, sectionPresent: Boolean(section), sectionOpen: section?.open ?? null, widthCount: document.querySelectorAll('#effect-stroke-width').length, widthConnected: width?.isConnected ?? false, widthVisible: Boolean(width && width.getClientRects().length), widthEnabled: width ? !width.disabled : null, widthValue: width?.value ?? null, widthAttribute: width?.getAttribute('value') ?? null, renderedStrokes: [...(art?.querySelectorAll('[stroke]') ?? [])].map((node) => ({ color: node.getAttribute('stroke'), width: node.getAttribute('stroke-width'), opacity: node.getAttribute('stroke-opacity') })) };
  }, label);
  console.log('[effect-width-state]', JSON.stringify(state));
}

async function setRange(page, locator, value) {
  const settings = await locator.evaluate((element) => ({ min: Number(element.min), max: Number(element.max), step: Number(element.step || 1) }));
  const current = Number(await locator.inputValue());
  const delta = Math.round((value - current) / settings.step);
  if (Math.abs(delta) <= 30) {
    await locator.focus();
    for (let index = 0; index < Math.abs(delta); index += 1) await page.keyboard.press(delta > 0 ? "ArrowRight" : "ArrowLeft");
  } else {
    await locator.evaluate((element, v) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(element, String(v));
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  }
  await expect(locator).toHaveValue(String(value));
}

async function dragRangeFromMeasuredGeometry(page, locator, value) {
  const geometry = await locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { tag: element.tagName, type: element.type, x: rect.x, y: rect.y, width: rect.width, height: rect.height, min: Number(element.min), max: Number(element.max), step: Number(element.step || 1), value: Number(element.value), visible: rect.width > 0 && rect.height > 0 && style.visibility !== "hidden", enabled: !element.disabled, orientation: style.writingMode, transform: style.transform, appearance: style.appearance };
  });
  expect(geometry).toMatchObject({ tag: "INPUT", type: "range", visible: true, enabled: true, orientation: "horizontal-tb", transform: "none" });
  const inset = 7;
  const usable = geometry.width - inset * 2;
  expect(usable).toBeGreaterThan(0);
  const xFor = (v) => geometry.x + inset + ((v - geometry.min) / (geometry.max - geometry.min)) * usable;
  const y = geometry.y + geometry.height / 2;
  console.log("MEASURED_RANGE_GEOMETRY", JSON.stringify({ ...geometry, start: { x: xFor(geometry.value), y }, target: { x: xFor(value), y }, inset }));
  await page.mouse.move(xFor(geometry.value), y);
  await page.mouse.down();
  await page.mouse.move(xFor(value), y, { steps: 8 });
  await page.mouse.up();
  await expect(locator).toHaveValue(String(value));
}

function jpegDimensions(bytes) {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1];
    if ([0xd8, 0xd9, 0x01, ...Array.from({ length: 8 }, (_, index) => 0xd0 + index)].includes(marker)) { offset += 2; continue; }
    const segmentLength = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
    }
    offset += 2 + segmentLength;
  }
  throw new Error("JPEG dimensions were not found.");
}

async function downloadFormat(page, format, outputPath) {
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  if (format !== "pdf") await dialog.getByRole("group", { name: "Export format" }).getByRole("button", { name: format === "jpg" ? "JPEG" : "PNG", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  const actionName = format === "pdf" ? "Download PDF" : `Export ${format === "jpg" ? "JPG" : "PNG"}`;
  await dialog.getByRole("button", { name: actionName, exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`, "i"));
  await download.saveAs(outputPath);
  return fs.readFile(outputPath);
}

test.describe("Effects Phase 4C UI verification", () => {
  test("Effect Stroke width keyboard-only history capture diagnostic", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop Effects history diagnostic.");
    const traces = [];
    page.on("console", (message) => { if (message.text().includes("[QPM_HISTORY_TRACE]")) traces.push(message.text()); });
    await openEditor(page);
    const shape = await drawShape(page, "Rectangle tool", 0.28, 0.28);
    const id = await shape.getAttribute("data-object-id");
    const section = await shapeSettings(page);
    await section.getByLabel("Fill enabled", { exact: true }).check();
    await section.getByLabel("Stroke enabled", { exact: true }).check();
    await section.getByLabel("Stroke color", { exact: true }).fill("#ff0000");
    await setRange(page, section.locator("#custom-stroke-width"), 3);
    await section.getByLabel("Effects stroke enabled", { exact: true }).check();
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    const width = section.locator("#effect-stroke-width");
    const inspect = async (step) => {
      const state = await page.evaluate(() => window.__QPM_DEV_INSPECT__());
      const input = await width.inputValue();
      const object = state.objects.find((item) => item.id === id);
      console.log("KEYBOARD_WIDTH_STATE", JSON.stringify({ step, selectedIds: state.selectedIds, object, history: state.history, redoStack: state.redoStack, input }));
      return { state, object };
    };
    const before = await inspect("initial");
    expect(before.object.effectStrokeWidth ?? 2).toBe(2);
    const oldHistoryLength = before.state.history.length;
    await width.focus();
    for (let index = 0; index < 6; index += 1) {
      await width.press("ArrowRight");
      const current = await inspect(`arrow-${index + 1}`);
      expect(current.object.effectStrokeWidth).toBe(2.5 + index * 0.5);
      await expect(width).toHaveValue(String(2.5 + index * 0.5));
    }
    const after = await inspect("width-5");
    console.log("WIDTH_HISTORY_DELTA", JSON.stringify({ oldHistoryLength, newHistoryLength: after.state.history.length, traces }));
    await fs.writeFile(testInfo.outputPath("keyboard-only-width-state.json"), JSON.stringify({ traces, before: before.state, after: after.state }, null, 2));
    const top = after.state.history.at(-1);
    expect(top.kind).toBe("objects");
    expect(top.snapshot[0]).toMatchObject({ effectStrokeEnabled: true, effectStrokeColor: "#0000ff", strokeWidth: 3 });
    expect(top.snapshot[0].effectStrokeWidth ?? 2).toBe(2);
    const undoButton = page.locator(".editor-command-bar").getByRole("button", { name: "Undo", exact: true });
    await undoButton.focus();
    await page.locator(".editor-command-bar").getByRole("button", { name: "Undo", exact: true }).click();
    let restored = await inspect("toolbar-undo");
    expect(restored.object.effectStrokeWidth ?? 2).toBe(2);
    await expect(width).toHaveValue("2");
    await page.locator(".editor-command-bar").getByRole("button", { name: "Redo", exact: true }).click();
    restored = await inspect("toolbar-redo");
    expect(restored.object.effectStrokeWidth).toBe(5);
    await expect(width).toHaveValue("5");
    await page.locator(".editor-command-bar").getByRole("button", { name: "Undo", exact: true }).focus();
    await page.keyboard.press("Control+z");
    restored = await inspect("keyboard-undo");
    expect(restored.object.effectStrokeWidth ?? 2).toBe(2);
    await page.keyboard.press("Control+Shift+z");
    restored = await inspect("keyboard-redo");
    expect(restored.object.effectStrokeWidth).toBe(5);
  });

  test("Effect Stroke opacity keyboard history and Undo Redo", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-edge", "Desktop Effects history diagnostic.");
    await openEditor(page);
    const shape = await drawShape(page, "Rectangle tool", 0.28, 0.28);
    const id = await shape.getAttribute("data-object-id");
    const section = await shapeSettings(page);
    await section.getByLabel("Effects stroke enabled", { exact: true }).check();
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    const opacity = section.locator("#effect-stroke-opacity");
    const inspect = async () => {
      const state = await page.evaluate(() => window.__QPM_DEV_INSPECT__());
      return { state, object: state.objects.find((item) => item.id === id) };
    };
    let data = await inspect();
    expect(data.object.effectStrokeOpacity ?? 100).toBe(100);
    await opacity.focus();
    for (let step = 0; step < 3; step += 1) await page.keyboard.press("PageDown");
    for (let step = 0; step < 5; step += 1) await page.keyboard.press("ArrowLeft");
    data = await inspect();
    expect(data.object.effectStrokeOpacity).toBe(65);
    await expect(opacity).toHaveValue("65");
    console.log("OPACITY_PRE_UNDO", JSON.stringify({ object: data.object, selectedIds: data.state.selectedIds, history: data.state.history, redoStack: data.state.redoStack }));
    expect(data.state.history.at(-1).snapshot[0]).toMatchObject({ effectStrokeEnabled: true, effectStrokeColor: "#0000ff" });
    expect(data.state.history.at(-1).snapshot[0].effectStrokeOpacity ?? 100).toBe(100);
    const undoButton = page.locator(".editor-command-bar").getByRole("button", { name: "Undo", exact: true });
    await undoButton.focus();
    console.log("OPACITY_UNDO_FOCUS", await page.evaluate(() => ({ tag: document.activeElement?.tagName, editable: Boolean(document.activeElement?.closest("input,textarea,select,[contenteditable='true']")) })));
    await page.keyboard.press("Control+z");
    data = await inspect();
    console.log("OPACITY_POST_UNDO", JSON.stringify({ object: data.object, selectedIds: data.state.selectedIds, history: data.state.history, redoStack: data.state.redoStack }));
    expect(data.object.effectStrokeOpacity ?? 100).toBe(100);
    await expect(opacity).toHaveValue("100");
    await page.keyboard.press("Control+Shift+z");
    data = await inspect();
    expect(data.object.effectStrokeOpacity).toBe(65);
    await expect(opacity).toHaveValue("65");
  });

  async function prepareVerifiedWidthFive(page, mode) {
    const pageErrors = [];
    const consoleErrors = [];
    const traceEvents = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
      if (message.text().includes("[QPM_HISTORY_TRACE]")) {
        const payload = message.text().slice(message.text().indexOf("{"));
        try { traceEvents.push({ receivedAt: new Date().toISOString(), ...JSON.parse(payload) }); } catch {}
      }
      if (message.text().includes("[QPM_WIDTH_EVENT]")) {
        const payload = message.text().slice(message.text().indexOf("{"));
        try { traceEvents.push({ receivedAt: new Date().toISOString(), event: "width-control-event", ...JSON.parse(payload) }); } catch {}
      }
    });
    await openEditor(page);
    const shape = await drawShape(page, "Rectangle tool", 0.28, 0.28);
    const objectId = await shape.getAttribute("data-object-id");
    expect(objectId, "created shape must have an object ID").toBeTruthy();
    const section = await shapeSettings(page);
    await section.getByLabel("Fill enabled", { exact: true }).check();
    await section.getByLabel("Stroke enabled", { exact: true }).check();
    await section.getByLabel("Stroke color", { exact: true }).fill("#ff0000");
    await setRange(page, section.locator("#custom-stroke-width"), 3);
    await section.getByLabel("Effects stroke enabled", { exact: true }).check();
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    await page.evaluate(() => {
      for (const type of ["pointerdown", "input", "change", "pointerup"]) document.addEventListener(type, (event) => {
        if (event.target?.id === "effect-stroke-width") console.info("[QPM_WIDTH_EVENT]", JSON.stringify({ type, time: performance.now(), value: event.target.value }));
      }, true);
    });
    await setRange(page, section.locator("#effect-stroke-width"), 5);
    const inspect = async (checkpoint) => {
      const state = await page.evaluate(() => window.__QPM_DEV_INSPECT__?.() ?? null);
      expect(state, "development state inspector must be available").not.toBeNull();
      const object = state.objects.find((item) => item.id === state.selectedId);
      const entry = { checkpoint, selectedIds: state.selectedIds, selectedId: state.selectedId, effectStrokeWidth: object?.effectStrokeWidth, effectStrokeEnabled: object?.effectStrokeEnabled, strokeWidth: object?.strokeWidth, history: state.history.at(-1), redo: state.redoStack.at(-1) };
      console.log("[QPM_DEV_INSPECT]", JSON.stringify(entry));
      return { state, object };
    };
    const width = page.locator("#effect-stroke-width");
    const art = page.locator(`.canvas-art-object[data-object-id="${objectId}"] .canvas-vector-shape`);
    await expect(page.locator(`.canvas-control-object[data-object-id="${objectId}"]`)).toBeVisible();
    await expect(section.getByLabel("Stroke enabled", { exact: true })).toBeChecked();
    await expect(section.locator("#custom-stroke-width")).toHaveValue("3");
    await expect(width).toBeVisible();
    await expect(width).toBeEnabled();
    await expect(width).toHaveValue("5");
    await expect(art.locator('rect[stroke="#0000ff"]')).toHaveAttribute("stroke-width", "5");
    await expect(art.locator('rect[stroke="#ff0000"]')).toHaveAttribute("stroke-width", "3");
    const pre = await page.evaluate((id) => {
      const widthInput = document.querySelector("#effect-stroke-width");
      const effect = document.querySelector(`.canvas-art-object[data-object-id="${CSS.escape(id)}"] .canvas-vector-shape rect[stroke="#0000ff"]`);
      const native = document.querySelector(`.canvas-art-object[data-object-id="${CSS.escape(id)}"] .canvas-vector-shape rect[stroke="#ff0000"]`);
      return { id, widthConnected: widthInput?.isConnected, width: widthInput?.value, effectWidth: effect?.getAttribute("stroke-width"), nativeWidth: native?.getAttribute("stroke-width") };
    }, objectId);
    expect(pre).toEqual({ id: objectId, widthConnected: true, width: "5", effectWidth: "5", nativeWidth: "3" });
    const actual = await inspect(`${mode}:pre-undo`);
    expect(actual.state.selectedIds).toContain(objectId);
    expect(actual.object).toMatchObject({ effectStrokeEnabled: true, effectStrokeWidth: 5, strokeWidth: 3 });
    console.log("PRE-UNDO VERIFIED", JSON.stringify({ ...pre, objectWidth: actual.object.effectStrokeWidth }));
    return { objectId, width, art, pageErrors, consoleErrors, inspect, traceEvents };
  }

  test("Effect Stroke toolbar Undo from verified width 5 state", async ({ page }, testInfo) => {
    test.skip(test.info().project.name !== "desktop-edge", "Desktop Effects Undo diagnostic.");
    let state;
    try {
      state = await prepareVerifiedWidthFive(page, "toolbar");
      console.log("UNDO ACTION START toolbar", state.objectId);
      await page.locator(".editor-command-bar").getByRole("button", { name: "Undo", exact: true }).click({ timeout: 5000 });
      console.log("UNDO ACTION COMPLETE toolbar", JSON.stringify({ pageErrors: state.pageErrors, consoleErrors: state.consoleErrors }));
      await expect.poll(async () => (await state.inspect("toolbar:post-undo")).object?.effectStrokeWidth ?? 2, { timeout: 3000 }).toBe(2);
      await expect(state.width).toHaveValue("2", { timeout: 5000 });
      await expect(state.art.locator('rect[stroke="#0000ff"]')).toHaveAttribute("stroke-width", "2", { timeout: 5000 });
      await expect(page.locator(`.canvas-control-object[data-object-id="${state.objectId}"]`)).toBeVisible();
      await state.inspect("toolbar:post-undo-render");
      await page.locator(".editor-command-bar").getByRole("button", { name: "Redo", exact: true }).click({ timeout: 5000 });
      await expect.poll(async () => (await state.inspect("toolbar:post-redo")).object?.effectStrokeWidth, { timeout: 3000 }).toBe(5);
    } finally {
      if (state) await fs.writeFile(testInfo.outputPath("toolbar-width-ordered-trace.json"), JSON.stringify({ events: state.traceEvents, pageErrors: state.pageErrors, consoleErrors: state.consoleErrors }, null, 2));
    }
  });

  test("Effect Stroke keyboard Undo from verified width 5 state", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-edge", "Desktop Effects Undo diagnostic.");
    const state = await prepareVerifiedWidthFive(page, "keyboard");
    await page.locator(".editor-command-bar").getByRole("button", { name: "Undo", exact: true }).focus();
    const focusedState = await state.inspect("keyboard:after-non-editable-focus");
    expect(focusedState.state.selectedIds).toContain(state.objectId);
    expect(focusedState.object.effectStrokeWidth).toBe(5);
    console.log("UNDO ACTION START keyboard", state.objectId);
    await page.keyboard.press("Control+z", { timeout: 5000 });
    console.log("UNDO ACTION COMPLETE keyboard", JSON.stringify({ pageErrors: state.pageErrors, consoleErrors: state.consoleErrors }));
    await expect.poll(async () => (await state.inspect("keyboard:post-undo")).object?.effectStrokeWidth ?? 2, { timeout: 3000 }).toBe(2);
    await expect(state.width).toHaveValue("2", { timeout: 5000 });
    await expect(state.art.locator('rect[stroke="#0000ff"]')).toHaveAttribute("stroke-width", "2", { timeout: 5000 });
    await expect(page.locator(`.canvas-control-object[data-object-id="${state.objectId}"]`)).toBeVisible();
    await state.inspect("keyboard:post-undo-render");
    await page.keyboard.press("Control+Shift+z", { timeout: 5000 });
    await expect.poll(async () => (await state.inspect("keyboard:post-redo")).object?.effectStrokeWidth, { timeout: 3000 }).toBe(5);
  });

  test("rectangle native outline and effect stroke coexist and remain independent", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop Docker interaction test.");
    test.setTimeout(90000);
    await openEditor(page);
    const shape = await drawShape(page, "Rectangle tool");
    const section = await shapeSettings(page);
    const native = section.getByLabel("Stroke enabled", { exact: true });
    const effect = section.getByLabel("Effects stroke enabled", { exact: true });
    await section.getByLabel("Fill enabled", { exact: true }).check();
    await native.check();
    await effect.check();
    await section.getByLabel("Stroke color", { exact: true }).fill("#ff0000");
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    await setRange(page, section.locator("#custom-stroke-width"), 3);
    await setRange(page, section.locator("#effect-stroke-width"), 5);
    await setRange(page, section.locator("#vector-stroke-opacity"), 40);
    await setRange(page, section.locator("#effect-stroke-opacity"), 75);

    const svg = page.locator(`.canvas-art-object[data-object-id="${await shape.getAttribute("data-object-id")}"] .canvas-vector-shape`);
    await expect(svg.locator("rect")).toHaveCount(2);
    const nativeStroke = svg.locator('rect[stroke="#ff0000"]');
    const effectStroke = svg.locator('rect[stroke="#0000ff"]');
    await expect(nativeStroke).toHaveAttribute("stroke-width", "3");
    await expect(nativeStroke).toHaveAttribute("stroke-opacity", "0.4");
    await expect(effectStroke).toHaveAttribute("stroke-width", "5");
    await expect(effectStroke).toHaveAttribute("stroke-opacity", "0.75");
    await expect(effectStroke).toHaveAttribute("fill", "none");
    await page.screenshot({ path: "test-evidence/effects-phase-4c/rectangle-both-strokes.png" });

    await native.uncheck();
    await expect(svg.locator('rect[stroke="#0000ff"]')).toHaveCount(1);
    await expect(svg.locator('rect[stroke="#ff0000"]')).toHaveCount(0);
    await native.check();
    await effect.uncheck();
    await expect(svg.locator('rect[stroke="#ff0000"]')).toHaveCount(1);
    await expect(svg.locator('rect[stroke="#0000ff"]')).toHaveCount(0);
    await effect.check();
    await native.uncheck();
    await effect.uncheck();
    await expect(svg.locator("rect")).toHaveCount(1);
    await expect(svg.locator("rect").first()).toHaveAttribute("fill", "#d5ad62");
    await page.screenshot({ path: "test-evidence/effects-phase-4c/rectangle-neither-stroke.png" });
  });

  test("ellipse renders an independent effect stroke alongside native outline", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop Docker interaction test.");
    await openEditor(page);
    const shape = await drawShape(page, "Ellipse tool", 0.3, 0.3);
    const section = await shapeSettings(page);
    await section.getByLabel("Fill enabled", { exact: true }).check();
    await section.getByLabel("Stroke enabled", { exact: true }).check();
    await section.getByLabel("Effects stroke enabled", { exact: true }).check();
    await section.getByLabel("Stroke color", { exact: true }).fill("#ff0000");
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    const svg = page.locator(`.canvas-art-object[data-object-id="${await shape.getAttribute("data-object-id")}"] .canvas-vector-shape`);
    await expect(svg.locator("ellipse")).toHaveCount(2);
    await expect(svg.locator('ellipse[stroke="#ff0000"]')).toHaveCount(1);
    await expect(svg.locator('ellipse[stroke="#0000ff"]')).toHaveCount(1);
    await page.screenshot({ path: "test-evidence/effects-phase-4c/ellipse-both-strokes.png" });
  });

  test("polygon draws separate native and effect stroke elements", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop vector interaction test.");
    await openEditor(page);
    const shape = await drawShape(page, "Polygon tool", 0.35, 0.3);
    const section = await shapeSettings(page);
    await section.getByLabel("Fill enabled", { exact: true }).check();
    await section.getByLabel("Stroke enabled", { exact: true }).check();
    await section.getByLabel("Effects stroke enabled", { exact: true }).check();
    const svg = page.locator(`.canvas-art-object[data-object-id="${await shape.getAttribute("data-object-id")}"] .canvas-vector-shape`);
    await expect(svg.locator("polygon")).toHaveCount(2);
    await expect(svg.locator('polygon[fill="none"]')).toHaveCount(1);
    await page.screenshot({ path: "test-evidence/effects-phase-4c/polygon-both-strokes.png" });
  });

  test("text Stroke, Shadow, and Glow controls render through the UI", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop text and image effects test.");
    test.setTimeout(120000);
    await openEditor(page);
    const addMenu = page.locator("#editor-menu-add");
    if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
    await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
    await page.locator(".properties-docker").getByRole("tab", { name: "text", exact: true }).click();
    const textSection = page.locator('[data-docker-section="text"]').filter({ has: page.locator("summary").filter({ hasText: /^Text$/ }) });
    if (!(await textSection.evaluate((element) => element.open))) await textSection.locator("summary").click();
    const text = page.locator("#poster-text");
    await expect(text).toBeVisible();
    await text.fill("Effects verification");
    const effectsTab = page.locator(".properties-docker").getByRole("tab", { name: "effects", exact: true });
    await effectsTab.click();
    const shadow = page.locator('[data-docker-section="effects"]').filter({ has: page.locator("summary").filter({ hasText: /^Outer Shadow$/ }) });
    if (!(await shadow.evaluate((element) => element.open))) await shadow.locator("summary").click();
    await shadow.getByLabel("Enable shadow", { exact: true }).check();
    await shadow.getByLabel("Shadow color", { exact: true }).fill("#123456");
    await setRange(page, shadow.locator("#shadow-blur"), 12);
    await setRange(page, shadow.locator("#shadow-x"), 5);
    await setRange(page, shadow.locator("#shadow-y"), 6);
    await setRange(page, shadow.locator("#shadow-opacity"), 50);
    const glow = page.locator('[data-docker-section="effects"]').filter({ has: page.locator("summary").filter({ hasText: /^Glow$/ }) });
    if (!(await glow.evaluate((element) => element.open))) await glow.locator("summary").click();
    await glow.getByLabel("Enable glow", { exact: true }).check();
    await glow.getByLabel("Glow color", { exact: true }).fill("#00ffff");
    await setRange(page, glow.locator("#glow-blur"), 20);
    await setRange(page, glow.locator("#glow-opacity"), 60);
    const textShadow = page.locator(".canvas-control-object.is-selected .canvas-text-shadow");
    await expect.poll(() => textShadow.evaluate((element) => getComputedStyle(element).textShadow)).not.toBe("none");
    await page.locator(".properties-docker").getByRole("tab", { name: "outline", exact: true }).click();
    const textOutline = page.locator('[data-docker-section="outline"]').filter({ has: page.locator("summary").filter({ hasText: /^Outline$/ }) });
    if (!(await textOutline.evaluate((element) => element.open))) await textOutline.locator("summary").click();
    await textOutline.getByLabel("Enable outline", { exact: true }).check();
    await textOutline.getByLabel("Outline color", { exact: true }).fill("#ff0000");
    await setRange(page, textOutline.locator("#stroke-width"), 3);
    await expect(textOutline.locator("#stroke-width")).toHaveValue("3");
    const textOutlineLayer = page.locator(".canvas-control-object.is-selected .canvas-text-outline");
    await expect.poll(() => getComputedStyleValue(textOutlineLayer, "text-shadow")).not.toBe("none");
    await page.locator(".properties-docker").getByRole("tab", { name: "effects", exact: true }).click();
    await page.screenshot({ path: "test-evidence/effects-phase-4c/text-shadow-glow.png" });
  });

  test("image Effects Docker applies outline and outer shadow filters", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop image effects test.");
    test.setTimeout(90000);
    await openEditor(page);
    const imagePng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=", "base64");
    const imageInput = page.locator('input[type="file"][accept="image/*"]').first();
    await imageInput.setInputFiles({ name: "effect-test.png", mimeType: "image/png", buffer: imagePng });
    const imageControl = page.locator('.canvas-control-object[data-object-id^="image-"]').last();
    await expect(imageControl).toBeVisible();
    await page.locator(".properties-docker").getByRole("tab", { name: "effects", exact: true }).click();
    const imageEffects = page.locator('[data-docker-section="effects"].image-effects-section');
    await imageEffects.locator("summary").click();
    await imageEffects.getByLabel("Enable outline", { exact: true }).check();
    await imageEffects.getByLabel("Enable outer shadow", { exact: true }).check();
    const imageArt = page.locator(`.canvas-art-object[data-object-id="${await imageControl.getAttribute("data-object-id")}"]`);
    await expect(imageArt.locator("feMorphology")).toHaveCount(1);
    await expect(imageArt.locator("feGaussianBlur")).toHaveCount(1);
    await page.screenshot({ path: "test-evidence/effects-phase-4c/image-outline-shadow.png" });
  });

  test("PNG, JPG, and PDF export through the actual export dialog", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop download verification.");
    test.setTimeout(120000);
    await fs.mkdir("test-evidence/effects-phase-4c", { recursive: true });
    await openEditor(page);
    await drawShape(page, "Rectangle tool", 0.3, 0.28);
    const section = await shapeSettings(page);
    await section.getByLabel("Fill enabled", { exact: true }).check();
    await section.getByLabel("Stroke enabled", { exact: true }).check();
    await section.getByLabel("Effects stroke enabled", { exact: true }).check();
    await section.getByLabel("Stroke color", { exact: true }).fill("#ff0000");
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    await setRange(page, section.locator("#custom-stroke-width"), 4);
    await setRange(page, section.locator("#effect-stroke-width"), 6);
    await page.screenshot({ path: testInfo.outputPath("export-source-artwork.png") });

    await page.locator('.editor-command-bar button[title="Export poster"]').click();
    await expect(page.getByRole("dialog", { name: "Export poster" })).toBeVisible();
    const pngPath = testInfo.outputPath("effects-poster.png");
    const png = await downloadFormat(page, "png", pngPath);
    expect(png.length).toBeGreaterThan(500);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const pngDimensions = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
    expect(pngDimensions.width).toBeGreaterThan(100);
    expect(pngDimensions.height).toBeGreaterThan(100);
    const pngPixels = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let red = 0;
      let blue = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] > 150 && pixels[index + 1] < 100 && pixels[index + 2] < 100 && pixels[index + 3] > 0) red += 1;
        if (pixels[index + 2] > 150 && pixels[index] < 100 && pixels[index + 1] < 100 && pixels[index + 3] > 0) blue += 1;
      }
      return { width: image.width, height: image.height, red, blue };
    }, png.toString("base64"));
    expect(pngPixels.width).toBe(pngDimensions.width);
    expect(pngPixels.height).toBe(pngDimensions.height);
    expect(pngPixels.red).toBeGreaterThan(0);
    expect(pngPixels.blue).toBeGreaterThan(0);
    await page.getByRole("dialog", { name: "Export poster" }).getByRole("button", { name: "Close export settings" }).click();

    await page.locator('.editor-command-bar button[title="Export poster"]').click();
    const jpg = await downloadFormat(page, "jpg", testInfo.outputPath("effects-poster.jpg"));
    expect(jpg.length).toBeGreaterThan(500);
    expect(jpg[0]).toBe(0xff);
    expect(jpg[1]).toBe(0xd8);
    expect(jpg[jpg.length - 2]).toBe(0xff);
    expect(jpg[jpg.length - 1]).toBe(0xd9);
    const jpgDimensions = jpegDimensions(jpg);
    expect(jpgDimensions.width).toBe(pngDimensions.width);
    expect(jpgDimensions.height).toBe(pngDimensions.height);
    const jpgPixels = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/jpeg;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let red = 0;
      let blue = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] > 120 && pixels[index + 1] < 120 && pixels[index + 2] < 120) red += 1;
        if (pixels[index + 2] > 120 && pixels[index] < 120 && pixels[index + 1] < 120) blue += 1;
      }
      return { width: image.width, height: image.height, red, blue };
    }, jpg.toString("base64"));
    expect(jpgPixels.width).toBe(jpgDimensions.width);
    expect(jpgPixels.height).toBe(jpgDimensions.height);
    expect(jpgPixels.red).toBeGreaterThan(0);
    expect(jpgPixels.blue).toBeGreaterThan(0);
    await page.getByRole("dialog", { name: "Export poster" }).getByRole("button", { name: "Close export settings" }).click();

    const projectMenu = page.locator("#editor-menu-project");
    if (!(await projectMenu.evaluate((element) => element.open))) await projectMenu.locator("summary").click();
    await projectMenu.getByRole("button", { name: "Export PDF", exact: true }).click();
    const pdf = await downloadFormat(page, "pdf", testInfo.outputPath("effects-poster.pdf"));
    expect(pdf.length).toBeGreaterThan(500);
    const pdfText = pdf.toString("latin1");
    expect(pdfText.startsWith("%PDF-")).toBe(true);
    expect(pdfText).toContain("/Type /Page");
    expect(pdfText).toContain("/Subtype /Image");
    expect(pdfText.endsWith("%%EOF\n")).toBe(true);
    const startXref = Number(pdfText.match(/startxref\s+(\d+)/)?.[1]);
    expect(pdf.subarray(startXref, startXref + 4).toString("latin1")).toBe("xref");
    const mediaBox = pdfText.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
    expect(mediaBox).not.toBeNull();
    expect(Math.abs(Number(mediaBox[1]) - pngDimensions.width * 72 / 300)).toBeLessThan(1);
    expect(Math.abs(Number(mediaBox[2]) - pngDimensions.height * 72 / 300)).toBeLessThan(1);
  });

  test("custom vector SVG download keeps native outline and effect stroke separate", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop SVG download verification.");
    test.setTimeout(90000);
    await fs.mkdir("test-evidence/effects-phase-4c", { recursive: true });
    await openEditor(page);
    const sourceSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10 H90 V90 H10 Z" fill="#d5ad62" stroke="#ff0000" stroke-width="3"/></svg>';
    await page.locator('input[type="file"][accept=".svg,image/svg+xml"]').setInputFiles({ name: "effect-stroke-test.svg", mimeType: "image/svg+xml", buffer: Buffer.from(sourceSvg) });
    const shape = page.locator(".canvas-control-object").last();
    await expect(shape).toBeVisible();
    await shape.click();
    const objectId = await shape.getAttribute("data-object-id");
    const art = page.locator(`.canvas-art-object[data-object-id="${objectId}"] .canvas-custom-vector`);
    const section = await shapeSettings(page);
    const effect = section.getByLabel("Effects stroke enabled", { exact: true });
    if (!(await effect.isChecked())) await effect.check();
    await section.getByLabel("Effects stroke color", { exact: true }).fill("#0000ff");
    await setRange(page, section.locator("#effect-stroke-width"), 5);
    await setRange(page, section.locator("#effect-stroke-opacity"), 60);
    await expect(art.locator("path")).toHaveCount(2);
    await expect(art.locator('path[fill="none"][stroke="#0000ff"]')).toHaveCount(1);
    await page.screenshot({ path: "test-evidence/effects-phase-4c/custom-vector-both-strokes.png" });

    const vectorMenu = page.locator("#editor-menu-vector");
    if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
    const downloadPromise = page.waitForEvent("download");
    await vectorMenu.getByRole("button", { name: "Export selected vector as editable SVG", exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.svg$/i);
    const outputPath = testInfo.outputPath("custom-vector-effects.svg");
    await download.saveAs(outputPath);
    const svgText = await fs.readFile(outputPath, "utf8");
    const escapedObjectId = objectId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const nativePath = svgText.match(new RegExp(`<path data-object-id="${escapedObjectId}"[^>]*\\/>`));
    const effectPath = svgText.match(new RegExp(`<path data-object-id="${escapedObjectId}-effect-stroke"[^>]*\\/>`));
    expect(nativePath).not.toBeNull();
    expect(nativePath[0]).toContain('stroke="#ff0000"');
    expect(nativePath[0]).toContain('fill-opacity="1"');
    expect(nativePath[0]).toContain('stroke-opacity="1"');
    expect(nativePath[0]).toContain('stroke-width="3"');
    expect(effectPath).not.toBeNull();
    expect(effectPath[0]).toContain('fill="none"');
    expect(effectPath[0]).toContain('stroke="#0000ff"');
    expect(effectPath[0]).toContain('stroke-opacity="0.6"');
    expect(effectPath[0]).toContain('stroke-width="5"');
    expect(svgText.indexOf(effectPath[0])).toBeLessThan(svgText.indexOf(nativePath[0]));
    const parseResult = await page.evaluate((text) => new DOMParser().parseFromString(text, "image/svg+xml").querySelector("parsererror")?.textContent ?? null, svgText);
    expect(parseResult).toBeNull();
    expect(svgText.match(/<svg\b/g)).toHaveLength(1);
    await fs.copyFile(outputPath, "test-evidence/effects-phase-4c/custom-vector-effects.svg");
  });

  test("Docker tabs remain available and Ctrl+Shift+D hides and restores the Docker", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop Docker regression.");
    await openEditor(page);
    const docker = page.locator(".properties-docker");
    const stage = page.locator(".editor-stage");
    const panel = page.locator(".properties-panel");
    const before = await stage.boundingBox();
    await expect(docker).toBeVisible();
    for (const tab of ["properties", "text", "contour", "envelope", "blend", "effects", "fill", "outline", "image", "layers"]) {
      const tabButton = docker.getByRole("tab", { name: tab, exact: true });
      await expect(tabButton).toBeVisible();
      await tabButton.click();
      await expect(tabButton).toHaveAttribute("aria-selected", "true");
      await expect(panel).toHaveAttribute("data-docker-tab", tab);
    }
    await page.screenshot({ path: "test-evidence/effects-phase-4c/docker-visible.png" });
    await page.keyboard.press("Control+Shift+D");
    await expect(page.locator(".editor-workspace")).toHaveClass(/is-docker-hidden/);
    await expect(docker).toBeHidden();
    expect((await stage.boundingBox()).width).toBeGreaterThan(before.width + 200);
    await page.screenshot({ path: "test-evidence/effects-phase-4c/docker-hidden.png" });
    await page.keyboard.press("Control+Shift+D");
    await expect(docker).toBeVisible();
    expect((await stage.boundingBox()).width).toBeLessThan(before.width + 50);
    await docker.getByRole("button", { name: "Close Docker" }).click();
    await expect(docker).toBeHidden();
    await page.getByRole("button", { name: "Show Docker" }).click();
    await expect(docker).toBeVisible();
  });

  test("Effect Stroke undo/redo, QPM save/open, copy/paste, and duplicate preserve both strokes", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop QPM persistence verification.");
    test.setTimeout(90000);
    await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined }));
    await openEditor(page);
    const shape = await drawShape(page, "Rectangle tool", 0.28, 0.28);
    let section = await shapeSettings(page);
    await section.getByLabel("Fill enabled", { exact: true }).check();
    const native = section.getByLabel("Stroke enabled", { exact: true });
    const effect = section.getByLabel("Effects stroke enabled", { exact: true });
    await native.check();
    await section.getByLabel("Stroke color", { exact: true }).fill("#ff0000");
    await setRange(page, section.locator("#custom-stroke-width"), 3);
    await effect.check();
    const editBar = page.locator(".editor-command-bar");
    await editBar.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(effect).not.toBeChecked();
    await editBar.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(effect).toBeChecked();
    const effectColor = section.getByLabel("Effects stroke color", { exact: true });
    await effectColor.click();
    await effectColor.fill("#0000ff");
    const art = page.locator(`.canvas-art-object[data-object-id="${await shape.getAttribute("data-object-id")}"] .canvas-vector-shape`);
    await editBar.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(effectColor).toHaveValue("#17352c");
    await editBar.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(effectColor).toHaveValue("#0000ff");

    await captureEffectUndoState(page, "before width change");
    await setRange(page, section.locator("#effect-stroke-width"), 5);
    await captureEffectUndoState(page, "after width change");
    await captureEffectUndoState(page, "before undo");
    await editBar.getByRole("button", { name: "Undo", exact: true }).focus();
    await page.keyboard.press("Control+z", { timeout: 3000 });
    await captureEffectUndoState(page, "after undo");
    await page.screenshot({ path: testInfo.outputPath("effect-width-after-undo.png") });
    await captureEffectUndoState(page, "assertion checkpoint");
    await expect(page.locator("#effect-stroke-width")).toHaveValue("2");
    await editBar.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(page.locator("#effect-stroke-width")).toHaveValue("5");

    const effectOpacity = page.locator("#effect-stroke-opacity");
    await expect(effectOpacity).toHaveValue("100");
    await effectOpacity.click();
    const clickedOpacity = Number(await effectOpacity.inputValue());
    expect(Number.isFinite(clickedOpacity), "opacity slider click should produce a numeric range value").toBe(true);
    const opacitySteps = 65 - clickedOpacity;
    for (let index = 0; index < Math.abs(opacitySteps); index += 1) {
      await effectOpacity.press(opacitySteps > 0 ? "ArrowRight" : "ArrowLeft", { timeout: 3000 });
    }
    await expect(effectOpacity).toHaveValue("65");
    const undoButton = page.getByRole("button", { name: "Undo", exact: true }).filter({ visible: true }).first();
    await expect(undoButton).toBeEnabled();
    await undoButton.focus();
    await page.keyboard.press("Control+z");
    await expect(page.locator("#effect-stroke-opacity")).toHaveValue("100");
    await page.keyboard.press("Control+Shift+z");
    await expect(page.locator("#effect-stroke-opacity")).toHaveValue("65");
    await expect(art.locator('rect[stroke="#ff0000"]')).toHaveCount(1);
    await expect(art.locator('rect[stroke="#0000ff"]')).toHaveCount(1);

    const savePromise = page.waitForEvent("download");
    await editBar.locator('button[title="Save project file"]').click();
    const saveDownload = await savePromise;
    const qpmPath = testInfo.outputPath("effects-persistence.qpm");
    await saveDownload.saveAs(qpmPath);
    const savedFile = JSON.parse(await fs.readFile(qpmPath, "utf8"));
    const project = savedFile.format === "qadri-poster-maker-project" ? savedFile.project : savedFile;
    const savedObjectId = await shape.getAttribute("data-object-id");
    const savedObject = project.objects.find((item) => item.id === savedObjectId);
    expect(savedObject).toMatchObject({
      strokeEnabled: true,
      strokeColor: "#ff0000",
      strokeWidth: 3,
      effectStrokeEnabled: true,
      effectStrokeColor: "#0000ff",
      effectStrokeWidth: 5,
      effectStrokeOpacity: 65,
    });
    await fs.copyFile(qpmPath, "test-evidence/effects-phase-4c/effects-persistence.qpm");

    await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles(qpmPath);
    const openedControl = page.locator(`.canvas-control-object[data-object-id="${savedObject.id}"]`);
    await expect(openedControl).toBeVisible();
    await openedControl.click();
    section = await shapeSettings(page);
    await expect(section.getByLabel("Stroke enabled", { exact: true })).toBeChecked();
    await expect(section.getByLabel("Effects stroke enabled", { exact: true })).toBeChecked();
    await expect(section.getByLabel("Effects stroke color", { exact: true })).toHaveValue("#0000ff");
    await expect(section.locator("#effect-stroke-width")).toHaveValue("5");
    await expect(section.locator("#effect-stroke-opacity")).toHaveValue("65");

    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    const shapes = page.locator(".canvas-art-object[data-object-id]");
    await expect(shapes).toHaveCount(2);
    await expect(shapes.last().locator(".canvas-vector-shape rect")).toHaveCount(2);
    await expect(shapes.last().locator('.canvas-vector-shape rect[stroke="#ff0000"]')).toHaveCount(1);
    await expect(shapes.last().locator('.canvas-vector-shape rect[stroke="#0000ff"]')).toHaveCount(1);

    section = await shapeSettings(page);
    await section.getByRole("button", { name: "Duplicate", exact: true }).click();
    await expect(shapes).toHaveCount(3);
    await expect(shapes.last().locator(".canvas-vector-shape rect")).toHaveCount(2);
    await page.screenshot({ path: "test-evidence/effects-phase-4c/qpm-copy-duplicate.png" });
  });
});

async function getComputedStyleValue(locator, property) {
  return locator.evaluate((element, cssProperty) => getComputedStyle(element).getPropertyValue(cssProperty), property);
}
