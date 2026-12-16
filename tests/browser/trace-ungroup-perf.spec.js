import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE_QPM = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../test-evidence/effects-phase-4c/effects-persistence.qpm");

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

// Deterministic pseudo-random generator so measurements are reproducible.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Build a traced-image-like document: one group whose children mirror the
// shape produced by applyImageTrace (custom paths in 0-100 space, shared
// center/size, no svgPathData).
function traceProjectBuffer(count, nodesPerPath = 40) {
  const rand = seededRandom(20261216);
  const children = [];
  for (let i = 0; i < count; i += 1) {
    const cx = 6 + rand() * 88;
    const cy = 6 + rand() * 88;
    const rx = 2 + rand() * 5;
    const ry = 2 + rand() * 5;
    const nodes = [];
    for (let n = 0; n < nodesPerPath; n += 1) {
      const angle = (n / nodesPerPath) * Math.PI * 2;
      const jitter = 0.75 + rand() * 0.5;
      nodes.push({
        x: cx + Math.cos(angle) * rx * jitter,
        y: cy + Math.sin(angle) * ry * jitter,
        type: "smooth",
        in: { x: -rx * 0.4, y: 0 },
        out: { x: rx * 0.4, y: 0 },
      });
    }
    children.push({
      id: `trace-path-${i + 1}`,
      type: "shape",
      shape: "custom",
      paths: [{ nodes, closed: true }],
      fillRule: "evenodd",
      fillEnabled: true,
      color: ["#1a1a1a", "#8c2f2f", "#274e7d", "#2e6b34"][i % 4],
      fillOpacity: 100,
      strokeEnabled: false,
      strokeWidth: 1,
      x: 50,
      y: 50,
      width: 50,
      height: 50,
      rotation: 0,
      opacity: 100,
    });
  }
  const group = {
    id: "trace-group-1",
    type: "group",
    x: 50,
    y: 50,
    width: 50,
    height: 50,
    baseBounds: { x: 50, y: 50, width: 50, height: 50 },
    rotation: 0,
    pivotX: 50,
    pivotY: 50,
    skewX: 0,
    skewY: 0,
    flipHorizontal: false,
    flipVertical: false,
    children,
  };
  return { children, group };
}

async function loadTraceProject(page, count) {
  const template = JSON.parse(await fs.readFile(templatePath()), );
  const { group } = traceProjectBuffer(count);
  template.project.objects = [group];
  template.project.pages = [{ id: 1, name: "Page 1", objects: [group] }];
  template.project.guidelines = [];
  await page.locator('input[type="file"][accept=".qpm,.json,application/json"]').setInputFiles({
    name: `trace-${count}.qpm`,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(template)),
  });
  await expect(page.locator(".canvas-control-object[data-object-id^='trace-path-']")).toHaveCount(count, { timeout: 120000 });
}

function templatePath() {
  return TEMPLATE_QPM;
}

async function frameProbe(page, ms = 1000) {
  return page.evaluate((duration) => new Promise((resolve) => {
    let frames = 0;
    const start = performance.now();
    const tick = () => {
      frames += 1;
      if (performance.now() - start < duration) requestAnimationFrame(tick);
      else resolve({ frames, elapsedMs: performance.now() - start });
    };
    requestAnimationFrame(tick);
  }), ms);
}

async function measureZoomToggle(page) {
  const read = () => page.locator(".zoom-readout").textContent();
  const before = await read();
  const start = Date.now();
  await page.locator(".editor-command-bar button[aria-label='Zoom in']").click();
  await expect.poll(read).not.toBe(before);
  const zoomInMs = Date.now() - start;
  const mid = await read();
  const startOut = Date.now();
  await page.locator(".editor-command-bar button[aria-label='Zoom out']").click();
  await expect.poll(read).not.toBe(mid);
  return { zoomInMs, zoomOutMs: Date.now() - startOut, before, mid };
}

for (const count of [100, 500, 1000]) {
  test(`ungrouping ${count} traced paths stays responsive`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop performance coverage.");
    test.setTimeout(300000);
    await openEditor(page);
    await loadTraceProject(page, count);

    const groupedProbe = await frameProbe(page);
    console.log(`PERF grouped n=${count} fps=${(groupedProbe.frames / (groupedProbe.elapsedMs / 1000)).toFixed(1)}`);

    await page.locator("#canvas-layers").selectOption("trace-group-1");
    await expect(page.locator(".group-selection-outline")).toBeVisible({ timeout: 30000 });

    const start = Date.now();
    await page.keyboard.press("Control+u");
    await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(count, { timeout: 120000 });
    const ungroupMs = Date.now() - start;
    console.log(`PERF ungroup n=${count} ms=${ungroupMs}`);

    const ungroupedProbe = await frameProbe(page);
    const ungroupedFps = ungroupedProbe.frames / (ungroupedProbe.elapsedMs / 1000);
    console.log(`PERF ungrouped n=${count} fps=${ungroupedFps.toFixed(1)}`);

    const zoom = await measureZoomToggle(page);
    console.log(`PERF zoom n=${count} inMs=${zoom.zoomInMs} outMs=${zoom.zoomOutMs} ${zoom.before}->${zoom.mid}`);

    // Every path must remain individually selectable. All traced regions
    // share the same bounding box, so clicking selects whichever region is
    // topmost at that point; assert a single path ends up selected.
    const firstPath = page.locator(".canvas-control-object[data-object-id='trace-path-1']").first();
    const box = await firstPath.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".canvas-control-object.is-selected")).toHaveCount(1, { timeout: 30000 });
    await expect(page.locator(".canvas-control-object.is-selected")).toHaveAttribute("data-object-id", /^trace-path-\d+$/);

    // Undo/redo restore grouped/ungrouped states. Clicking to select also
    // records a history entry, so allow up to two undos to reach the
    // pre-ungroup (grouped) document.
    for (let attempt = 0; attempt < 2 && await page.locator(".group-selection-outline").count() === 0; attempt += 1) {
      await page.keyboard.press("Control+z");
      await page.waitForTimeout(400);
    }
    await expect(page.locator(".group-selection-outline")).toBeVisible({ timeout: 60000 });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await page.keyboard.press("Control+Shift+z");
      await page.waitForTimeout(400);
    }
    await expect(page.locator(".canvas-control-object[data-object-id^='trace-path-']")).toHaveCount(count, { timeout: 60000 });
    await expect(page.locator(".group-selection-outline")).toHaveCount(0);

    // Generous regression ceilings: the point is detecting order-of-magnitude
    // slowdowns, not enforcing tight timing on shared CI hardware.
    expect(ungroupMs).toBeLessThan(20000);
    expect(ungroupedFps).toBeGreaterThan(5);
  });
}
