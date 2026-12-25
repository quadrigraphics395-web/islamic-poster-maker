import { expect, test } from "@playwright/test";

const MENU_IDS = {
  File: "editor-menu-project",
  Edit: "editor-menu-edit",
  View: "editor-menu-more",
  Object: "editor-menu-add",
  Arrange: "editor-menu-arrange",
  Vector: "editor-menu-vector",
  Text: "editor-menu-text",
  Effects: "editor-menu-effects",
  Help: "editor-menu-help",
};

const MOBILE_MENUS = [
  ["File", "editor-menu-project"],
  ["Object", "editor-menu-add"],
  ["Edit", "editor-menu-edit"],
  ["Arrange", "editor-menu-arrange"],
  ["Vector", "editor-menu-vector"],
  ["View", "editor-menu-more"],
];

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) {
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
  }
  await expect(page.locator(".poster-canvas")).toBeVisible();
}

async function drawRectangle(page, x1 = 0.2, y1 = 0.25, x2 = 0.6, y2 = 0.7) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  const toClient = (x, y) => ({ x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y });
  const a = toClient(x1, y1);
  const b = toClient(x2, y2);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
  await page.waitForTimeout(150);
}

async function auditPanel(page, id) {
  return page.locator("#" + id).evaluate((el) => {
    const panel = el.querySelector(":scope > .editor-menu-panel");
    if (!panel) return { open: false, visible: false, inViewport: false, position: "none", firstEnabled: null, cover: "no-panel" };
    const box = panel.getBoundingClientRect();
    const style = getComputedStyle(panel);
    const first = panel.querySelector("button:not(:disabled)");
    const firstBox = first ? first.getBoundingClientRect() : null;
    let cover = "none";
    if (firstBox) {
      const hit = document.elementFromPoint(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2);
      cover = hit ? (hit.closest(".editor-menu-panel") === panel ? "ok" : `COVERED:${hit.tagName}.${String(hit.className).slice(0, 40)}`) : "none";
    }
    return {
      open: el.hasAttribute("open"),
      visible: style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0.99,
      inViewport: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
      position: style.position,
      firstEnabled: first ? (first.textContent || "").trim().slice(0, 30) : null,
      cover,
      rect: {
        left: Math.round(box.left),
        top: Math.round(box.top),
        right: Math.round(box.right),
        bottom: Math.round(box.bottom),
        width: Math.round(box.width),
        height: Math.round(box.height),
      },
    };
  });
}

async function readObjects(page) {
  return page.locator(".canvas-control-object[data-object-id]").evaluateAll((elements) => elements
    .map((el) => ({
      id: el.dataset.objectId,
      left: Number.parseFloat(el.style.left),
      top: Number.parseFloat(el.style.top),
      width: Number.parseFloat(el.style.width),
      height: Number.parseFloat(el.style.height),
    })));
}

async function objectCount(page) {
  return page.locator(".canvas-control-object[data-object-id]").count();
}

