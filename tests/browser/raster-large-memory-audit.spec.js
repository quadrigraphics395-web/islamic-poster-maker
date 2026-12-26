import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { instantiate as instantiateLcms } from "lcms-wasm";
import sharp from "sharp";

const evidenceRoot = process.env.RASTER_EXPORT_EVIDENCE_DIR;
const profilePath = process.env.QPM_TEST_CMYK_PROFILE;
const enabled = process.env.QPM_ENABLE_RASTER_MEMORY_AUDIT === "1";
const selectedCases = process.env.QPM_MEMORY_AUDIT_CASES?.split(",").map((value) => value.trim()).filter(Boolean);

function jpegComponents(bytes) {
  let offset = 2;
  while (offset + 10 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) return bytes[offset + 9];
    if (length < 2) break;
    offset += length + 2;
  }
  throw new Error("JPEG frame component count was not found.");
}

function jpegProfile(bytes) {
  const segments = [];
  let expected = 0;
  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker === 0xe2 && bytes.toString("binary", offset + 4, offset + 16) === "ICC_PROFILE\0") {
      const sequence = bytes[offset + 16];
      expected = bytes[offset + 17];
      segments[sequence - 1] = bytes.subarray(offset + 18, offset + 2 + length);
    }
    offset += length + 2;
  }
  if (!expected || segments.length !== expected || segments.some((segment) => !segment)) throw new Error("Embedded ICC profile is incomplete.");
  return Buffer.concat(segments);
}

async function addAuditArtwork(page) {
  const addMenu = page.locator("#editor-menu-add");
  if (!(await addMenu.evaluate((element) => element.open))) await addMenu.locator("summary").click();
  await addMenu.getByRole("button", { name: "Add Text", exact: true }).click();
  const textTab = page.getByRole("tab", { name: "text" });
  if (await textTab.count() && await textTab.isVisible() && await textTab.getAttribute("aria-selected") !== "true") await textTab.click();
  const textSection = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Text$/ }) });
  if (!(await textSection.evaluate((element) => element.open))) await textSection.locator("summary").click();
  const textInput = page.locator("#poster-text");
  await expect(textInput).toBeVisible();
  const sample = "CMYK Memory · \u0627\u0631\u062f\u0648 · \u0645\u0631\u062d\u0628\u0627";
  await textInput.fill(sample);
  const fontSection = page.locator(".properties-panel details.text-section").filter({ has: page.locator("summary").filter({ hasText: /^Font$/ }) });
  if (!(await fontSection.evaluate((element) => element.open))) await fontSection.locator("summary").click();
  await page.locator("#font-family").selectOption({ label: "Noto Nastaliq Urdu" });
  await textInput.evaluate((element) => element.blur());
  await page.getByLabel("Selected text font size").fill("24");
  await page.getByLabel("Selected object X position").fill("4.14");
  await page.getByLabel("Selected object Y position").fill("5.85");
  await expect(page.locator(".canvas-art-object .canvas-text-fill").last()).toContainText(sample);
}

async function prepare(page, width, height, additionalProfiles = []) {
  await page.goto("/");
  await expect(page.locator(".editor-page")).toBeVisible();
  const initialSetup = page.getByRole("dialog", { name: "Page Setup" });
  if (await initialSetup.isVisible()) await initialSetup.getByRole("button", { name: "Close Page Setup" }).click();
  await addAuditArtwork(page);
  await page.locator("#command-page-setup").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#document-color-mode").selectOption("cmyk");
  await page.locator('input[aria-label="Import CMYK ICC profile"]').setInputFiles(profilePath);
  const setup = page.getByRole("dialog", { name: "Page Setup" });
  await expect(setup.locator("#cmyk-icc-profile")).toHaveValue(/.+/);
  await expect(setup.locator(".page-setup-color-status")).toContainText("ICC soft proof ready");
  for (const additionalProfile of additionalProfiles) {
    await setup.locator('input[aria-label="Import CMYK ICC profile"]').setInputFiles(additionalProfile);
    await expect(setup.locator(".page-setup-color-status")).toContainText("ICC soft proof ready");
  }
  const profileChoices = await setup.locator("#cmyk-icc-profile option").evaluateAll((options) => options.map((option) => ({ id: option.value, name: option.textContent })));
  await setup.getByRole("button", { name: "Close Page Setup" }).click();

  const commandExport = page.locator('.editor-command-bar button[title="Export poster"]');
  if (await commandExport.isVisible()) await commandExport.click();
  else {
    const menu = page.locator("#editor-menu-project");
    if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name: "Export JPG", exact: true }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Export poster" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
  await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
  await dialog.getByLabel("Dimension units").selectOption("px");
  await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("96");
  await dialog.getByLabel("JPEG matte color").fill("#22c977");
  await dialog.getByRole("button", { name: "Unlock aspect ratio" }).click();
  await dialog.getByRole("textbox", { name: "Export width" }).fill(String(width));
  await dialog.getByRole("textbox", { name: "Export height" }).fill(String(height));
  await expect(dialog.locator(".export-summary")).toContainText(`${width} × ${height} px`);
  return { dialog, profileChoices };
}

