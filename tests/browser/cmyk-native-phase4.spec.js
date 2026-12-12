import { test, expect } from "@playwright/test";

const CMYK_PROFILE = process.env.QPM_TEST_CMYK_PROFILE;

test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) {
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
  }
  await expect(page.locator(".poster-canvas")).toBeVisible();
});

async function enableCmykWithProfile(page) {
  const dialog = page.getByRole("dialog", { name: "Page Setup" });
  if (!(await dialog.isVisible().catch(() => false))) {
    await page.locator(".page-setup-action").click();
  }
  await expect(dialog).toBeVisible();
  const mode = dialog.locator("#document-color-mode");
  if ((await mode.inputValue().catch(() => "rgb")) !== "cmyk") {
    await mode.selectOption("cmyk");
    await page.locator('input[type="file"][aria-label="Import CMYK ICC profile"]').setInputFiles(CMYK_PROFILE);
  }
  // Tolerate a one-time Vite dep-optimization reload on first worker load in dev.
  await expect.poll(async () => {
    if (!(await dialog.isVisible().catch(() => false))) {
      await page.locator(".page-setup-action").click().catch(() => {});
    }
    return dialog.locator(".page-setup-color-status").textContent().catch(() => "");
  }, { timeout: 30000 }).toContain("ICC soft proof ready");
  await dialog.getByRole("button", { name: "Close Page Setup" }).click();
}

async function addSelectedRectangle(page) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = page.locator(".poster-canvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.24, bounds.y + bounds.height * 0.24);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.42, bounds.y + bounds.height * 0.4, { steps: 4 });
  await page.mouse.up();
  const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(shape).toBeVisible();
  await page.getByRole("button", { name: "Pick / Selection tool", exact: true }).click();
  await shape.click();
  return shape;
}

async function openSection(page, section) {
  const details = page.locator(`details[data-docker-section="${section}"]:visible`).first();
  await expect(details).toBeVisible();
  if (!(await details.evaluate((element) => element.open))) await details.locator("summary").click();
  return details;
}

async function setNativeCmyk(page, field, values) {
  for (const [channel, value] of Object.entries(values)) {
    const input = page.getByLabel(`Native CMYK ${channel} for ${field}`);
    try {
      await input.fill(String(value), { timeout: 3000 });
    } catch {
      await input.evaluate((element, nextValue) => {
        element.scrollIntoView({ block: "center" });
        element.focus();
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(element, nextValue);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
        element.blur();
      }, String(value));
    }
  }
}

async function nativeValues(page, field) {
  const values = {};
  for (const channel of ["C", "M", "Y", "K"]) {
    values[channel] = await page.getByLabel(`Native CMYK ${channel} for ${field}`).inputValue();
  }
  return values;
}

test("RGB documents do not show native CMYK fields", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop docker workflow test.");
  await addSelectedRectangle(page);
  await openSection(page, "shape");
  await expect(page.getByRole("button", { name: "Assign CMYK values" })).toHaveCount(0);
});

test("shape fill native CMYK: assign, edit, ICC display, undo/redo, reload persistence", async ({ page }, testInfo) => {
  test.setTimeout(90000);
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop docker workflow test.");
  test.skip(!CMYK_PROFILE, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run this test.");
  await enableCmykWithProfile(page);
  const shape = await addSelectedRectangle(page);
  await openSection(page, "shape");
  await page.getByLabel("Fill enabled", { exact: true }).check();

  await page.getByRole("button", { name: "Assign CMYK values" }).first().click();
  await expect(page.getByLabel("Native CMYK C for color")).toBeVisible();
  await setNativeCmyk(page, "color", { C: 0, M: 100, Y: 0, K: 0 });
  await expect(page.locator(".native-cmyk-fields").first()).toContainText("HEX preview #ff00ff");

  await expect.poll(async () => shape.evaluate((root) => {
    const fills = [...root.querySelectorAll("rect, path, circle, polygon")].map((node) => node.getAttribute("fill") || "").filter((fill) => /^#[0-9a-f]{6}$/i.test(fill));
    return fills.find((fill) => fill.toLowerCase() !== "#ff00ff")?.toLowerCase() ?? "";
  }), { timeout: 10000 }).toMatch(/^#[0-9a-f]{6}$/);

  await page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 8; i++) {
    if (await page.getByRole("button", { name: "Assign CMYK values" }).first().isVisible().catch(() => false)) break;
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(250);
  }
  await expect(page.getByRole("button", { name: "Assign CMYK values" }).first()).toBeVisible();

  for (let i = 0; i < 8; i++) {
    if (await page.getByLabel("Native CMYK M for color").isVisible().catch(() => false)) break;
    await page.keyboard.press("Control+Shift+z");
    await page.waitForTimeout(250);
  }
  await expect.poll(() => nativeValues(page, "color")).toEqual({ C: "0", M: "100", Y: "0", K: "0" });

  await page.reload();
  await expect(page.locator(".editor-page")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible().catch(() => false)) {
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
  }
  const restoredShape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(restoredShape).toBeVisible();
  await restoredShape.click();
  await openSection(page, "shape");
  await expect.poll(() => nativeValues(page, "color")).toEqual({ C: "0", M: "100", Y: "0", K: "0" });
});

test("text fill and outline native CMYK assignment", async ({ page }, testInfo) => {
  test.setTimeout(90000);
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop docker workflow test.");
  test.skip(!CMYK_PROFILE, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run this test.");
  await enableCmykWithProfile(page);

  const menu = page.locator("#editor-menu-add");
  if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
  await menu.getByRole("button", { name: "Add Text", exact: true }).click();
  const textTab = page.getByRole("tab", { name: "text" });
  if (await textTab.isVisible().catch(() => false) && (await textTab.getAttribute("aria-selected")) !== "true") await textTab.click();
  const textAccordion = page.locator(".properties-panel details.text-section").filter({
    has: page.locator("summary").filter({ hasText: /^Text$/ }),
  });
  if (!(await textAccordion.evaluate((element) => element.open))) await textAccordion.locator("summary").click();
  await page.locator("#poster-text").fill("Qadri");
  await page.getByRole("tab", { name: "fill" }).click();

  await openSection(page, "fill");
  await page.getByRole("button", { name: "Assign CMYK values" }).first().click();
  await setNativeCmyk(page, "color", { C: 0, M: 0, Y: 0, K: 100 });
  await expect(page.locator('[data-docker-section="fill"] .native-cmyk-fields').first()).toContainText("HEX preview #000000");

  await page.getByRole("tab", { name: "outline" }).click();
  await openSection(page, "outline");
  await page.getByLabel("Enable outline", { exact: true }).check().catch(async () => {
    await page.locator('[data-docker-section="outline"] label.effect-toggle').first().click();
  });
  await openSection(page, "outline");
  await page.getByRole("button", { name: "Assign CMYK values" }).click();
  await setNativeCmyk(page, "strokeColor", { C: 100, M: 0, Y: 0, K: 0 });
  await expect(page.locator('[data-docker-section="outline"] .native-cmyk-fields').first()).toContainText("HEX preview #00ffff");
});
