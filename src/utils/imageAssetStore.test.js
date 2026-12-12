import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import {
  DERIVATIVE_CACHE_BUDGET_BYTES,
  FULL_HASH_BYTE_LIMIT,
  PLACEHOLDER_IMAGE_SRC,
  THUMB_MAX_PIXELS,
  blobToDataUrl,
  classifyImageAssetType,
  clearImageAssets,
  collectImageRefsFromProject,
  computeImageAssetHash,
  convertProjectRefsToDataUrls,
  dataUrlToBlob,
  ensureImageAssetsLoaded,
  ensureImageDerivatives,
  ensureProjectAssetsLoaded,
  getDerivativePlan,
  getDerivativeStats,
  getImageAsset,
  getImageAssetStoreStats,
  getImageAssetUrl,
  getImageStorageEstimate,
  hasImageAsset,
  imageAssetSize,
  imageAssetToDataUrl,
  isImageAssetRef,
  materializeProjectDataUrls,
  parseImageHeaderDimensions,
  parseSvgDimensions,
  persistImageAsset,
  probeImageAssetDimensions,
  projectHasEmbeddedImages,
  pruneImageAssets,
  registerImageBlob,
  registerImageBlobWithId,
  registerImageDataUrl,
  requestPersistentImageStorage,
  resolveDisplayImageSource,
  resolveImageSource,
  scaledDerivativeSize,
} from "./imageAssetStore.js";

const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

beforeEach(() => {
  clearImageAssets();
});

test("registerImageBlob creates a stable asset ref and resolving URL", () => {
  const blob = new Blob(["hello"], { type: "image/png" });
  const asset = registerImageBlob(blob, { name: "hello.png" });
  assert.equal(isImageAssetRef(asset.ref), true);
  assert.equal(asset.size, 5);
  assert.equal(asset.type, "image/png");
  assert.equal(getImageAsset(asset.ref)?.id, asset.id);
  assert.equal(hasImageAsset(asset.ref), true);
  assert.equal(imageAssetSize(asset.ref), 5);
  const url = getImageAssetUrl(asset.ref);
  assert.equal(typeof url, "string");
  assert.equal(resolveImageSource(asset.ref), url);
});

test("resolveImageSource passes through data URLs and paths and placeholders missing refs", () => {
  assert.equal(resolveImageSource(PNG_DATA_URL), PNG_DATA_URL);
  assert.equal(resolveImageSource("/flowers/rose.png"), "/flowers/rose.png");
  assert.equal(resolveImageSource("asset:img-missing"), PLACEHOLDER_IMAGE_SRC);
  assert.equal(resolveImageSource(null), null);
  assert.equal(getImageAsset("asset:img-missing"), null);
});

test("blobToDataUrl and dataUrlToBlob round trip bytes", async () => {
  const blob = new Blob([new Uint8Array([0, 1, 2, 250, 255])], { type: "image/png" });
  const dataUrl = await blobToDataUrl(blob);
  assert.match(dataUrl, /^data:image\/png;base64,/);
  const restored = dataUrlToBlob(dataUrl);
  assert.equal(restored.type, "image/png");
  assert.deepEqual([...new Uint8Array(await restored.arrayBuffer())], [0, 1, 2, 250, 255]);
  assert.equal(dataUrlToBlob("not-a-data-url"), null);
  assert.equal(dataUrlToBlob("data:image/png;base64,%%%invalid%%%"), null);
});

test("registerImageDataUrl stores the decoded blob", async () => {
  const asset = registerImageDataUrl(PNG_DATA_URL);
  assert.ok(asset);
  assert.equal(isImageAssetRef(asset.ref), true);
  assert.equal(await imageAssetToDataUrl(asset.ref), PNG_DATA_URL);
  assert.equal(registerImageDataUrl("https://example.com/a.png"), null);
});

