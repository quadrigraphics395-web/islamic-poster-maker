import { expect, test } from "@playwright/test";

async function openEditor(page) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  await expect(page.locator(".poster-canvas")).toBeVisible();
  const pageSetup = page.getByRole("dialog", { name: "Page Setup" });
  if (await pageSetup.isVisible()) await pageSetup.getByRole("button", { name: "Close Page Setup" }).click();
}

async function drawRectangle(page) {
  await page.getByRole("button", { name: "Rectangle tool" }).click();
  const canvas = await page.locator(".poster-canvas").boundingBox();
  await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.6, canvas.y + canvas.height * 0.6);
  await page.mouse.up();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  const shape = page.locator('.canvas-control-object[data-object-id^="shape-"]').last();
  await expect(shape).toBeVisible();
  await shape.click();
  return shape;
}

test("desktop Docker sections stay open and selected shape controls update the object", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop Docker behavior.");
  await openEditor(page);
  const shape = await drawRectangle(page);
  const docker = page.locator(".properties-docker");
  const sections = docker.locator('.properties-panel[data-docker-tab="properties"] > details.text-section:visible');

  await expect(page.getByRole("tab", { name: "properties" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("spinbutton", { name: "Docker object X position" })).toBeVisible();
  await expect(page.locator("#object-opacity")).toBeVisible();
  await expect(page.locator("#object-rotation")).toBeVisible();
  await expect(page.locator("#custom-stroke-width")).toBeVisible();
  expect(await sections.evaluateAll((elements) => elements.every((element) => element.open))).toBe(true);

  const sectionSummary = sections.first().locator("summary");
  await expect.poll(() => sectionSummary.evaluate((element) => getComputedStyle(element, "::after").display)).toBe("none");
  await sectionSummary.click();
  await expect(sections.first()).toHaveAttribute("open", "");

  const opacitySlider = page.locator("#object-opacity");
  await opacitySlider.evaluate((input) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setValue.call(input, "42");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(opacitySlider).toHaveValue("42");
  const opacityValue = 42;
  const objectId = await shape.getAttribute("data-object-id");
  const art = page.locator(`.canvas-art-object[data-object-id="${objectId}"] .canvas-object-content`);
  await expect.poll(() => art.evaluate((element) => Number(element.style.opacity))).toBe(opacityValue / 100);

  const rotationInput = page.getByRole("spinbutton", { name: "Selected object rotation" });
  await rotationInput.fill("25");
  await expect.poll(() => page.locator(`.canvas-control-object[data-object-id="${objectId}"]`).getAttribute("style")).toContain("rotate(25deg)");
});

test("Add Page stays beside the tabs and pages retain independent artwork", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop page strip behavior.");
  await openEditor(page);
  await drawRectangle(page);

  const pageStrip = page.getByRole("navigation", { name: "Document pages" });
  const addPage = pageStrip.getByRole("button", { name: "Add Page" });
  const addPrecedesTabs = await pageStrip.evaluate((nav) => {
    const add = nav.querySelector(".page-tab-add");
    const tabs = nav.querySelector(".page-tabs-list");
    return Boolean(add && tabs && (add.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(addPrecedesTabs).toBe(true);
  await expect(addPage).toBeVisible();
  await addPage.click();
  await expect(pageStrip.getByRole("tab", { name: "Page 2" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('.canvas-art-object[data-object-id^="shape-"]')).toHaveCount(0);
  await pageStrip.getByRole("tab", { name: "Page 1" }).click();
  await expect(page.locator('.canvas-art-object[data-object-id^="shape-"]')).toHaveCount(1);
});

test("desktop command toolbar uses labeled icon tooltips and compact Page Setup", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Desktop toolbar behavior.");
  await openEditor(page);

  const commands = page.locator(".editor-command-actions .editor-command-item > button");
  const commandMetadata = await commands.evaluateAll((buttons) => buttons.map((button) => ({
    label: button.getAttribute("aria-label"),
    tooltip: button.getAttribute("data-tooltip"),
    labelVisible: Boolean(button.parentElement.querySelector(".command-label") && getComputedStyle(button.parentElement.querySelector(".command-label")).display !== "none"),
  })));
  expect(commandMetadata.length).toBeGreaterThan(10);
  for (const command of commandMetadata) {
    expect(command.label).toBeTruthy();
    expect(command.tooltip).toBeTruthy();
    expect(command.labelVisible).toBe(false);
  }

  const newDocument = page.getByRole("button", { name: "New document" });
  await newDocument.hover();
  await expect.poll(() => newDocument.evaluate((element) => getComputedStyle(element, "::after").visibility)).toBe("visible");
  await page.mouse.move(5, 5);
  await expect.poll(() => newDocument.evaluate((element) => getComputedStyle(element, "::after").visibility)).toBe("hidden");

  await page.locator("#command-page-setup").focus();
  await expect.poll(() => page.locator("#command-page-setup").evaluate((element) => getComputedStyle(element, "::after").visibility)).toBe("visible");
  await page.locator("#command-page-setup").click();
  const dialog = page.getByRole("dialog", { name: "Page Setup" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#mobile-canvas-size")).toBeVisible();
  await expect(dialog.locator("#page-orientation")).toBeVisible();
  await expect(dialog.locator("#mobile-canvas-unit")).toBeVisible();
  await expect(dialog.locator("#mobile-print-dpi")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close Page Setup" })).toBeVisible();
});
