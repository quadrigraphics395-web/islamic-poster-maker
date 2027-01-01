import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const CMYK_PROFILE = process.env.QPM_TEST_CMYK_PROFILE;

async function openPageSetup(page) {
  const dialog = page.getByRole("dialog", { name: "Page Setup" });
  if (!(await dialog.isVisible().catch(() => false))) {
    if (page.viewportSize().width <= 600) {
      const fileMenu = page.locator("#editor-menu-project");
      if (!(await fileMenu.evaluate((element) => element.open))) await fileMenu.locator("summary").click();
      await fileMenu.getByRole("button", { name: "Document Properties / Page Setup" }).click();
    } else await page.locator(".page-setup-action").click();
  }
  await expect(dialog).toBeVisible();
  return dialog;
}

async function redSwatchColor(page) {
  return page.locator('.palette-swatch[aria-label="Fill Red"]').first().evaluate((element) => element.style.getPropertyValue("--swatch-color").trim());
}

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

test("built-in CMYK profile soft-proofs without import and RGB restores source palette", async ({ page }) => {
  const dialog = await openPageSetup(page);
  await expect(dialog.locator("#document-color-mode")).toHaveValue("rgb");
  await expect(dialog.locator(".page-setup-color-status")).toContainText("RGB preview");
  expect(await redSwatchColor(page)).toBe("#e53935");

  await dialog.locator("#document-color-mode").selectOption("cmyk");
  await expect(dialog.locator(".page-setup-color-status")).toContainText("ICC soft proof ready", { timeout: 20_000 });
  await expect(dialog.locator("#cmyk-icc-profile")).toHaveValue(/.+/);
  expect(await redSwatchColor(page)).not.toBe("#e53935");
  await dialog.locator("#document-color-mode").selectOption("rgb");
  await expect.poll(() => redSwatchColor(page)).toBe("#e53935");
});

test("imported CMYK profile soft-proofs palette preview only, RGB restores source colors", async ({ page }) => {
  test.skip(!CMYK_PROFILE, "Set QPM_TEST_CMYK_PROFILE to a local CMYK .icc/.icm file to run this test.");
  const dialog = await openPageSetup(page);
  await dialog.locator("#document-color-mode").selectOption("cmyk");

  await page.locator('input[type="file"][aria-label="Import CMYK ICC profile"]').setInputFiles(CMYK_PROFILE);
  const expectedProfileId = createHash("sha256").update(await readFile(CMYK_PROFILE)).digest("hex");
  await expect(dialog.locator("#cmyk-icc-profile")).toHaveValue(expectedProfileId);
  await expect(dialog.locator(".page-setup-color-status")).toContainText("ICC soft proof ready", { timeout: 20000 });
  await expect(dialog.locator("#cmyk-icc-profile")).not.toHaveValue("");

  const proofed = await redSwatchColor(page);
  expect(proofed).toMatch(/^#[0-9a-f]{6}$/);
  expect(proofed).not.toBe("#e53935");

  // Changing rendering intent re-proofs through the worker cache.
  await dialog.locator("#cmyk-rendering-intent").selectOption("perceptual");
  await expect(dialog.locator(".page-setup-color-status")).toContainText("ICC soft proof ready", { timeout: 20000 });

  await dialog.locator("#document-color-mode").selectOption("rgb");
  await expect(dialog.locator(".page-setup-color-status")).toContainText("RGB preview");
  await expect.poll(() => redSwatchColor(page)).toBe("#e53935");
});

test("non-CMYK or invalid profile files are rejected at import", async ({ page }) => {
  const dialog = await openPageSetup(page);
  await dialog.locator("#document-color-mode").selectOption("cmyk");
  await page.locator('input[type="file"][aria-label="Import CMYK ICC profile"]').setInputFiles({
    name: "not-a-profile.icc",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("this is not an icc profile but it is long enough to pass the size check ".repeat(4)),
  });
  await expect(dialog.locator(".page-setup-color-status")).toContainText("ICC profile import failed", { timeout: 20000 });
});