test("convertProjectRefsToDataUrls embeds refs in background, objects, groups, fills and pages", async () => {
  const background = registerImageBlob(new Blob(["bg"], { type: "image/png" }));
  const main = registerImageBlob(new Blob(["main"], { type: "image/png" }));
  const fill = registerImageBlob(new Blob(["fill"], { type: "image/png" }));
  const project = {
    backgroundImage: background.ref,
    objects: [
      { id: "1", type: "image", src: main.ref },
      { id: "2", type: "text", fillMode: "image", imageFillSrc: fill.ref },
      { id: "3", type: "group", children: [{ id: "4", type: "image", src: main.ref }] },
      { id: "5", type: "image", src: "/flowers/rose.png" },
    ],
    pages: [{ id: 1, objects: [{ id: "6", type: "image", src: main.ref }] }],
  };
  const converted = await convertProjectRefsToDataUrls(project);
  assert.match(converted.backgroundImage, /^data:image\/png;base64,/);
  assert.match(converted.objects[0].src, /^data:image\/png;base64,/);
  assert.match(converted.objects[1].imageFillSrc, /^data:image\/png;base64,/);
  assert.match(converted.objects[2].children[0].src, /^data:image\/png;base64,/);
  assert.equal(converted.objects[3].src, "/flowers/rose.png");
  assert.match(converted.pages[0].objects[0].src, /^data:image\/png;base64,/);
  assert.equal(isImageAssetRef(project.backgroundImage), true);
});

test("convertProjectRefsToDataUrls throws for a missing asset", async () => {
  await assert.rejects(
    convertProjectRefsToDataUrls({ objects: [{ id: "1", type: "image", src: "asset:img-missing" }] }),
    /missing from this session/,
  );
});

test("materializeProjectDataUrls replaces data URLs with deduplicated asset refs", () => {
  const project = {
    backgroundImage: PNG_DATA_URL,
    objects: [
      { id: "1", type: "image", src: PNG_DATA_URL },
      { id: "2", type: "text", fillMode: "image", imageFillSrc: PNG_DATA_URL },
      { id: "3", type: "group", children: [{ id: "4", type: "image", src: "/flowers/rose.png" }] },
    ],
    pages: [{ id: 1, objects: [{ id: "5", type: "image", src: PNG_DATA_URL }] }],
  };
  const materialized = materializeProjectDataUrls(project);
  assert.equal(isImageAssetRef(materialized.backgroundImage), true);
  assert.equal(materialized.objects[0].src, materialized.backgroundImage);
  assert.equal(materialized.objects[1].imageFillSrc, materialized.backgroundImage);
  assert.equal(materialized.objects[2].children[0].src, "/flowers/rose.png");
  assert.equal(materialized.pages[0].objects[0].src, materialized.backgroundImage);
  assert.equal(materialized.objects[0].src.startsWith("data:"), false);
  assert.equal(getImageAsset(materialized.objects[0].src) !== null, true);
  assert.equal(project.objects[0].src, PNG_DATA_URL);
});

test("collectImageRefsFromProject gathers unique refs from all lists", () => {
  const asset = registerImageBlob(new Blob(["x"], { type: "image/png" }));
  const refs = collectImageRefsFromProject({
    backgroundImage: asset.ref,
    objects: [{ id: "1", type: "image", src: asset.ref }],
    pages: [{ id: 1, objects: [{ id: "2", type: "image", src: asset.ref }] }],
  });
  assert.deepEqual([...refs], [asset.ref]);
});

test("pruneImageAssets revokes only assets outside the keep set", () => {
  const keep = registerImageBlob(new Blob(["keep"], { type: "image/png" }));
  const drop = registerImageBlob(new Blob(["drop"], { type: "image/png" }));
  assert.equal(pruneImageAssets(new Set([keep.ref])), 1);
  assert.equal(hasImageAsset(keep.ref), true);
  assert.equal(hasImageAsset(drop.ref), false);
  assert.equal(resolveImageSource(drop.ref), PLACEHOLDER_IMAGE_SRC);
  assert.deepEqual(getImageAssetStoreStats(), { count: 1, totalBytes: 4 });
});