test.describe("menu responsiveness across desktop widths and mobile", () => {
  test("desktop: every menu fits the viewport with an enabled command at 800-1440px", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-edge", "Desktop layout matrix.");
    test.setTimeout(90000);
    await openEditor(page);
    await drawRectangle(page);

    const sizes = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 900, height: 700 },
      { width: 800, height: 600 },
    ];
    for (const size of sizes) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
      await page.setViewportSize(size);
      await page.waitForTimeout(200);
      for (const [label, id] of Object.entries(MENU_IDS)) {
        const summary = page.locator(`#${id} > summary`);
        if (!(await summary.isVisible().catch(() => false))) continue;
        const menu = page.locator(`#${id}`);
        if (!(await menu.evaluate((el) => el.open))) await summary.click();
        await page.waitForTimeout(120);
        const audit = await auditPanel(page, id);
        expect(audit.open, `${label} at ${size.width}x${size.height}: open`).toBe(true);
        expect(audit.visible, `${label} at ${size.width}x${size.height}: visible`).toBe(true);
        expect(audit.inViewport, `${label} at ${size.width}x${size.height}: in viewport`).toBe(true);
        expect(audit.cover, `${label} at ${size.width}x${size.height}: first command uncovered`).toBe("ok");
        expect(audit.firstEnabled, `${label} at ${size.width}x${size.height}: enabled command`).toBeTruthy();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(60);
      }
    }
  });

  test("menus: switching, outside click and Escape close menus; commands work with a selection", async ({ page }, testInfo) => {
    await openEditor(page);
    await drawRectangle(page);

    await page.locator("#editor-menu-edit > summary").click();
    await page.locator("#editor-menu-edit").getByRole("button", { name: "Deselect All" }).click();
    await expect(page.locator(".canvas-object.is-selected, .canvas-control-object.is-selected")).toHaveCount(0);

    await drawRectangle(page, 0.3, 0.3, 0.7, 0.8);
    await page.locator("#editor-menu-arrange > summary").click();
    await page.locator("#editor-menu-arrange").getByRole("button", { name: "Align Left", exact: true }).click();
    await page.waitForTimeout(250);
    const objects = await readObjects(page);
    const rect = objects.at(-1);
    expect(rect).toBeDefined();
    expect(Math.abs(rect.left - rect.width / 2)).toBeLessThanOrEqual(2);

    await page.locator("#editor-menu-edit > summary").click();
    await expect(page.locator("#editor-menu-edit")).toHaveAttribute("open", "");
    await page.locator("#editor-menu-arrange > summary").click();
    await expect(page.locator("#editor-menu-edit")).not.toHaveAttribute("open", "");
    await expect(page.locator("#editor-menu-arrange")).toHaveAttribute("open", "");

    const arrangeMenu = page.locator("#editor-menu-arrange");
    if (await arrangeMenu.evaluate((el) => el.open)) await arrangeMenu.locator("> summary").click();
    await expect(arrangeMenu).not.toHaveAttribute("open", "");

    await page.locator("#editor-menu-project > summary").click();
    await expect(page.locator("#editor-menu-project")).toHaveAttribute("open", "");
    const outside = testInfo.project.name === "mobile-edge-emulated" ? { x: 8, y: 700 } : { x: 200, y: 400 };
    await page.mouse.click(outside.x, outside.y);
    await expect(page.locator("#editor-menu-project")).not.toHaveAttribute("open", "");

    await page.locator("#editor-menu-project > summary").click();
    await expect(page.locator("#editor-menu-project")).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(page.locator("#editor-menu-project")).not.toHaveAttribute("open", "");
  });

  test("mobile: six menus open fixed in the viewport with an uncovered enabled command", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile menu layout.");
    await openEditor(page);
    await drawRectangle(page);

    for (const [label, id] of MOBILE_MENUS) {
      const menu = page.locator(`#${id}`);
      await expect(menu.locator("> summary"), `${label} summary visible`).toBeVisible();
      if (!(await menu.evaluate((el) => el.open))) await menu.locator("> summary").click();
      await page.waitForTimeout(150);
      const audit = await auditPanel(page, id);
      expect(audit.open, `${label}: open`).toBe(true);
      expect(audit.visible, `${label}: visible`).toBe(true);
      expect(audit.inViewport, `${label}: in viewport`).toBe(true);
      expect(audit.position, `${label}: fixed popover`).toBe("fixed");
      expect(audit.cover, `${label}: first command uncovered`).toBe("ok");
      expect(audit.firstEnabled, `${label}: enabled command`).toBeTruthy();
      await menu.locator("> summary").click();
      await page.waitForTimeout(100);
    }
  });

  test("mobile: desktop-only menus stay out of the bar and Edit/Arrange/Object commands work", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-edge-emulated", "Mobile menu layout.");
    await openEditor(page);
    for (const id of ["editor-menu-text", "editor-menu-effects", "editor-menu-help"]) {
      await expect(page.locator(`#${id} > summary`), `${id} summary hidden on mobile`).toBeHidden();
    }

    await drawRectangle(page);
    await page.locator("#editor-menu-edit > summary").click();
    await page.locator("#editor-menu-edit").getByRole("button", { name: "Deselect All" }).click();
    await expect(page.locator(".canvas-object.is-selected, .canvas-control-object.is-selected")).toHaveCount(0);

    await drawRectangle(page, 0.3, 0.3, 0.7, 0.8);
    await page.locator("#editor-menu-arrange > summary").click();
    const grid = page.locator("#editor-menu-arrange .arrange-arrow-grid");
    await expect(grid).toBeVisible();
    await grid.getByRole("button", { name: "Align left" }).click();
    await page.waitForTimeout(250);
    const aligned = (await readObjects(page)).at(-1);
    expect(aligned).toBeDefined();
    expect(Math.abs(aligned.left - aligned.width / 2)).toBeLessThanOrEqual(2);

    const before = await objectCount(page);
    await page.locator("#editor-menu-add > summary").click();
    await page.locator("#editor-menu-add").getByRole("button", { name: "Duplicate Selected" }).click();
    await page.waitForTimeout(250);
    expect(await objectCount(page)).toBe(before + 1);
  });
});