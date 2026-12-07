import { expect, test } from "@playwright/test";

const imagePng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=", "base64");

test("desktop Docker isolates tabs and supports close, reopen, collapse, and expand", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-edge", "Docker workspace resizing is desktop only");
  await page.goto("/");
  await expect(page.locator(".poster-canvas")).toBeVisible();
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  if (await setup.isVisible()) await setup.getByRole("button", { name: "Close Page Setup" }).click();
  const docker = page.locator(".properties-docker");
  const panel = page.locator(".properties-panel");
  await expect(docker).toBeVisible();
  const addMenu = page.locator("#editor-menu-add");
  if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
  await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();

  for (const tab of ["properties", "text", "contour", "envelope", "blend", "effects", "fill", "outline", "image", "layers"]) {
    const tabButton = page.getByRole("tab", { name: tab });
    await tabButton.click();
    await expect(tabButton).toHaveAttribute("aria-selected", "true");
    await expect(panel).toHaveAttribute("data-docker-tab", tab);
    const contentSelector = {
      properties: '[data-docker-section="properties"]',
      text: '[data-docker-section="text"]',
      contour: ".docker-tool-settings",
      envelope: ".docker-tool-settings",
      blend: ".docker-tool-settings",
      effects: '[data-docker-section="effects"]',
      fill: '[data-docker-section="fill"]',
      outline: '[data-docker-section="outline"]',
      image: ".docker-tool-settings",
      layers: '[data-docker-section="layers"]',
    }[tab];
    await expect(panel.locator(contentSelector).first()).toBeVisible();
  }
  const vectorMenu = page.locator("#editor-menu-vector");
  if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
  await vectorMenu.getByRole("button", { name: "Contour", exact: true }).click();
  await expect(panel).toHaveAttribute("data-docker-tab", "contour");
  if (!(await vectorMenu.evaluate((element) => element.open))) await vectorMenu.locator("summary").click();
  await vectorMenu.getByRole("button", { name: "Blend", exact: true }).click();
  await expect(panel).toHaveAttribute("data-docker-tab", "blend");
  await page.getByRole("tab", { name: "fill" }).click();
  await page.getByRole("button", { name: "Pick / Selection tool" }).click();
  await expect(panel).toHaveAttribute("data-docker-tab", "fill");

  await page.getByRole("tab", { name: "effects" }).click();
  const shadow = panel.locator('[data-docker-section="effects"]').filter({ has: page.locator("summary").filter({ hasText: /^Outer Shadow$/ }) });
  await shadow.locator("summary").click();
  await shadow.getByLabel("Enable shadow").check();
  const renderedShadow = page.locator(".canvas-text-shadow").last();
  await expect.poll(() => renderedShadow.evaluate((element) => getComputedStyle(element).textShadow)).not.toBe("none");

  await page.getByRole("tab", { name: "text" }).click();
  await expect(panel).toHaveAttribute("data-docker-tab", "text");
  await expect(panel.locator('[data-docker-section="text"]').first()).toBeVisible();
  await expect(panel.locator('[data-docker-section="fill"]')).toBeHidden();
  await page.getByRole("tab", { name: "fill" }).click();
  await expect(panel).toHaveAttribute("data-docker-tab", "fill");
  await expect(panel.locator('[data-docker-section="fill"]')).toBeVisible();
  await expect(panel.locator('[data-docker-section="text"]').first()).toBeHidden();

  await page.getByRole("tab", { name: "effects" }).click();
  await expect(shadow.getByLabel("Enable shadow")).toBeChecked();

  const imageInput = page.locator('input[type="file"][accept="image/*"]').first();
  await imageInput.setInputFiles({ name: "docker-pixel.png", mimeType: "image/png", buffer: imagePng });
  await expect(page.locator('.canvas-art-object[data-object-id^="image-"]')).toBeVisible();
  await page.getByRole("tab", { name: "image" }).click();
  await expect(panel.locator('[data-docker-section="image"]').first()).toBeVisible();

  const stage = page.locator(".editor-stage");
  const before = await stage.boundingBox();
  await page.getByRole("button", { name: "Close Docker" }).last().click();
  await expect(page.locator(".editor-workspace")).toHaveClass(/is-docker-hidden/);
  await expect(docker).toBeHidden();
  const after = await stage.boundingBox();
  expect(after.width).toBeGreaterThan(before.width + 200);

  await page.getByRole("button", { name: "Show Docker" }).click();
  await expect(docker).toBeVisible();
  await expect(panel).toHaveAttribute("data-docker-tab", "image");
  await panel.getByRole("button", { name: "Collapse Docker content" }).click();
  await expect(docker.locator(".docker-tab-rail")).toBeVisible();
  await expect(panel).toBeHidden();
  await docker.getByRole("button", { name: "Expand Docker" }).click();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("data-docker-tab", "image");
});