test("scaledDerivativeSize never upscales and stays within the pixel budget", () => {
  assert.deepEqual(scaledDerivativeSize(800, 600, 5_000_000), { width: 800, height: 600 });
  const proxy = scaledDerivativeSize(10000, 7000, 5_000_000);
  assert.deepEqual(proxy, { width: 2672, height: 1870 });
  assert.equal(proxy.width * proxy.height <= 5_000_000, true);
  const thumb = scaledDerivativeSize(10000, 7000, THUMB_MAX_PIXELS);
  assert.equal(thumb.width * thumb.height <= THUMB_MAX_PIXELS, true);
});

test("getDerivativePlan skips small, SVG, and GIF assets and plans tiers for large rasters", () => {
  assert.deepEqual(getDerivativePlan(800, 600, "raster"), { proxy: null, thumb: null, skip: true });
  assert.equal(getDerivativePlan(10000, 7000, "svg").skip, true);
  assert.equal(getDerivativePlan(10000, 7000, "gif").skip, true);
  assert.equal(getDerivativePlan(0, 0, "raster").skip, true);
  const plan = getDerivativePlan(6000, 4000, "raster");
  assert.equal(plan.skip, false);
  assert.equal(plan.proxy.width * plan.proxy.height <= 5_000_000, true);
  assert.equal(plan.thumb.width * plan.thumb.height <= THUMB_MAX_PIXELS, true);
  assert.equal(plan.proxy.width < 6000, true);
});

test("classifyImageAssetType separates SVG and GIF from raster types", () => {
  assert.equal(classifyImageAssetType("image/svg+xml"), "svg");
  assert.equal(classifyImageAssetType("", "photo.svg"), "svg");
  assert.equal(classifyImageAssetType("image/gif"), "gif");
  assert.equal(classifyImageAssetType("", "anim.gif"), "gif");
  assert.equal(classifyImageAssetType("image/png"), "raster");
  assert.equal(classifyImageAssetType("image/jpeg", "photo.jpg"), "raster");
});

test("parseImageHeaderDimensions reads PNG, GIF, BMP, JPEG, and WebP headers", () => {
  const png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82], 0);
  png[16] = 0x00; png[17] = 0x00; png[18] = 0x2a; png[19] = 0x00;
  png[20] = 0x00; png[21] = 0x00; png[22] = 0x19; png[23] = 0x00;
  assert.deepEqual(parseImageHeaderDimensions(png), { width: 10752, height: 6400, animated: false });

  const gif = new Uint8Array(10);
  gif.set([71, 73, 70, 56, 57, 97, 0x40, 0x01, 0xc8, 0x00], 0);
  assert.deepEqual(parseImageHeaderDimensions(gif), { width: 320, height: 200, animated: true });

  const bmp = Buffer.alloc(30);
  bmp.write("BM", 0, "ascii");
  bmp.writeInt32LE(6000, 18);
  bmp.writeInt32LE(-4000, 22);
  assert.deepEqual(parseImageHeaderDimensions(new Uint8Array(bmp)), { width: 6000, height: 4000, animated: false });

  const jpeg = Buffer.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x0f, 0xa0, 0x17, 0x70, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  assert.deepEqual(parseImageHeaderDimensions(new Uint8Array(jpeg)), { width: 6000, height: 4000, animated: false });

  const webpX = Buffer.alloc(30);
  webpX.write("RIFF", 0, "ascii");
  webpX.write("WEBP", 8, "ascii");
  webpX.write("VP8X", 12, "ascii");
  webpX[20] = 0x00;
  webpX.writeUIntLE(9999, 21, 3);
  webpX.writeUIntLE(6999, 24, 3);
  assert.deepEqual(parseImageHeaderDimensions(new Uint8Array(webpX)), { width: 10000, height: 7000, animated: false });
  webpX[20] = 0x02;
  assert.equal(parseImageHeaderDimensions(new Uint8Array(webpX)).animated, true);

  const webpL = Buffer.alloc(30);
  webpL.write("RIFF", 0, "ascii");
  webpL.write("WEBP", 8, "ascii");
  webpL.write("VP8L", 12, "ascii");
  webpL[20] = 0x2f;
  webpL.writeUInt32LE((2599 | (1999 << 14)) >>> 0, 21);
  assert.deepEqual(parseImageHeaderDimensions(new Uint8Array(webpL)), { width: 2600, height: 2000, animated: false });

  assert.equal(parseImageHeaderDimensions(new Uint8Array([1, 2, 3])), null);
  assert.equal(parseImageHeaderDimensions(new TextEncoder().encode("hello world, not an image")), null);
});