async function measureExport(page, dialog, testInfo, width, height, suffix, selectedProfilePath = profilePath) {
  const fileName = `cmyk-${suffix}-${width}x${height}.jpg`;
  const outputPath = evidenceRoot ? path.join(evidenceRoot, fileName) : testInfo.outputPath(fileName);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await page.evaluate(() => {
    let previous = performance.now();
    window.__rasterAuditHeartbeat = { maxGapMs: 0, ticks: 0 };
    window.__rasterAuditTimer = setInterval(() => {
      const now = performance.now();
      window.__rasterAuditHeartbeat.maxGapMs = Math.max(window.__rasterAuditHeartbeat.maxGapMs, now - previous);
      window.__rasterAuditHeartbeat.ticks += 1;
      previous = now;
    }, 50);
  });
  const heapBefore = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null);
  const start = performance.now();
  const downloadPromise = page.waitForEvent("download", { timeout: 180_000 });
  await dialog.getByRole("button", { name: "Export JPG", exact: true }).click();
  const download = await downloadPromise;
  await download.saveAs(outputPath);
  const elapsedMs = Math.round(performance.now() - start);
  const bytes = await fs.readFile(outputPath);
  const expectedProfile = await fs.readFile(selectedProfilePath);
  const embedded = jpegProfile(bytes);
  const metadata = await sharp(bytes).metadata();
  const heartbeat = await page.evaluate(() => ({ ...window.__rasterAuditHeartbeat, heapUsed: performance.memory?.usedJSHeapSize ?? null }));
  await page.evaluate(() => clearInterval(window.__rasterAuditTimer));
  const result = {
    dimensions: `${width}x${height}`,
    pixels: width * height,
    success: true,
    outputBytes: bytes.byteLength,
    elapsedMs,
    mainThreadHeapBeforeBytes: heapBefore,
    mainThreadHeapAfterBytes: heartbeat.heapUsed,
    mainThreadMaxHeartbeatGapMs: Math.round(heartbeat.maxGapMs),
    heartbeatTicks: heartbeat.ticks,
    jpegComponents: jpegComponents(bytes),
    sharpSpace: metadata.space,
    sharpChannels: metadata.channels,
    embeddedProfileMatches: embedded.equals(expectedProfile),
    dpi: metadata.density,
    outputPath,
  };
  expect(result.jpegComponents).toBe(4);
  expect(result.sharpSpace).toBe("cmyk");
  expect(result.sharpChannels).toBe(4);
  expect(result.embeddedProfileMatches).toBe(true);
  return result;
}