test("parseSvgDimensions reads attributes and falls back to viewBox", () => {
  assert.deepEqual(parseSvgDimensions('<svg width="800" height="600" xmlns="x"></svg>'), { width: 800, height: 600, animated: false });
  assert.deepEqual(parseSvgDimensions('<svg viewBox="0 0 1024 768"></svg>'), { width: 1024, height: 768, animated: false });
  assert.deepEqual(parseSvgDimensions('<svg width="300px" height="150px"></svg>'), { width: 300, height: 150, animated: false });
  assert.equal(parseSvgDimensions("<div></div>"), null);
  assert.equal(parseSvgDimensions('<svg xmlns="x"></svg>'), null);
});

test("probeImageAssetDimensions captures PNG dimensions without decoding", async () => {
  const pngHeader = new Uint8Array(33);
  pngHeader.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82], 0);
  pngHeader[19] = 100;
  pngHeader[23] = 50;
  pngHeader[24] = 8;
  pngHeader[25] = 2;
  const asset = registerImageBlob(new Blob([pngHeader], { type: "image/png" }), { name: "header.png" });
  const dimensions = await probeImageAssetDimensions(asset.ref);
  assert.deepEqual(dimensions, { width: 100, height: 50, animated: false });
  assert.equal(asset.width, 100);
  assert.equal(asset.height, 50);
  assert.equal(await probeImageAssetDimensions("asset:img-missing"), null);
});

test("resolveDisplayImageSource passes through non-assets and uses the original for small assets", () => {
  assert.equal(resolveDisplayImageSource(PNG_DATA_URL, 100), PNG_DATA_URL);
  assert.equal(resolveDisplayImageSource("/flowers/rose.png", 100), "/flowers/rose.png");
  assert.equal(resolveDisplayImageSource("asset:img-missing", 100), PLACEHOLDER_IMAGE_SRC);
  const asset = registerImageDataUrl(PNG_DATA_URL);
  assert.equal(resolveDisplayImageSource(asset.ref, 100), getImageAssetUrl(asset.ref));
  assert.equal(resolveDisplayImageSource(asset.ref, null), getImageAssetUrl(asset.ref));
});

test("ensureImageDerivatives safely no-ops where Canvas is unavailable", async () => {
  const asset = registerImageBlob(new Blob(["x"], { type: "image/png" }), { name: "tiny.png" });
  const result = await ensureImageDerivatives(asset.ref);
  assert.equal(result, null);
  assert.equal(getImageAsset(asset.ref).derivativeState !== "ready", true);
  assert.equal(await ensureImageDerivatives("asset:img-missing"), null);
});

test("getDerivativeStats starts empty and reports the 256 MB budget", () => {
  assert.deepEqual(getDerivativeStats(), {
    proxyCount: 0,
    thumbCount: 0,
    totalBytes: 0,
    budgetBytes: DERIVATIVE_CACHE_BUDGET_BYTES,
  });
  assert.equal(DERIVATIVE_CACHE_BUDGET_BYTES, 256 * 1024 * 1024);
});

test("computeImageAssetHash uses full SHA-256 for small blobs and dedupes identical content", async () => {
  const first = new Blob(["identical-image-bytes"], { type: "image/png" });
  const second = new Blob(["identical-image-bytes"], { type: "image/png" });
  const different = new Blob(["different-image-bytes"], { type: "image/png" });
  const firstHash = await computeImageAssetHash(first);
  assert.match(firstHash, /^sha256:[0-9a-f]{64}$/);
  assert.equal(await computeImageAssetHash(second), firstHash);
  assert.notEqual(await computeImageAssetHash(different), firstHash);
  assert.equal(await computeImageAssetHash(first, {}), null);
  assert.equal(await computeImageAssetHash(null), null);
});

test("computeImageAssetHash samples large blobs instead of reading them in full", async () => {
  const makeFakeBlob = (size, fill) => ({
    size,
    slice(start, end) {
      const from = Math.max(0, start ?? 0);
      const to = end == null ? size : Math.min(end, size);
      const length = Math.max(0, to - from);
      return {
        arrayBuffer: async () => new Uint8Array(length).fill(fill).buffer,
      };
    },
    arrayBuffer: async () => {
      throw new Error("full read must not be used for sampled hashing");
    },
  });
  const size = FULL_HASH_BYTE_LIMIT + 1024 * 1024;
  const hash = await computeImageAssetHash(makeFakeBlob(size, 7));
  assert.match(hash, new RegExp(`^sample:${size}:[0-9a-f]{64}$`));
  assert.equal(await computeImageAssetHash(makeFakeBlob(size, 7)), hash);
  assert.notEqual(await computeImageAssetHash(makeFakeBlob(size, 9)), hash);
  assert.notEqual(await computeImageAssetHash(makeFakeBlob(size + 1, 7)), hash);
});

test("registerImageBlobWithId preserves the requested identifier", () => {
  const blob = new Blob(["persisted"], { type: "image/png" });
  const asset = registerImageBlobWithId("img-restored-1", blob, { name: "restored.png" });
  assert.equal(asset.id, "img-restored-1");
  assert.equal(asset.ref, "asset:img-restored-1");
  assert.equal(registerImageBlobWithId("img-restored-1", blob), asset);
  assert.equal(hasImageAsset("asset:img-restored-1"), true);
});

test("persistImageAsset fails honestly when IndexedDB is unavailable", async () => {
  const asset = registerImageBlob(new Blob(["bytes"], { type: "image/png" }));
  await assert.rejects(persistImageAsset(asset.ref), /Persistent image storage is unavailable/);
  await assert.rejects(
    ensureProjectAssetsLoaded({ objects: [{ id: "1", type: "image", src: "asset:img-absent" }] }),
    /Persistent image storage is unavailable/,
  );
  assert.deepEqual(await ensureImageAssetsLoaded([]), []);
});

test("projectHasEmbeddedImages detects data URLs in image fields only", () => {
  assert.equal(projectHasEmbeddedImages({ objects: [{ type: "image", src: PNG_DATA_URL }] }), true);
  assert.equal(projectHasEmbeddedImages({ backgroundImage: PNG_DATA_URL, objects: [] }), true);
  assert.equal(projectHasEmbeddedImages({ objects: [{ type: "text", fillMode: "image", imageFillSrc: PNG_DATA_URL }] }), true);
  assert.equal(projectHasEmbeddedImages({ objects: [{ type: "image", src: "asset:img-1" }] }), false);
  assert.equal(projectHasEmbeddedImages({ objects: [{ type: "image", src: "/flowers/rose.png" }] }), false);
  assert.equal(projectHasEmbeddedImages(null), false);
});

test("storage estimate and persistence helpers tolerate unavailable browser APIs", async () => {
  assert.deepEqual(
    await getImageStorageEstimate({ estimate: async () => ({ usage: 12, quota: 100 }) }),
    { usage: 12, quota: 100 },
  );
  assert.equal(await getImageStorageEstimate({}), null);
  assert.equal(await getImageStorageEstimate({ estimate: async () => { throw new Error("nope"); } }), null);
  assert.equal(await requestPersistentImageStorage({ persist: async () => true }), true);
  assert.equal(await requestPersistentImageStorage({ persist: async () => false }), false);
  assert.equal(await requestPersistentImageStorage({}), false);
});