test.describe("opt-in real CMYK memory audit", () => {
  test.skip(!enabled, "Set QPM_ENABLE_RASTER_MEMORY_AUDIT=1 to run resource-intensive CMYK exports.");
  test.skip(!profilePath, "Set QPM_TEST_CMYK_PROFILE to a locally available CMYK ICC profile.");
  test.describe.configure({ mode: "serial" });

  for (const [name, width, height] of [
    ["small", 800, 600],
    ["medium", 1600, 1200],
    ["large", 3000, 2000],
    ["near-pixel-limit", 4000, 4000],
    ["pixel-limit", 4500, 4000],
    ["side-limit", 16384, 1],
  ]) {
    test(`${name} CMYK download is real four-channel JPEG`, async ({ page }, testInfo) => {
      test.skip(selectedCases?.length && !selectedCases.includes(name), "Not selected for this controlled memory-audit pass.");
      test.setTimeout(300_000);
      const { dialog } = await prepare(page, width, height);
      const measured = await measureExport(page, dialog, testInfo, width, height, name);
      console.log(`RASTER_MEMORY_RESULT ${JSON.stringify(measured)}`);
    });
  }

  test("repeated large exports complete in the same dialog", async ({ page }, testInfo) => {
    test.skip(selectedCases?.length && !selectedCases.includes("repeated-large"), "Not selected for this controlled memory-audit pass.");
    test.setTimeout(600_000);
    const width = 4000;
    const height = 4000;
    const { dialog } = await prepare(page, width, height);
    const first = await measureExport(page, dialog, testInfo, width, height, "repeat-1");
    const second = await measureExport(page, dialog, testInfo, width, height, "repeat-2");
    console.log(`RASTER_MEMORY_RESULT ${JSON.stringify({ repeated: [first, second] })}`);
  });

  test("oversized pixel and side requests are rejected before export", async ({ page }) => {
    test.skip(selectedCases?.length && !selectedCases.includes("over-limits"), "Not selected for this controlled memory-audit pass.");
    test.setTimeout(120_000);
    const { dialog } = await prepare(page, 800, 600);
    const width = dialog.getByRole("textbox", { name: "Export width" });
    const height = dialog.getByRole("textbox", { name: "Export height" });
    await width.fill("4501");
    await height.fill("4000");
    await expect(dialog.getByRole("alert")).toContainText("18,004,000 pixels");
    await expect(dialog.getByRole("button", { name: "Export JPG", exact: true })).toBeDisabled();
    await width.fill("16385");
    await height.fill("1");
    await expect(dialog.getByRole("alert")).toContainText("16,384 px per-side canvas limit");
    await expect(dialog.getByRole("button", { name: "Export JPG", exact: true })).toBeDisabled();
    console.log("RASTER_MEMORY_RESULT oversized pixel and side requests rejected before canvas allocation");
  });

  test("switching between two real CMYK profiles changes embedded profile and conversion", async ({ page }, testInfo) => {
    test.skip(selectedCases?.length && !selectedCases.includes("profile-switch"), "Not selected for this controlled memory-audit pass.");
    test.skip(!process.env.QPM_SECOND_CMYK_PROFILE, "Set QPM_SECOND_CMYK_PROFILE to a second locally available CMYK ICC profile.");
    test.setTimeout(180_000);
    const secondProfile = process.env.QPM_SECOND_CMYK_PROFILE;
    const { dialog, profileChoices } = await prepare(page, 800, 600, [secondProfile]);
    const firstChoice = profileChoices.find((profile) => profile.name === path.basename(profilePath));
    const secondChoice = profileChoices.find((profile) => profile.name === path.basename(secondProfile));
    expect(firstChoice?.id).toBeTruthy();
    expect(secondChoice?.id).toBeTruthy();
    expect(firstChoice.id).not.toBe(secondChoice.id);
    const lcms = await instantiateLcms();
    const profileInfo = [];
    for (const profilePathToRead of [profilePath, secondProfile]) {
      const profileBytes = await fs.readFile(profilePathToRead);
      const handle = lcms.cmsOpenProfileFromMem(new Uint8Array(profileBytes), profileBytes.byteLength);
      expect(handle).toBeTruthy();
      profileInfo.push({
        path: profilePathToRead,
        colorSpace: lcms.cmsGetColorSpaceASCII(handle),
        description: lcms.cmsGetProfileInfoASCII(handle, lcms.cmsInfoDescription, "en", "US"),
      });
      lcms.cmsCloseProfile(handle);
    }
    expect(profileInfo.every((profile) => profile.colorSpace === "CMYK")).toBe(true);

    await dialog.getByLabel("CMYK output ICC profile").selectOption(firstChoice.id);
    const first = await measureExport(page, dialog, testInfo, 800, 600, "profile-1", profilePath);
    await dialog.getByLabel("CMYK output ICC profile").selectOption(secondChoice.id);
    const second = await measureExport(page, dialog, testInfo, 800, 600, "profile-2", secondProfile);
    const firstRaw = await sharp(first.outputPath).toColourspace("cmyk").raw().toBuffer();
    const secondRaw = await sharp(second.outputPath).toColourspace("cmyk").raw().toBuffer();
    let changed = 0;
    for (let index = 0; index < Math.min(firstRaw.length, secondRaw.length); index += 1) if (firstRaw[index] !== secondRaw[index]) changed += 1;
    expect(changed).toBeGreaterThan(0);
    console.log(`ICC_PROFILE_SWITCH_RESULT ${JSON.stringify({ profileInfo, first, second, differingDecodedChannelValues: changed })}`);
  });

  test("repeated malformed and non-CMYK imports preserve the selected profile and the worker recovers", async ({ page }, testInfo) => {
    test.skip(selectedCases?.length && !selectedCases.includes("invalid-profiles"), "Not selected for this controlled memory-audit pass.");
    test.skip(!process.env.QPM_NON_CMYK_PROFILE, "Set QPM_NON_CMYK_PROFILE to a locally available RGB ICC profile.");
    test.setTimeout(180_000);
    await page.goto("/");
    await expect(page.locator(".editor-page")).toBeVisible();
    const initialSetup = page.getByRole("dialog", { name: "Page Setup" });
    if (await initialSetup.isVisible()) await initialSetup.getByRole("button", { name: "Close Page Setup" }).click();
    await page.locator("#command-page-setup").click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#document-color-mode").selectOption("cmyk");
    const input = page.locator('input[aria-label="Import CMYK ICC profile"]');
    await input.setInputFiles(profilePath);
    const setup = page.getByRole("dialog", { name: "Page Setup" });
    const profileSelect = setup.locator("#cmyk-icc-profile");
    await expect(profileSelect).toHaveValue(/.+/);
    const selectedId = await profileSelect.inputValue();
    const malformed = Buffer.alloc(128);
    malformed.write("CMYK", 16, "ascii");
    malformed.write("acsp", 36, "ascii");
    const cases = [
      { name: "truncated-cmyk.icc", buffer: malformed },
      { name: "corrupt-cmyk.icc", buffer: Buffer.alloc(4096, 0xa5) },
      { path: process.env.QPM_NON_CMYK_PROFILE },
    ];
    for (const invalid of cases) {
      if (invalid.path) await input.setInputFiles(invalid.path);
      else await input.setInputFiles({ name: invalid.name, mimeType: "application/vnd.iccprofile", buffer: invalid.buffer });
      await expect(setup.locator(".page-setup-color-status")).toContainText("ICC profile import failed");
      await expect(profileSelect).toHaveValue(selectedId);
    }
    await setup.getByRole("button", { name: "Close Page Setup" }).click();
    const commandExport = page.locator('.editor-command-bar button[title="Export poster"]');
    if (await commandExport.isVisible()) await commandExport.click();
    else {
      const menu = page.locator("#editor-menu-project");
      if (!(await menu.evaluate((element) => element.open))) await menu.locator("summary").click();
      await menu.getByRole("button", { name: "Export JPG", exact: true }).click();
    }
    const dialog = page.getByRole("dialog", { name: "Export poster" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "JPEG", exact: true }).click();
    await dialog.getByLabel("JPEG color mode").selectOption("cmyk");
    await dialog.getByLabel("Dimension units").selectOption("px");
    await dialog.getByRole("spinbutton", { name: "Export resolution DPI" }).fill("96");
    await dialog.getByRole("button", { name: "Unlock aspect ratio" }).click();
    await dialog.getByRole("textbox", { name: "Export width" }).fill("800");
    await dialog.getByRole("textbox", { name: "Export height" }).fill("600");
    const recovery = await measureExport(page, dialog, testInfo, 800, 600, "after-invalid-imports");
    console.log(`ICC_INVALID_IMPORT_RESULT three repeated truncated, corrupt, and non-CMYK imports rejected; selected valid profile unchanged; worker recovery ${JSON.stringify(recovery)}`);
  });

  test("LittleCMS black-point compensation flag is applied and compared on a tonal ramp", async ({ page }) => {
    test.skip(selectedCases?.length && !selectedCases.includes("black-point-compensation"), "Not selected for this controlled memory-audit pass.");
    test.setTimeout(120_000);
    await page.goto("/");
    const profile = Array.from(await fs.readFile(profilePath));
    const results = await page.evaluate(async (profileBytes) => {
      const { createCmykRasterClient } = await import("/src/utils/cmykRasterClient.js");
      const client = createCmykRasterClient();
      try {
        await client.request("init");
        const width = 256;
        const height = 32;
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const offset = (y * width + x) * 4;
            const value = x;
            pixels[offset] = value;
            pixels[offset + 1] = value;
            pixels[offset + 2] = value;
            pixels[offset + 3] = 255;
          }
        }
        const encoded = [];
        for (const blackPointCompensation of [false, true]) {
          const pixelCopy = pixels.slice();
          const result = await client.request("encode-cmyk-jpeg", {
            bytes: Uint8Array.from(profileBytes).buffer,
            pixels: pixelCopy,
            width,
            height,
            renderingIntent: "relative",
            blackPointCompensation,
            quality: 100,
          }, [pixelCopy.buffer]);
          const bytes = new Uint8Array(result.jpeg);
          let binary = "";
          for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
          encoded.push(btoa(binary));
        }
        return encoded;
      } finally { client.terminate(); }
    }, profile);
    const decoded = await Promise.all(results.map((base64) => sharp(Buffer.from(base64, "base64")).toColourspace("cmyk").raw().toBuffer()));
    let changed = 0;
    for (let index = 0; index < Math.min(decoded[0].length, decoded[1].length); index += 1) if (decoded[0][index] !== decoded[1][index]) changed += 1;
    console.log(`BPC_RESULT ${JSON.stringify({ profilePath, intent: "relative", blackPointCompensationCompared: [false, true], differingDecodedChannelValues: changed })}`);
  });
});
