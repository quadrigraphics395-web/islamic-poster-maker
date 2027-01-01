import { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import "./App.css";
import BackgroundRemover from "./components/BackgroundRemover.jsx";
import ImageTraceDialog from "./components/ImageTraceDialog.jsx";
import ExportSettings from "./components/ExportSettings.jsx";
import FlowerPanel from "./components/FlowerPanel.jsx";
import ImageCropEditor from "./components/ImageCropEditor.jsx";
import ProjectManager from "./components/ProjectManager.jsx";
import { PageGuidelines, WorkspaceGuidelines, WorkspaceRulerLayout } from "./components/WorkspaceRulers.jsx";
import ToolIcon from "./components/ToolIcon.jsx";
import TemplateGallery from "./components/TemplateGallery.jsx";
import TemplateManager from "./components/TemplateManager.jsx";
import TemplateSaveDialog from "./components/TemplateSaveDialog.jsx";
import { resizeObjectFromCorner } from "./utils/objectGeometry.js";
import { extractPlanarFaces } from "./utils/smartFill.js";
import { clientPointToCanvas, clientPointToPagePercent } from "./utils/canvasCoordinates.js";
import { createProjectRecord, readProjects, writeProjects } from "./utils/projectStorage.js";
import { createTemplateRecord, deleteTemplate, readTemplates, writeTemplate } from "./utils/templateStorage.js";
import { applyBooleanGeometry, applyEqualBlendGaps, BOOLEAN_CURVE_TOLERANCE, breakApartVector, convertPrimitiveToCurves, createBlendVectors, createBooleanVector, createCompoundVector, createCurveBooleanVector, createVectorFromGeometry, deformVectorPaths, ellipseVectorPath, findNearestPathSegment, flattenSvgPath, flattenVectorPath, insertNodeAtT, offsetPolygonGeometry, pathToSvg, regularPolygonPoints, ringsToMultiPolygon, simplifyPolyline, splitGeometryByLine, vectorPathsToMultiPolygon } from "./utils/vectorGeometry.js";
import { traceBitmap, presetTraceOptions } from "./utils/bitmapTrace.js";
import { charCenterOffsets, getRasterInkBounds, graphemeClusters, isRtlScriptText, lineHeightPx, splitTextLines, textFontCanvasString } from "./utils/textBreakApart.js";
import { exportCustomVectorsSvg } from "./utils/vectorSvgExport.js";
import { defaultTransparencyStops, imageMaskSvg, normalizeTransparencyMask, transparencyCss } from "./utils/transparency.js";
import { builtInFonts } from "./fontLibrary.js";
import { deletePersonalFont, listPersonalFonts, preparePersonalFont, savePersonalFont } from "./utils/personalFonts.js";
import { removeObjectsById, transformEffectOffset } from "./utils/objectOperations.js";
import { adminSignIn, adminSignOut, checkAdminSession, cleanupOnlineAssets, deleteOnlineTemplate, getOnlineTemplate, listOnlineTemplates, onlineTemplatesConfigured, saveOnlineTemplate, updateOnlineTemplate } from "./utils/onlineTemplates.js";
import { cropRectToSource, getCroppedImageAspectRatio, normalizeCropRect } from "./utils/imageCrop.js";
import { CSS_PIXELS_PER_INCH, DEFAULT_PRINT_DPI, formatUnitValue, getExportBackgroundMode, getJpegQuality, getPrintExportDimensions, getPresetPhysicalSize, readProjectDocumentMeta, toCssPixels, fromCssPixels } from "./utils/documentUnits.js";
import { addJpegIccProfile, addJpegResolutionMetadata, addPngResolutionMetadata, addPngSrgbMetadata, calculateRasterTileBleed, MAX_RASTER_EXPORT_DIMENSION, MAX_RASTER_EXPORT_PIXELS } from "./utils/rasterExport.js";
import { createCmykRasterClient } from "./utils/cmykRasterClient.js";
import { getWorkspaceExportDimensions } from "./utils/workspaceExport.js";
import { createSinglePageJpegPdf } from "./utils/pdfExport.js";
import StreamingPngEncoder from "./utils/streamingPngEncoder.js";
import mozjpegWasmUrl from "wasm-mozjpeg/mozjpeg.wasm?url";
import defaultCmykProfileUrl from "./assets/icc/CGATS21_CRPC4.icc?url";
import { createBrowserMozjpegLoader, createStreamingJpegEncoder } from "./utils/streamingJpegEncoder.js";
import { pushHistoryEntry, restoreObjectSnapshot, serializeObjectSnapshot } from "./utils/objectHistory.js";
import { collectImageRefsFromObjects, collectImageRefsFromProject, convertProjectRefsToDataUrls, ensureProjectAssetsLoaded, getImageAsset, materializeProjectDataUrls, persistProjectImageAssets, probeImageAssetDimensions, projectHasEmbeddedImages, pruneImageAssets, registerImageBlob, requestPersistentImageStorage, resolveDisplayImageSource, resolveImageSource, subscribeImageDerivatives } from "./utils/imageAssetStore.js";
import { DEFAULT_IMAGE_FILTERS, IMAGE_FILTER_PRESETS, imageFiltersToCss, normalizeImageFilters } from "./utils/imageFilters.js";
import { clampCanvasPan, clampCanvasPanWithMargins, clampCanvasZoom, fitBoundsInViewport, fitWorkspacePageToViewport, fitWorkspaceZoom, mobilePropertiesWidth, workspaceDimensions, WORKSPACE_EXTENT, zoomOffsetAtPoint } from "./utils/canvasViewport.js";
import { QADRI_COLOR_PALETTE, BASE_COLORS, generateShades } from "./utils/colorPalette.js";
import { COLOR_PAINT_FIELDS, applyProofColors, cmykToRgbHex, collectArtworkColors, collectNativeCmykColors, createDocumentColorSettings, createNativeCmykColorSpace, ensureColorDataMetadata, ensureDocumentColorSettings, getNativeColorSpace, normalizeCmykValues, rgbHexToCmyk, withNativeColorSpace, withoutNativeColorSpaces } from "./utils/colorDataModel.js";
import { createCmykProofClient } from "./utils/cmykProofClient.js";
import { listIccProfiles, readIccProfile, saveIccProfile } from "./utils/iccProfileStore.js";
import { importSvgDocument } from "./utils/svgImport.js";
import { isEditableKeyboardTarget } from "./utils/editorKeyboard.js";
import { clampGuidelinePosition, createWorkspaceRulerTicks, normalizeGuidelines } from "./utils/workspaceRuler.js";
import { PAGE_CENTER_AABB, alignmentDeltaFor, buildSnapTargets, findSnapAdjustment, getObjectAabb, getObjectSnapPoints, unionAabb } from "./utils/snapping.js";

import { chooseProjectOpenFile, chooseProjectSaveHandle, collectProjectFileBlob, collectProjectJsonBlob, confirmProjectReplacement, dedupeCurrentPageInProject, downloadProjectBlob, parseProjectFile, readProjectFile, suggestedProjectFileName, writeProjectFileWithAssetsToHandle } from "./utils/projectFileManager.js";
import { readProjectRecovery, writeProjectRecovery } from "./utils/projectRecovery.js";
import { restoreProjectFileHandle, storeProjectFileHandle } from "./utils/projectFileHandleStore.js";
import { advanceLogoClickSequence, adminSessionRemainingMs, publishedGalleryTemplates, readAdminSessionToken, shouldShowSaveAsTemplate } from "./utils/adminExperience.js";

// Serialized path data cached by paths-array identity. Every editing
// operation that changes nodes creates a new paths array, so a stable
// reference guarantees the cached string is still correct. This avoids
// re-serializing every traced region's nodes on each render (zoom, pan,
// selection changes).
const customPathDataCache = new WeakMap();
function cachedCustomPathData(object) {
  if (object.svgPathData != null) return object.svgPathData;
  const paths = object.paths ?? [];
  let data = customPathDataCache.get(paths);
  if (data === undefined) {
    data = pathToSvg(paths);
    customPathDataCache.set(paths, data);
  }
  return data;
}

const canvasSizes = {
  "Instagram Post 1080x1080": { width: 1080, height: 1080 },
  "YouTube Thumbnail 1280x720": { width: 1280, height: 720 },
  "Instagram Story 1080x1920": { width: 1080, height: 1920 },
  "ISO A0 Portrait": { width: 3178, height: 4492, widthIn: 3178 / CSS_PIXELS_PER_INCH, heightIn: 4492 / CSS_PIXELS_PER_INCH },
  "ISO A0 Landscape": { width: 4492, height: 3178, widthIn: 4492 / CSS_PIXELS_PER_INCH, heightIn: 3178 / CSS_PIXELS_PER_INCH },
  "ISO A1 Portrait": { width: 2245, height: 3178, widthIn: 2245 / CSS_PIXELS_PER_INCH, heightIn: 3178 / CSS_PIXELS_PER_INCH },
  "ISO A1 Landscape": { width: 3178, height: 2245, widthIn: 3178 / CSS_PIXELS_PER_INCH, heightIn: 2245 / CSS_PIXELS_PER_INCH },
  "ISO A2 Portrait": { width: 1587, height: 2245, widthIn: 1587 / CSS_PIXELS_PER_INCH, heightIn: 2245 / CSS_PIXELS_PER_INCH },
  "ISO A2 Landscape": { width: 2245, height: 1587, widthIn: 2245 / CSS_PIXELS_PER_INCH, heightIn: 1587 / CSS_PIXELS_PER_INCH },
  "ISO A3 Portrait": { width: 1123, height: 1587, widthIn: 1123 / CSS_PIXELS_PER_INCH, heightIn: 1587 / CSS_PIXELS_PER_INCH },
  "ISO A3 Landscape": { width: 1587, height: 1123, widthIn: 1587 / CSS_PIXELS_PER_INCH, heightIn: 1123 / CSS_PIXELS_PER_INCH },
  "ISO A4 Portrait": { width: 794, height: 1123, widthIn: 794 / CSS_PIXELS_PER_INCH, heightIn: 1123 / CSS_PIXELS_PER_INCH },
  "ISO A4 Landscape": { width: 1123, height: 794, widthIn: 1123 / CSS_PIXELS_PER_INCH, heightIn: 794 / CSS_PIXELS_PER_INCH },
  "ISO A5 Portrait": { width: 559, height: 794, widthIn: 559 / CSS_PIXELS_PER_INCH, heightIn: 794 / CSS_PIXELS_PER_INCH },
  "ISO A5 Landscape": { width: 794, height: 559, widthIn: 794 / CSS_PIXELS_PER_INCH, heightIn: 559 / CSS_PIXELS_PER_INCH },
  "ISO A6 Portrait": { width: 397, height: 559, widthIn: 397 / CSS_PIXELS_PER_INCH, heightIn: 559 / CSS_PIXELS_PER_INCH },
  "ISO A6 Landscape": { width: 559, height: 397, widthIn: 559 / CSS_PIXELS_PER_INCH, heightIn: 397 / CSS_PIXELS_PER_INCH },
  "ISO A7 Portrait": { width: 280, height: 397, widthIn: 280 / CSS_PIXELS_PER_INCH, heightIn: 397 / CSS_PIXELS_PER_INCH },
  "ISO A7 Landscape": { width: 397, height: 280, widthIn: 397 / CSS_PIXELS_PER_INCH, heightIn: 280 / CSS_PIXELS_PER_INCH },
  "ISO A8 Portrait": { width: 197, height: 280, widthIn: 197 / CSS_PIXELS_PER_INCH, heightIn: 280 / CSS_PIXELS_PER_INCH },
  "ISO A8 Landscape": { width: 280, height: 197, widthIn: 280 / CSS_PIXELS_PER_INCH, heightIn: 197 / CSS_PIXELS_PER_INCH },
  "ISO B4 Portrait": { width: 945, height: 1334, widthIn: 945 / CSS_PIXELS_PER_INCH, heightIn: 1334 / CSS_PIXELS_PER_INCH },
  "ISO B4 Landscape": { width: 1334, height: 945, widthIn: 1334 / CSS_PIXELS_PER_INCH, heightIn: 945 / CSS_PIXELS_PER_INCH },
  "ISO B5 Portrait": { width: 665, height: 945, widthIn: 665 / CSS_PIXELS_PER_INCH, heightIn: 945 / CSS_PIXELS_PER_INCH },
  "ISO B5 Landscape": { width: 945, height: 665, widthIn: 945 / CSS_PIXELS_PER_INCH, heightIn: 665 / CSS_PIXELS_PER_INCH },
  "ISO B0 Portrait": { width: 3780, height: 5343, widthIn: 3780 / CSS_PIXELS_PER_INCH, heightIn: 5343 / CSS_PIXELS_PER_INCH },
  "ISO B0 Landscape": { width: 5343, height: 3780, widthIn: 5343 / CSS_PIXELS_PER_INCH, heightIn: 3780 / CSS_PIXELS_PER_INCH },
  "ISO B1 Portrait": { width: 2672, height: 3780, widthIn: 2672 / CSS_PIXELS_PER_INCH, heightIn: 3780 / CSS_PIXELS_PER_INCH },
  "ISO B1 Landscape": { width: 3780, height: 2672, widthIn: 3780 / CSS_PIXELS_PER_INCH, heightIn: 2672 / CSS_PIXELS_PER_INCH },
  "ISO B2 Portrait": { width: 1890, height: 2672, widthIn: 1890 / CSS_PIXELS_PER_INCH, heightIn: 2672 / CSS_PIXELS_PER_INCH },
  "ISO B2 Landscape": { width: 2672, height: 1890, widthIn: 2672 / CSS_PIXELS_PER_INCH, heightIn: 1890 / CSS_PIXELS_PER_INCH },
  "ISO B3 Portrait": { width: 1333, height: 1890, widthIn: 1333 / CSS_PIXELS_PER_INCH, heightIn: 1890 / CSS_PIXELS_PER_INCH },
  "ISO B3 Landscape": { width: 1890, height: 1333, widthIn: 1890 / CSS_PIXELS_PER_INCH, heightIn: 1333 / CSS_PIXELS_PER_INCH },
  "ISO B6 Portrait": { width: 472, height: 665, widthIn: 472 / CSS_PIXELS_PER_INCH, heightIn: 665 / CSS_PIXELS_PER_INCH },
  "ISO B6 Landscape": { width: 665, height: 472, widthIn: 665 / CSS_PIXELS_PER_INCH, heightIn: 472 / CSS_PIXELS_PER_INCH },
  "ISO C4 Portrait": { width: 866, height: 1225, widthIn: 866 / CSS_PIXELS_PER_INCH, heightIn: 1225 / CSS_PIXELS_PER_INCH },
  "ISO C4 Landscape": { width: 1225, height: 866, widthIn: 1225 / CSS_PIXELS_PER_INCH, heightIn: 866 / CSS_PIXELS_PER_INCH },
  "ISO C5 Portrait": { width: 612, height: 866, widthIn: 612 / CSS_PIXELS_PER_INCH, heightIn: 866 / CSS_PIXELS_PER_INCH },
  "ISO C5 Landscape": { width: 866, height: 612, widthIn: 866 / CSS_PIXELS_PER_INCH, heightIn: 612 / CSS_PIXELS_PER_INCH },
  "ISO C3 Portrait": { width: 1224, height: 1729, widthIn: 1224 / CSS_PIXELS_PER_INCH, heightIn: 1729 / CSS_PIXELS_PER_INCH },
  "ISO C3 Landscape": { width: 1729, height: 1224, widthIn: 1729 / CSS_PIXELS_PER_INCH, heightIn: 1224 / CSS_PIXELS_PER_INCH },
  "ISO C6 Portrait": { width: 431, height: 612, widthIn: 431 / CSS_PIXELS_PER_INCH, heightIn: 612 / CSS_PIXELS_PER_INCH },
  "ISO C6 Landscape": { width: 612, height: 431, widthIn: 612 / CSS_PIXELS_PER_INCH, heightIn: 431 / CSS_PIXELS_PER_INCH },
  "North American Letter": { width: 816, height: 1056, widthIn: 816 / CSS_PIXELS_PER_INCH, heightIn: 1056 / CSS_PIXELS_PER_INCH },
  "North American Letter Landscape": { width: 1056, height: 816, widthIn: 1056 / CSS_PIXELS_PER_INCH, heightIn: 816 / CSS_PIXELS_PER_INCH },
  "North American Legal": { width: 816, height: 1344, widthIn: 816 / CSS_PIXELS_PER_INCH, heightIn: 1344 / CSS_PIXELS_PER_INCH },
  "North American Legal Landscape": { width: 1344, height: 816, widthIn: 1344 / CSS_PIXELS_PER_INCH, heightIn: 816 / CSS_PIXELS_PER_INCH },
  "North American Tabloid": { width: 1056, height: 1632, widthIn: 1056 / CSS_PIXELS_PER_INCH, heightIn: 1632 / CSS_PIXELS_PER_INCH },
  "North American Tabloid Landscape": { width: 1632, height: 1056, widthIn: 1632 / CSS_PIXELS_PER_INCH, heightIn: 1056 / CSS_PIXELS_PER_INCH },
  "North American Ledger": { width: 1632, height: 1056, widthIn: 1632 / CSS_PIXELS_PER_INCH, heightIn: 1056 / CSS_PIXELS_PER_INCH },
  "North American Ledger Landscape": { width: 1056, height: 1632, widthIn: 1056 / CSS_PIXELS_PER_INCH, heightIn: 1632 / CSS_PIXELS_PER_INCH },
  "North American Executive": { width: 696, height: 1008, widthIn: 696 / CSS_PIXELS_PER_INCH, heightIn: 1008 / CSS_PIXELS_PER_INCH },
  "North American Executive Landscape": { width: 1008, height: 696, widthIn: 1008 / CSS_PIXELS_PER_INCH, heightIn: 696 / CSS_PIXELS_PER_INCH },
  "North American Statement": { width: 528, height: 816, widthIn: 528 / CSS_PIXELS_PER_INCH, heightIn: 816 / CSS_PIXELS_PER_INCH },
  "North American Statement Landscape": { width: 816, height: 528, widthIn: 816 / CSS_PIXELS_PER_INCH, heightIn: 528 / CSS_PIXELS_PER_INCH },
  "YouTube Channel Banner": { width: 2560, height: 1440 },
  "YouTube Profile Image": { width: 800, height: 800 },
  "Facebook Cover": { width: 851, height: 315 },
  "LinkedIn Banner": { width: 1584, height: 396 },
  "X/Twitter Post": { width: 1600, height: 900 },
  "Pinterest Pin": { width: 1000, height: 1500 },
  "Instagram Portrait": { width: 1080, height: 1350 },
  "Facebook Post": { width: 1200, height: 630 },
  "Facebook Square": { width: 1080, height: 1080 },
  "Facebook Story": { width: 1080, height: 1920 },
  "LinkedIn Post": { width: 1200, height: 627 },
  "WhatsApp Status": { width: 1080, height: 1920 },
};

const fontOptions = [
  ...builtInFonts.map((font) => ({ label: font.label, value: font.family, ...font })),
  { label: "Naskh Arabic (legacy project)", value: '"Noto Naskh Arabic", "Traditional Arabic", serif', category: "Arabic", sample: "\u0628\u0650\u0633\u0652\u0645\u0650 \u0627\u0644\u0644\u064e\u0651\u0647\u0650" },
  { label: "Nastaliq Urdu (legacy project)", value: '"Noto Nastaliq Urdu", "Noto Naskh Arabic", serif', category: "Urdu Nastaliq", sample: "\u062e\u0648\u0628\u0635\u0648\u0631\u062a \u0627\u0631\u062f\u0648" },
  { label: "Arial (system font)", value: "Arial, sans-serif", category: "English", sample: "Beautiful Poster Design" },
  { label: "Georgia (system font)", value: "Georgia, serif", category: "English", sample: "Beautiful Poster Design" },
  { label: "Times New Roman (system font)", value: '"Times New Roman", serif', category: "English", sample: "Beautiful Poster Design" },
];
function resolveTextFontFamily(family) {
    return (family ?? fontOptions[0].value)
      .replace(/"Noto Nastaliq Urdu"/g, '"Noto Nastaliq Urdu Variable"');
  }
const proportionalShapeIds = new Set(["circle", "circle-outline", "square", "circle-ornament"]);
const COMPACT_EDITOR_QUERY = "(max-width: 600px), (min-width: 601px) and (max-width: 900px) and (max-height: 500px)";

const textEffectDefaults = {
  color: "#17352c",
  fillMode: "solid",
  imageFillSrc: null,
  imageFillScale: 100,
  imageFillX: 0,
  imageFillY: 0,
  gradientColor1: "#e7c36f",
  gradientColor2: "#fff2c2",
  gradientColor3: "#a97826",
  gradientColor3Enabled: false,
  gradientAngle: 0,
  strokeEnabled: false,
  strokeColor: "#442d0b",
  strokeWidth: 2,
  strokeLineJoin: "round",
  effectStrokeEnabled: false,
  effectStrokeColor: "#17352c",
  effectStrokeWidth: 2,
  effectStrokeOpacity: 100,
  shadowEnabled: false,
  shadowColor: "#000000",
  shadowBlur: 8,
  shadowOffsetX: 2,
  shadowOffsetY: 3,
  shadowOpacity: 65,
  glowEnabled: false,
  glowColor: "#f5ca65",
  glowBlur: 18,
  glowOpacity: 75,
  opacity: 100,
  rotation: 0,
  pivotX: 50,
  pivotY: 50,
  skewX: 0,
  skewY: 0,
};

function createTextDesign(label, sample, colors, strokeColor, options = {}) {
  const [gradientColor1, gradientColor2, gradientColor3] = colors;
  return {
    label,
    sample,
    style: {
      ...textEffectDefaults,
      fillMode: options.fillMode ?? "gradient",
      color: gradientColor1,
      gradientColor1,
      gradientColor2,
      gradientColor3: gradientColor3 ?? gradientColor2,
      gradientColor3Enabled: Boolean(gradientColor3),
      gradientAngle: options.gradientAngle ?? 90,
      strokeEnabled: options.strokeEnabled ?? true,
      strokeColor,
      strokeWidth: options.strokeWidth ?? 1.2,
      shadowEnabled: options.shadowEnabled ?? true,
      shadowColor: options.shadowColor ?? "#17130b",
      shadowBlur: options.shadowBlur ?? 8,
      shadowOffsetX: options.shadowOffsetX ?? 1,
      shadowOffsetY: options.shadowOffsetY ?? 3,
      shadowOpacity: options.shadowOpacity ?? 65,
      glowEnabled: options.glowEnabled ?? false,
      glowColor: options.glowColor ?? gradientColor1,
      glowBlur: options.glowBlur ?? 18,
      glowOpacity: options.glowOpacity ?? 75,
      opacity: 100,
      fontFamily: options.fontFamily ?? fontOptions[0].value,
      fontSize: options.fontSize ?? 36,
      bold: options.bold ?? true,
      italic: options.italic ?? false,
      letterSpacing: options.letterSpacing ?? 0,
      lineHeight: options.lineHeight ?? 1.25,
    },
  };
}

const textDesigns = [
  createTextDesign("Gold Islamic", "بسم اللہ الرحمن الرحیم", ["#fff0b0", "#bd8124", "#f6d979"], "#5b3a10", { gradientAngle: 90, shadowBlur: 10, shadowOffsetY: 4 }),
  createTextDesign("Royal Gold", "محمد ﷺ", ["#fff7c2", "#b77714", "#f2cd66"], "#211708", { strokeWidth: 2, shadowBlur: 14, shadowOpacity: 78 }),
  createTextDesign("Green Islamic", "الحمد لله", ["#e5ffc3", "#347748", "#d9b964"], "#b68b39", { gradientAngle: 70, glowEnabled: true, glowColor: "#8bcf78", glowBlur: 14 }),
  createTextDesign("Emerald Gold", "سبحان الله", ["#d9fff0", "#00835a", "#f4d27b"], "#b78a36", { gradientAngle: 65, glowEnabled: true, glowColor: "#4cc98a", glowBlur: 12 }),
  createTextDesign("White Glow", "جمعہ مبارک", ["#ffffff", "#fffaf0"], "#dce9e4", { fillMode: "solid", strokeWidth: 0.8, shadowColor: "#153329", shadowBlur: 7, shadowOffsetY: 3, shadowOpacity: 45, glowEnabled: true, glowColor: "#ffffff", glowBlur: 22, glowOpacity: 85 }),
  createTextDesign("Golden Glow", "رمضان كريم", ["#fff2b7", "#b87915", "#ffe184"], "#5a3a10", { glowEnabled: true, glowColor: "#ffdc79", glowBlur: 20, shadowBlur: 9 }),
  createTextDesign("Red Gold", "عید مبارک", ["#ffe1a2", "#b73429", "#f0bf75"], "#611e18", { gradientAngle: 100, shadowColor: "#260a08", shadowBlur: 10, shadowOpacity: 70 }),
  createTextDesign("Blue Silver", "السلام عليكم", ["#ffffff", "#8ab7db", "#d6e7f4"], "#254766", { glowEnabled: true, glowColor: "#8acaff", glowBlur: 16, glowOpacity: 65, shadowColor: "#102c45" }),
  createTextDesign("Mosque Style", "لا إله إلا الله", ["#f1eccb", "#547761", "#d6b55f"], "#233d30", { gradientAngle: 80, shadowColor: "#12231a", shadowBlur: 12 }),
  createTextDesign("Ramadan Style", "رمضان كريم", ["#f5f2bd", "#176448", "#d7b65d"], "#173d2c", { glowEnabled: true, glowColor: "#b7d57c", glowBlur: 15 }),
  createTextDesign("Eid Style", "عيد مبارك", ["#fff0b0", "#43865a", "#e8c467"], "#315534", { glowEnabled: true, glowColor: "#f2d27a", glowBlur: 16 }),
  createTextDesign("Jummah Style", "جمعہ مبارک", ["#ffffff", "#78a77f", "#e4c876"], "#24563e", { glowEnabled: true, glowColor: "#d2e9d2", glowBlur: 12 }),
  createTextDesign("Elegant Arabic", "بسم الله الرحمن الرحيم", ["#fff4d5", "#c39a4b"], "#674817", { fontFamily: fontOptions[0].value, fontSize: 34, bold: false, strokeWidth: 0.8, shadowBlur: 5, shadowOffsetY: 2 }),
  createTextDesign("Luxury Islamic", "الله أكبر", ["#fff2c0", "#9f6b1a", "#e9c66d"], "#20190e", { strokeWidth: 2, shadowBlur: 15, shadowOffsetY: 5, shadowOpacity: 78 }),
  createTextDesign("Royal Nastaliq", "عید میلاد النبی ﷺ", ["#fff0b0", "#b57b21", "#f2d788"], "#49300d", { fontFamily: fontOptions[1].value, fontSize: 40, strokeWidth: 1.5, shadowBlur: 10, shadowOffsetY: 4 }),
  createTextDesign("Islamic Calligraphy", "اللهم صل على محمد", ["#fff1c9", "#856b36", "#e5d39b"], "#4a3b20", { fontFamily: fontOptions[0].value, fontSize: 34, bold: false, strokeWidth: 0.8, shadowBlur: 7 }),
  createTextDesign("Golden 3D", "سبحان الله", ["#fff2b0", "#c28b22", "#fff1a7"], "#523510", { strokeWidth: 3, shadowBlur: 16, shadowOffsetY: 6, shadowOpacity: 82 }),
  createTextDesign("White Gold", "يا رحمن", ["#ffffff", "#dbc17d", "#fff6d6"], "#8d7135", { glowEnabled: true, glowColor: "#fff0bb", glowBlur: 12, shadowBlur: 8 }),
  createTextDesign("Green Gold", "سبحان الله", ["#f2ffcf", "#2d7652", "#e3c16b"], "#b18b3c", { gradientAngle: 75, glowEnabled: true, glowColor: "#a2d37e", glowBlur: 12 }),
  createTextDesign("Black Gold", "الحمد لله", ["#fff0a8", "#55401d", "#d7ae4c"], "#17130c", { gradientAngle: 90, strokeWidth: 1.8, shadowColor: "#000000", shadowBlur: 13, shadowOpacity: 78 }),
];

const backgroundGradientPresets = [
  { label: "Gold", colors: ["#28170a", "#bd8b35", "#fae7a7"] },
  { label: "Green", colors: ["#09271f", "#17684a", "#d1b36b"] },
  { label: "Emerald", colors: ["#052b25", "#07805a", "#b8d987"] },
  { label: "Blue", colors: ["#101d38", "#326f9c", "#b5d2e3"] },
  { label: "Purple", colors: ["#20152f", "#684c78", "#d7b9d1"] },
  { label: "Red", colors: ["#391512", "#a23b31", "#e9b66e"] },
  { label: "Black & Gold", colors: ["#080909", "#342719", "#d8b665"] },
  { label: "Green & Gold", colors: ["#0a2d24", "#286d4a", "#e4c26c"] },
  { label: "Blue & Silver", colors: ["#111b2c", "#456078", "#e0e7eb"] },
];

const islamicBackgrounds = [
  { id: "green-mosque", label: "Green Islamic Mosque", colors: ["#071f1b", "#17634b", "#d9bd72"], motif: "mosque" },
  { id: "gold-mosque", label: "Gold Mosque", colors: ["#21180d", "#7e5720", "#f1d995"], motif: "mosque" },
  { id: "ramadan-lantern", label: "Ramadan Lantern", colors: ["#10182c", "#382b43", "#ecc36b"], motif: "lantern" },
  { id: "crescent-stars", label: "Crescent Moon & Stars", colors: ["#0b1932", "#21496b", "#f1d47f"], motif: "crescent" },
  { id: "geometric-pattern", label: "Islamic Geometric Pattern", colors: ["#0d2927", "#286458", "#c6a961"], motif: "geometric" },
  { id: "elegant-green-gold", label: "Elegant Green & Gold", colors: ["#10261f", "#31704b", "#ddbf72"], motif: "arabesque" },
  { id: "black-gold-islamic", label: "Black & Gold Islamic", colors: ["#0a0a0b", "#3a2a17", "#e7c66d"], motif: "geometric" },
  { id: "blue-mosque", label: "Blue Mosque", colors: ["#101b34", "#35779a", "#e8d398"], motif: "mosque" },
  { id: "royal-islamic-gold", label: "Royal Islamic Gold", colors: ["#20152f", "#63413d", "#f2d17c"], motif: "arch" },
  { id: "green-dome", label: "Green Dome Style", colors: ["#08251f", "#287a59", "#ddc276"], motif: "dome" },
  { id: "masjid-silhouette", label: "Masjid Silhouette", colors: ["#0d182d", "#344b6a", "#dfbd68"], motif: "mosque" },
  { id: "islamic-arch", label: "Islamic Arch", colors: ["#14312b", "#397264", "#dfc37a"], motif: "arch" },
  { id: "quran-book", label: "Quran / Islamic Book Style", colors: ["#281b14", "#73543a", "#e5cc88"], motif: "book" },
  { id: "golden-arabesque", label: "Golden Arabesque Pattern", colors: ["#281b0c", "#74501d", "#f0d17b"], motif: "arabesque" },
  { id: "emerald-pattern", label: "Emerald Islamic Pattern", colors: ["#06251f", "#087456", "#b8d991"], motif: "geometric" },
  { id: "blue-ornament", label: "Blue Islamic Ornament", colors: ["#101f34", "#27647d", "#d8c17c"], motif: "arabesque" },
  { id: "ramadan-night", label: "Ramadan Night", colors: ["#0a1025", "#302245", "#f0c566"], motif: "lantern" },
  { id: "eid-islamic", label: "Eid Islamic", colors: ["#10271e", "#4b7745", "#e5c875"], motif: "crescent" },
  { id: "jummah-islamic", label: "Jummah Islamic", colors: ["#082e27", "#277357", "#ece1bc"], motif: "arch" },
  { id: "luxury-islamic", label: "Luxury Islamic Background", colors: ["#111018", "#40304a", "#e8c978"], motif: "arabesque" },
];

function getIslamicBackgroundSvg(design) {
  const [dark, middle, accent] = design.colors;
  const motifs = {
    mosque: `<g fill="${dark}" opacity=".78"><path d="M0 840h1080v240H0zM130 840V550q0-120 115-170 115 50 115 170v290zm290 0V470q0-155 120-220 120 65 120 220v370zm300 0V550q0-120 115-170 115 50 115 170v290z"/><path d="M220 380V245h50v135m315-155V90h40v135m320 155V245h50v135"/></g><g fill="none" stroke="${accent}" stroke-width="8" opacity=".75"><path d="M80 840h920M170 840V560q0-75 75-112 75 37 75 112v280m230 0V480q0-112 90-162 90 50 90 162v360m150 0V560q0-75 75-112 75 37 75 112v280"/></g>`,
    lantern: `<g stroke="${accent}" fill="none" stroke-width="10" opacity=".86"><path d="M280 0v170m0 0-46 38 18 250 28 52 28-52 18-250zm520 0v170m0 0-46 38 18 250 28 52 28-52 18-250z"/><path d="M245 208h70m-58 250h46m442-250h70m-58 250h46" stroke-width="7"/><path d="M280 165v25m520-25v25"/></g><g fill="${accent}" opacity=".3"><path d="m280 520 110 230H170zm520 0 110 230H690z"/></g>`,
    crescent: `<g fill="${accent}" opacity=".9"><path d="M740 170a175 175 0 1 0 150 280 205 205 0 1 1-150-280z"/><path d="m350 220 18 48 52 2-40 34 14 50-44-28-44 28 14-50-40-34 52-2zm400 320 13 34 37 2-29 24 10 36-31-20-31 20 10-36-29-24 37-2zM180 485l12 32 34 1-27 22 9 33-28-18-28 18 9-33-27-22 34-1z"/></g>`,
    geometric: `<g fill="none" stroke="${accent}" stroke-width="9" opacity=".7"><path d="m540 230 95 95 135 0 0 135 95 95-95 95 0 135-135 0-95 95-95-95-135 0 0-135-95-95 95-95 0-135 135 0z"/><path d="m540 340 70 70 100 0 0 100 70 70-70 70 0 100-100 0-70 70-70-70-100 0 0-100-70-70 70-70 0-100 100 0z"/><circle cx="540" cy="540" r="235"/><circle cx="540" cy="540" r="125"/></g>`,
    arch: `<g fill="none" stroke="${accent}" opacity=".78"><path stroke-width="16" d="M180 1080V470Q180 180 540 120q360 60 360 350v610M250 1080V480Q250 250 540 205q290 45 290 275v600"/><path stroke-width="5" d="M310 1080V500q0-185 230-230 230 45 230 230v580M80 1080V550m920 530V550"/></g><g fill="${accent}" opacity=".86"><path d="m540 85 24 48 53 8-38 37 9 53-48-25-48 25 9-53-38-37 53-8z"/></g>`,
    book: `<g fill="none" stroke="${accent}" stroke-width="12" stroke-linejoin="round" opacity=".86"><path d="M190 420q170-80 350 20v390q-180-105-350-20zM890 420q-170-80-350 20v390q180-105 350-20z"/><path d="M540 440v390M260 485q130-35 220 12m-220 60q130-35 220 12m340-84q-130-35-220 12m220 60q-130-35-220 12" stroke-width="7"/><path d="M370 850h340l-170 100z"/></g>`,
    arabesque: `<g fill="none" stroke="${accent}" stroke-width="9" opacity=".72"><path d="M0 540q180-280 360 0t360 0 360 0M0 620q180 280 360 0t360 0 360 0M540 120c-150 120-150 250 0 360 150-110 150-240 0-360zm0 840c-150-120-150-250 0-360 150 110 150 240 0 360z"/><circle cx="540" cy="540" r="220"/><circle cx="540" cy="540" r="150"/></g><g fill="${accent}" opacity=".78"><circle cx="540" cy="540" r="34"/><circle cx="100" cy="130" r="12"/><circle cx="980" cy="130" r="12"/><circle cx="100" cy="950" r="12"/><circle cx="980" cy="950" r="12"/></g>`,
    dome: `<g fill="none" stroke="${accent}" stroke-width="13" opacity=".86"><path d="M180 1030V600q0-270 360-410 360 140 360 410v430M265 1030V600q0-205 275-315 275 110 275 315v430"/><path d="M540 190V95m-35 35h70M440 1030V660q0-105 100-155 100 50 100 155v370"/></g><g fill="${accent}" opacity=".4"><path d="M180 600q0-270 360-410 360 140 360 410-360-85-720 0z"/></g>`,
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset=".55" stop-color="${middle}"/><stop offset="1" stop-color="${dark}"/></linearGradient><pattern id="tile" width="180" height="180" patternUnits="userSpaceOnUse"><path d="m90 5 25 60 60 25-60 25-25 60-25-60-60-25 60-25zM90 42l13 35 35 13-35 13-13 35-13-35-35-13 35-13z" fill="none" stroke="${accent}" stroke-width="3" opacity=".52"/><circle cx="90" cy="90" r="5" fill="${accent}"/></pattern><radialGradient id="glow"><stop stop-color="${accent}" stop-opacity=".28"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="1080" height="1080" fill="url(#bg)"/><rect width="1080" height="1080" fill="url(#tile)" opacity=".55"/><ellipse cx="540" cy="430" rx="500" ry="440" fill="url(#glow)"/>${motifs[design.motif] ?? motifs.geometric}<path d="M35 35h145M35 35v145m865-145h145v145M35 900v145h145m720 0h145V900" fill="none" stroke="${accent}" stroke-width="7" opacity=".72"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function getCssBackgroundGradient(colors, angle) {
  const stops = colors.map((color, index) => `${color} ${(index / (colors.length - 1)) * 100}%`).join(", ");
  return `linear-gradient(${90 + angle}deg, ${stops})`;
}

const islamicShapes = [
  { id: "arch", label: "Islamic Arch · محراب", svg: '<path d="M14 94V45a36 36 0 0 1 72 0v49M8 94h84M24 94V47a26 26 0 0 1 52 0v47" fill="none" stroke="currentColor" stroke-width="3"/>' },
  { id: "dome", label: "Mosque Dome · گنبد", svg: '<path d="M12 88V55a38 38 0 0 1 76 0v33H12Z"/><path d="M50 17V8m-5 9h10" fill="none" stroke="currentColor" stroke-width="3"/>' },
  { id: "crescent", label: "Crescent Moon · ہلال", svg: '<path d="M62 9a42 42 0 1 0 28 74A35 35 0 0 1 62 9Z"/>' },
  { id: "star", label: "Star · ستارہ", svg: '<polygon points="50,5 61,38 96,38 68,58 79,92 50,71 21,92 32,58 4,38 39,38"/>' },
  { id: "star-eight", label: "8 Point Islamic Star", svg: '<polygon points="50,4 59,36 82,17 64,41 96,50 64,59 82,83 59,64 50,96 41,64 18,83 36,59 4,50 36,41 18,17 41,36"/>' },
  { id: "star-six", label: "6 Point Star", svg: '<polygon points="50,4 60,34 86,18 68,43 96,50 68,57 86,82 60,66 50,96 40,66 14,82 32,57 4,50 32,43 14,18 40,34"/>' },
  { id: "geometric", label: "Geometric Islamic Pattern", svg: '<path d="M50 5 61 28 84 16 72 39 95 50 72 61 84 84 61 72 50 95 39 72 16 84 28 61 5 50 28 39 16 16 39 28Z" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="50" r="19" fill="none" stroke="currentColor" stroke-width="3"/><path d="M50 5v26m0 38v26M5 50h26m38 0h26M18 18l19 19m26 26 19 19m0-64L63 37M37 63 18 82" fill="none" stroke="currentColor" stroke-width="2"/>' },
  { id: "ornament", label: "Islamic Ornament", svg: '<path d="M50 8c12 14 12 22 0 30-12-8-12-16 0-30Zm0 76c-12-14-12-22 0-30 12 8 12 16 0 30ZM8 50c14-12 22-12 30 0-8 12-16 12-30 0Zm76 0c-14 12-22 12-30 0 8-12 16-12 30 0Z"/><circle cx="50" cy="50" r="10"/><circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" stroke-width="2"/>' },
  { id: "corner", label: "Decorative Corner", svg: '<path d="M10 90V10h80M20 90V20h70M10 54c24 0 44-20 44-44M20 64c19 0 34-15 34-34M33 10c0 10 7 17 17 17M10 33c10 0 17 7 17 17" fill="none" stroke="currentColor" stroke-width="3"/><path d="m54 10 8 8-8 8-8-8Zm-44 44 8-8 8 8-8 8Z"/>' },
  { id: "divider", label: "Islamic Divider / Separator", svg: '<path d="M5 50h31m28 0h31" fill="none" stroke="currentColor" stroke-width="3"/><path d="m50 30 20 20-20 20-20-20Z"/><path d="m18 42 8 8-8 8-8-8Zm64 0 8 8-8 8-8-8Z"/>' },
  { id: "minaret", label: "Mosque Minaret", svg: '<path d="M34 91V38h32v53M27 91h46M38 38a12 12 0 0 1 24 0M42 26a8 8 0 0 1 16 0M50 26V12m-4 0h8M40 51h20M40 63h20M40 75h20" fill="none" stroke="currentColor" stroke-width="4"/><path d="M50 4 56 12H44Z"/>' },
  { id: "mosque", label: "Mosque Silhouette", svg: '<path d="M8 88V54l14-12 14 12v34H8Zm30 0V49l12-13 12 13v39H38Zm30 0V54l14-12 10 12v34H68ZM4 88h92v7H4ZM18 40V27a4 4 0 0 1 8 0v13m20-6V21a4 4 0 0 1 8 0v13m20 6V27a4 4 0 0 1 8 0v13"/><path d="M12 60h5v8h-5zm12 0h5v8h-5zm20 0h5v8h-5zm12 0h5v8h-5zm20 0h5v8h-5zm10 0h5v8h-5z" fill="#fff"/>' },
  { id: "frame", label: "Arabic-style Decorative Frame", svg: '<path d="M12 92V37Q12 10 50 10t38 27v55H72V38q0-17-22-17T28 38v54Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12 92h76M20 82h60" fill="none" stroke="currentColor" stroke-width="2"/><path d="m50 3 5 7-5 7-5-7Zm-38 82 5 7-5 7-5-7Zm76 0 5 7-5 7-5-7Z"/>' },
  { id: "circle-ornament", label: "Circle Ornament", svg: '<circle cx="50" cy="50" r="31" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="50" r="21" fill="none" stroke="currentColor" stroke-width="2"/><path d="M50 4 57 19 50 25 43 19Zm0 92 7-15-7-6-7 6ZM4 50l15-7 6 7-6 7Zm92 0-15-7-6 7 6 7ZM17 17l16 7-1 9-9 1Zm66 66-16-7 1-9 9-1Zm0-66-16 7 1 9 9 1Zm-66 66 16-7-1-9-9-1Z"/>' },
  { id: "rounded-frame", label: "Rounded Islamic Frame", svg: '<path d="M20 92V47Q20 20 50 20t30 27v45H68V47q0-15-18-15T32 47v45Zm-8-10h12m52 0h12M12 92h76" fill="none" stroke="currentColor" stroke-width="3"/><path d="m50 7 6 8-6 8-6-8Z"/>' },
  { id: "floral", label: "Floral Islamic Ornament", svg: '<path d="M50 50C28 42 29 20 50 8c21 12 22 34 0 42Zm0 0c8-22 30-21 42 0-12 21-34 22-42 0Zm0 0c22 8 21 30 0 42-21-12-22-34 0-42Zm0 0c-8 22-30 21-42 0 12-21 34-22 42 0Z"/><circle cx="50" cy="50" r="9"/><path d="M50 8V3m42 47h5M50 92v5M8 50H3" fill="none" stroke="currentColor" stroke-width="3"/>' },
];

const resizeCorners = [
  { id: "top-left", label: "top left", opposite: "bottom-right" },
  { id: "top-center", label: "top", opposite: "bottom-center" },
  { id: "top-right", label: "top right", opposite: "bottom-left" },
  { id: "right-center", label: "right", opposite: "left-center" },
  { id: "bottom-left", label: "bottom left", opposite: "top-right" },
  { id: "bottom-center", label: "bottom", opposite: "top-center" },
  { id: "bottom-right", label: "bottom right", opposite: "top-left" },
  { id: "left-center", label: "left", opposite: "right-center" },
];
const primitiveVectorShapes = ["rectangle", "ellipse", "polygon"];

function getShapeSvgMarkup(shape, color) {
  const definition = islamicShapes.find((item) => item.id === shape);
  if (!definition) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" color="${color}" fill="currentColor">${definition.svg}</svg>`;
}

function getShapeClipMarkup(shape) {
  const definition = islamicShapes.find((item) => item.id === shape);
  if (!definition) return null;
  const tags = definition.svg.match(/<[^>]+>/g) ?? [];
  const filled = tags.filter((tag) => !tag.includes('fill="none"')).join("");
  return filled || null;
}

function colorWithOpacity(color, opacity) {
  const hex = color.replace("#", "");
  const normalized = hex.length === 3 ? [...hex].map((part) => `${part}${part}`).join("") : hex;
  const value = Number.parseInt(normalized, 16);
  if (Number.isNaN(value)) return color;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${opacity / 100})`;
}

function getObjectGradientStops(object) {
  if (Array.isArray(object?.gradientStops) && object.gradientStops.length >= 2) {
    return object.gradientStops.map((stop, index) => ({ offset: Math.max(0, Math.min(100, Number(stop.offset) || 0)), color: stop.color ?? (index === 0 ? object.gradientColor1 : object.gradientColor2) ?? object.color ?? "#000000", opacity: Math.max(0, Math.min(100, Number(stop.opacity ?? 100))) }));
  }
  const colors = [object?.gradientColor1 ?? object?.color ?? "#e7c36f"];
  if (object?.gradientColor3Enabled) colors.push(object.gradientColor3 ?? "#ffffff");
  colors.push(object?.gradientColor2 ?? "#a97826");
  return colors.map((color, index) => ({ offset: index / (colors.length - 1) * 100, color, opacity: 100 }));
}

function gradientTypeIsConic(object) {
  return object?.gradientType === "conic" || object?.gradientType === "conical";
}

function gradientTypeIsRadial(object) {
  return object?.gradientType === "radial" || object?.gradientType === "ellipse";
}

function gradientTypeIsRectangular(object) {
  return object?.gradientType === "rectangular" || object?.gradientType === "square";
}

function gradientSvgDefs(object, id) {
  const stops = getObjectGradientStops(object).map((stop) => (
    <stop key={stop.offset} offset={`${stop.offset}%`} stopColor={stop.color} stopOpacity={(stop.opacity ?? 100) / 100} />
  ));
  if (gradientTypeIsConic(object)) {
    return <conicGradient id={id} gradientTransform={`rotate(${object.gradientAngle ?? 0} 0.5 0.5)`}>{stops}</conicGradient>;
  }
  if (gradientTypeIsRadial(object)) {
    if (object?.gradientType === "ellipse") {
      const cx = object.gradientCx ?? 50;
      const cy = object.gradientCy ?? 50;
      const rx = object.gradientRadius ?? 70;
      const ry = object.gradientRadiusY ?? object.gradientRadius ?? 70;
      return <radialGradient id={id} cx={`${cx}%`} cy={`${cy}%`} r={`${rx}%`} gradientTransform={`rotate(${object.gradientAngle ?? 0} ${cx} ${cy}) scale(1 ${ry / rx})`}>{stops}</radialGradient>;
    }
    const cx = object.gradientCx ?? 50;
    const cy = object.gradientCy ?? 50;
    const r = object.gradientRadius ?? 70;
    return <radialGradient id={id} cx={`${cx}%`} cy={`${cy}%`} r={`${r}%`}>{stops}</radialGradient>;
  }
  if (gradientTypeIsRectangular(object)) {
    return <linearGradient id={id} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox" gradientTransform={`rotate(${object.gradientAngle ?? 0} 0.5 0.5)`}>{stops}</linearGradient>;
  }
  if (object.gradientStart && object.gradientEnd) {
    return <linearGradient id={id} x1={`${object.gradientStart.x}%`} y1={`${object.gradientStart.y}%`} x2={`${object.gradientEnd.x}%`} y2={`${object.gradientEnd.y}%`} gradientUnits="objectBoundingBox">{stops}</linearGradient>;
  }
  return <linearGradient id={id} x1="0" y1="0" x2="1" y2="0" gradientTransform={`rotate(${object.gradientAngle ?? 0} 0.5 0.5)`}>{stops}</linearGradient>;
}

function createObjectCanvasGradient(context, object) {
  const stops = getObjectGradientStops(object);
  const angle = ((object.gradientAngle ?? 0) * Math.PI) / 180;
  if (gradientTypeIsConic(object) && typeof context.createConicGradient === "function") {
    const gradient = context.createConicGradient(angle, 50, 50);
    stops.forEach((stop) => gradient.addColorStop(Math.max(0, Math.min(1, stop.offset / 100)), colorWithOpacity(stop.color, stop.opacity)));
    return gradient;
  }
  if (gradientTypeIsRadial(object)) {
    const cx = object.gradientCx ?? 50;
    const cy = object.gradientCy ?? 50;
    const r = object.gradientRadius ?? 70;
    // Canvas 2D radial gradients are circular; true elliptical geometry is
    // rendered by the SVG gradient defs (and SVG export) via gradientTransform.
    return context.createRadialGradient(cx, cy, 0, cx, cy, r);
  }
  if (!gradientTypeIsRectangular(object) && object.gradientStart && object.gradientEnd) {
    const gradient = context.createLinearGradient(object.gradientStart.x, object.gradientStart.y, object.gradientEnd.x, object.gradientEnd.y);
    stops.forEach((stop) => gradient.addColorStop(Math.max(0, Math.min(1, stop.offset / 100)), colorWithOpacity(stop.color, stop.opacity)));
    return gradient;
  }
  const gradient = context.createLinearGradient(0, 0, 100, 0);
  const dx = Math.cos(angle) * 70;
  const dy = Math.sin(angle) * 70;
  if (gradientTypeIsRectangular(object)) {
    // Rectangular gradient: linear across the bounding box from corner to corner.
    gradient.addColorStop && stops.forEach((stop) => gradient.addColorStop(Math.max(0, Math.min(1, stop.offset / 100)), colorWithOpacity(stop.color, stop.opacity)));
    return gradient;
  }
  return (() => {
    const linear = context.createLinearGradient(50 - dx, 50 - dy, 50 + dx, 50 + dy);
    stops.forEach((stop) => linear.addColorStop(Math.max(0, Math.min(1, stop.offset / 100)), colorWithOpacity(stop.color, stop.opacity)));
    return linear;
  })();
}

function getTextTypographyStyle(object) {
  return {
    fontSize: `${object.fontSize}px`,
    fontWeight: object.fontWeight ?? (object.bold ? 700 : 400),
    fontStyle: object.italic ? "italic" : "normal",
    textAlign: object.align,
    fontFamily: resolveTextFontFamily(object.fontFamily),
    lineHeight: object.lineHeight ?? 1.25,
    letterSpacing: `${object.letterSpacing ?? 0}px`,
    wordSpacing: `${object.wordSpacing ?? 0}px`,
    whiteSpace: "pre-wrap",
  };
}

function getTextPreviewStyle(object) {
  const style = {
    ...getTextTypographyStyle(object),
    color: object.color ?? textEffectDefaults.color,
    opacity: (object.fillOpacity ?? 100) / 100,
  };
  if (object.fillMode === "image" && object.imageFillSrc) {
    const scale = object.imageFillScale ?? 100;
    style.backgroundImage = `url("${resolveDisplayImageSource(object.imageFillSrc)}")`;
    style.backgroundSize = `${scale}% ${scale}%`;
    style.backgroundPosition = `${50 + (object.imageFillX ?? 0)}% ${50 + (object.imageFillY ?? 0)}%`;
    style.backgroundRepeat = "no-repeat";
    style.backgroundClip = "text";
    style.WebkitBackgroundClip = "text";
    style.WebkitTextFillColor = "transparent";
  } else if (object.fillMode === "gradient") {
    const stops = getObjectGradientStops(object).map((stop) => `${colorWithOpacity(stop.color, stop.opacity)} ${stop.offset}%`).join(", ");
    style.backgroundImage = object.gradientType === "radial"
      ? `radial-gradient(circle, ${stops})`
      : `linear-gradient(${90 + (object.gradientAngle ?? 0)}deg, ${stops})`;
    style.backgroundClip = "text";
    style.WebkitBackgroundClip = "text";
    style.WebkitTextFillColor = "transparent";
  }
  if (object.strokeEnabled) {
    style.WebkitTextStroke = `${object.strokeWidth ?? 0}px ${object.strokeColor ?? "#442d0b"}`;
    style.paintOrder = "stroke fill";
  }
  const shadows = [];
  if (object.shadowEnabled) {
    shadows.push(`${object.shadowOffsetX ?? 0}px ${object.shadowOffsetY ?? 0}px ${object.shadowBlur ?? 0}px ${colorWithOpacity(object.shadowColor ?? "#000000", object.shadowOpacity ?? 65)}`);
  }
  if (object.glowEnabled) {
    shadows.push(`0 0 ${object.glowBlur ?? 0}px ${colorWithOpacity(object.glowColor ?? "#f5ca65", object.glowOpacity ?? 75)}`);
  }
  if (shadows.length) style.textShadow = shadows.join(", ");
  return style;
}

function getTextShadowPreviewStyle(object) {
  const shadows = [];

  if (object.shadowEnabled) {
    shadows.push(`${object.shadowOffsetX ?? 0}px ${object.shadowOffsetY ?? 0}px ${object.shadowBlur ?? 0}px ${colorWithOpacity(object.shadowColor ?? "#000000", object.shadowOpacity ?? 65)}`);
  }

  if (object.glowEnabled) {
    shadows.push(`0 0 ${object.glowBlur ?? 0}px ${colorWithOpacity(object.glowColor ?? "#f5ca65", object.glowOpacity ?? 75)}`);
  }

  return {
    ...getTextTypographyStyle(object),
    color: "transparent",
    WebkitTextFillColor: "transparent",
    WebkitTextStroke: "0 transparent",
    opacity: 1,
    backgroundImage: "none",
    backgroundClip: "border-box",
    WebkitBackgroundClip: "border-box",
    textShadow: shadows.join(", "),
    pointerEvents: "none",
  };
}
function getTextStrokeStyle(object) {
  const width = Math.max(0, Number(object.strokeWidth ?? 0));
  const color = colorWithOpacity(object.strokeColor ?? "#442d0b", object.strokeOpacity ?? 100);
  const rounded = (object.strokeLineJoin ?? "round") === "round";
  const roundShadows = [];

  if (object.strokeEnabled && rounded && width > 0) {
    const rings = Math.max(1, Math.ceil(width));
    const angles = 32;

    for (let ring = 1; ring <= rings; ring += 1) {
      const radius = (width * ring) / rings;

      for (let angleIndex = 0; angleIndex < angles; angleIndex += 1) {
        const angle = (angleIndex * Math.PI * 2) / angles;
        const x = (Math.cos(angle) * radius).toFixed(2);
        const y = (Math.sin(angle) * radius).toFixed(2);
        roundShadows.push(`${x}px ${y}px 0 ${color}`);
      }
    }
  }

  return {
    ...getTextTypographyStyle(object),
    color: "transparent",
    WebkitTextFillColor: "transparent",
    WebkitTextStroke: object.strokeEnabled && !rounded
      ? `${width}px ${color}`
      : "0 transparent",
    paintOrder: "normal",
    opacity: 1,
    textShadow: rounded ? roundShadows.join(", ") : "none",
    backgroundImage: "none",
    pointerEvents: "none",
  };
}
function getTextDesignPreviewStyle(design) {
  const style = design.style;
  return getTextPreviewStyle({
    ...style,
    fontSize: 23,
    strokeWidth: (style.strokeWidth ?? 0) * 0.7,
    shadowBlur: (style.shadowBlur ?? 0) * 0.45,
    shadowOffsetX: (style.shadowOffsetX ?? 0) * 0.45,
    shadowOffsetY: (style.shadowOffsetY ?? 0) * 0.45,
    glowBlur: (style.glowBlur ?? 0) * 0.45,
    letterSpacing: 0,
    lineHeight: 1.1,
  });
}

function wrapCanvasText(context, text, maxWidth) {
  return text.split(/\r?\n/).flatMap((paragraph) => {
    const words = paragraph.split(/(\s+)/).filter(Boolean);
    if (!words.length) return [""];
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const candidate = line + word;
      if (line.trim() && context.measureText(candidate).width > maxWidth) {
        lines.push(line.trimEnd());
        line = word.trimStart();
      } else {
        line = candidate;
      }
    });
    lines.push(line.trimEnd());
    return lines;
  });
}

function createTextImageMask(object, image, lines, maxWidth, lineOffset, scaleX) {
  if (!image || !lines.length) return null;
  const fontSize = object.fontSize * scaleX;
  const width = Math.max(1, Math.ceil(maxWidth));
  const height = Math.max(1, Math.ceil(fontSize * 2 + (lines.length - 1) * lineOffset));
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const maskContext = mask.getContext("2d");
  maskContext.font = `${object.italic ? "italic " : ""}${object.fontWeight ?? (object.bold ? 700 : 400)} ${fontSize}px ${resolveTextFontFamily(object.fontFamily)}`;
  maskContext.textAlign = object.align ?? "center";
  maskContext.textBaseline = "middle";
  maskContext.direction = object.direction === "auto"
    ? (/\u0600-\u06ff/.test(object.text) ? "rtl" : "ltr")
    : object.direction ?? "ltr";
  if ("letterSpacing" in maskContext) maskContext.letterSpacing = `${(object.letterSpacing ?? 0) * scaleX}px`;
  if ("wordSpacing" in maskContext) maskContext.wordSpacing = `${(object.wordSpacing ?? 0) * scaleX}px`;
  maskContext.fillStyle = "#ffffff";
  const textX = object.align === "left" ? 0 : object.align === "right" ? width : width / 2;
  lines.forEach((line, index) => maskContext.fillText(line, textX, fontSize + index * lineOffset));

  const scale = (object.imageFillScale ?? 100) / 100;
  const imageWidth = width * scale;
  const imageHeight = height * scale;
  const imageX = (width - imageWidth) * (0.5 + (object.imageFillX ?? 0) / 100);
  const imageY = (height - imageHeight) * (0.5 + (object.imageFillY ?? 0) / 100);
  maskContext.globalCompositeOperation = "source-in";
  maskContext.drawImage(image, imageX, imageY, imageWidth, imageHeight);
  return mask;
}

function drawTextInnerShadow(context, object, lines, maxWidth, lineOffset, scaleX, anchorX) {
  if (!object.innerShadowEnabled || !lines.length) return;
  const fontSize = object.fontSize * scaleX;
  const width = Math.max(1, Math.ceil(maxWidth));
  const height = Math.max(1, Math.ceil(fontSize * 2 + (lines.length - 1) * lineOffset));
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const maskContext = mask.getContext("2d");
  maskContext.font = `${object.italic ? "italic " : ""}${object.fontWeight ?? (object.bold ? 700 : 400)} ${fontSize}px ${resolveTextFontFamily(object.fontFamily)}`;
  maskContext.textAlign = object.align ?? "center";
  maskContext.textBaseline = "middle";
  maskContext.direction = object.direction === "auto" ? (/\u0600-\u06ff/.test(object.text) ? "rtl" : "ltr") : object.direction ?? "ltr";
  if ("letterSpacing" in maskContext) maskContext.letterSpacing = `${(object.letterSpacing ?? 0) * scaleX}px`;
  if ("wordSpacing" in maskContext) maskContext.wordSpacing = `${(object.wordSpacing ?? 0) * scaleX}px`;
  maskContext.fillStyle = "#fff";
  lines.forEach((line, index) => maskContext.fillText(line, anchorX, height / 2 + (index - (lines.length - 1) / 2) * lineOffset));

  const shadow = document.createElement("canvas");
  shadow.width = width;
  shadow.height = height;
  const shadowContext = shadow.getContext("2d");
  shadowContext.fillStyle = "#fff";
  shadowContext.shadowColor = colorWithOpacity(object.innerShadowColor ?? "#000000", object.innerShadowOpacity ?? 55);
  shadowContext.shadowBlur = (object.innerShadowBlur ?? 6) * scaleX;
  shadowContext.shadowOffsetX = (object.innerShadowOffsetX ?? 2) * scaleX;
  shadowContext.shadowOffsetY = (object.innerShadowOffsetY ?? 2) * scaleX;
  lines.forEach((line, index) => shadowContext.fillText(line, anchorX, height / 2 + (index - (lines.length - 1) / 2) * lineOffset));
  shadowContext.shadowColor = "transparent";
  shadowContext.shadowBlur = 0;
  shadowContext.globalCompositeOperation = "destination-out";
  lines.forEach((line, index) => shadowContext.fillText(line, anchorX + (object.innerShadowOffsetX ?? 2) * scaleX, height / 2 + (index - (lines.length - 1) / 2) * lineOffset + (object.innerShadowOffsetY ?? 2) * scaleX));
  shadowContext.globalCompositeOperation = "destination-in";
  shadowContext.drawImage(mask, 0, 0);
  context.drawImage(shadow, -width / 2, -height / 2);
}

function createImageEffectCanvas(source, object, scaleX, scaleY) {
  const blur = Math.max(0, object.imageShadowBlur ?? 8) * Math.max(scaleX, scaleY);
  const shadowOffset = transformEffectOffset(object, (object.imageShadowOffsetX ?? 2) * scaleX, (object.imageShadowOffsetY ?? 3) * scaleY);
  const dx = shadowOffset.x;
  const dy = shadowOffset.y;
  const innerBlur = Math.max(0, object.imageInnerShadowBlur ?? 6) * Math.max(scaleX, scaleY);
  const innerOffset = transformEffectOffset(object, (object.imageInnerShadowOffsetX ?? 2) * scaleX, (object.imageInnerShadowOffsetY ?? 2) * scaleY);
  const innerDx = innerOffset.x;
  const innerDy = innerOffset.y;
  const outline = Math.max(0, object.imageOutlineWidth ?? 2) * Math.max(scaleX, scaleY);
  const pad = Math.ceil(Math.max(
    object.imageShadowEnabled ? blur * 2 + Math.abs(dx) + Math.abs(dy) : 0,
    object.imageInnerShadowEnabled ? innerBlur * 2 + Math.abs(innerDx) + Math.abs(innerDy) : 0,
    object.imageOutlineEnabled ? outline + 2 : 0,
    2,
  ));
  const result = document.createElement("canvas");
  result.width = Math.max(1, source.width + pad * 2);
  result.height = Math.max(1, source.height + pad * 2);
  const resultContext = result.getContext("2d");
  const work = document.createElement("canvas");
  work.width = result.width;
  work.height = result.height;
  const workContext = work.getContext("2d");

  if (object.imageShadowEnabled) {
    workContext.fillStyle = "#fff";
    workContext.shadowColor = colorWithOpacity(object.imageShadowColor ?? "#000000", object.imageShadowOpacity ?? 55);
    workContext.shadowBlur = blur;
    workContext.shadowOffsetX = dx;
    workContext.shadowOffsetY = dy;
    workContext.drawImage(source, pad, pad);
    workContext.shadowColor = "transparent";
    workContext.shadowBlur = 0;
    workContext.globalCompositeOperation = "destination-out";
    workContext.drawImage(source, pad, pad);
    resultContext.drawImage(work, 0, 0);
    workContext.clearRect(0, 0, work.width, work.height);
    workContext.globalCompositeOperation = "source-over";
  }

  if (object.imageOutlineEnabled && outline > 0) {
    const radius = Math.max(1, outline);
    const directions = 16;
    for (let index = 0; index < directions; index += 1) {
      const angle = (index * Math.PI * 2) / directions;
      const offsetX = Math.cos(angle) * radius;
      const offsetY = Math.sin(angle) * radius;
      workContext.clearRect(0, 0, work.width, work.height);
      workContext.fillStyle = "#fff";
      if ("filter" in workContext) {
        workContext.filter = `drop-shadow(${offsetX}px ${offsetY}px 0 ${object.imageOutlineColor ?? "#ffffff"})`;
        workContext.drawImage(source, pad, pad);
        workContext.filter = "none";
      } else {
        workContext.shadowColor = object.imageOutlineColor ?? "#ffffff";
        workContext.shadowBlur = 0;
        workContext.shadowOffsetX = offsetX;
        workContext.shadowOffsetY = offsetY;
        workContext.drawImage(source, pad, pad);
        workContext.shadowColor = "transparent";
        workContext.shadowOffsetX = 0;
        workContext.shadowOffsetY = 0;
      }
      workContext.globalCompositeOperation = "destination-out";
      workContext.drawImage(source, pad, pad);
      workContext.globalCompositeOperation = "source-over";
      resultContext.drawImage(work, 0, 0);
    }
  }

  resultContext.drawImage(source, pad, pad);

  if (object.imageInnerShadowEnabled) {
    workContext.fillStyle = "#fff";
    workContext.shadowColor = colorWithOpacity(object.imageInnerShadowColor ?? "#000000", object.imageInnerShadowOpacity ?? 55);
    workContext.shadowBlur = innerBlur;
    workContext.shadowOffsetX = innerDx;
    workContext.shadowOffsetY = innerDy;
    workContext.drawImage(source, pad, pad);
    workContext.shadowColor = "transparent";
    workContext.shadowBlur = 0;
    workContext.globalCompositeOperation = "destination-out";
    workContext.drawImage(source, pad + innerDx, pad + innerDy);
    workContext.globalCompositeOperation = "destination-in";
    workContext.drawImage(source, pad, pad);
    resultContext.drawImage(work, 0, 0);
  }
  return { canvas: result, padding: pad };
}

function applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight) {
  if (!object.groupId) return false;
  const group = groupClipMap.get(object.groupId);
  if (!group?.clip) return false;
  const rect = normalizeCropRect(group.clip);
  const gx = ((group.x - group.width / 2) / 100) * pageOutputWidth;
  const gy = ((group.y - group.height / 2) / 100) * pageOutputHeight;
  const gw = (group.width / 100) * pageOutputWidth;
  const gh = (group.height / 100) * pageOutputHeight;
  const gClipLeft = gx + rect.x * gw;
  const gClipTop = gy + rect.y * gh;
  const gClipRight = gx + (rect.x + rect.width) * gw;
  const gClipBottom = gy + (rect.y + rect.height) * gh;
  const cx = (object.x / 100) * pageOutputWidth;
  const cy = (object.y / 100) * pageOutputHeight;
  const cw = ((object.width ?? 36) / 100) * pageOutputWidth;
  const ch = ((object.height ?? 36) / 100) * pageOutputHeight;
  const intLeft = Math.max(gClipLeft, cx - cw / 2);
  const intTop = Math.max(gClipTop, cy - ch / 2);
  const intRight = Math.min(gClipRight, cx + cw / 2);
  const intBottom = Math.min(gClipBottom, cy + ch / 2);
  context.beginPath();
  if (intLeft >= intRight || intTop >= intBottom) context.rect(0, 0, 0, 0);
  else context.rect(intLeft - cx, intTop - cy, intRight - intLeft, intBottom - intTop);
  context.clip();
  return true;
}

function drawTextObject(context, object, x, y, scaleX, scaleY, maxWidth, imageFillImage = null, clipWidth, clipHeight, groupClipMap, pageOutputWidth, pageOutputHeight) {
  context.save();
  context.translate(x, y);
  context.rotate(((object.rotation ?? 0) * Math.PI) / 180);
  context.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
  applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight);
  if (object.clip && clipWidth && clipHeight) {
    applyExportClip(context, object, clipWidth, clipHeight);
  }
  context.globalAlpha = (object.opacity ?? 100) / 100;
  context.font = `${object.italic ? "italic " : ""}${object.fontWeight ?? (object.bold ? 700 : 400)} ${object.fontSize * scaleX}px ${resolveTextFontFamily(object.fontFamily)}`;
  context.textAlign = object.align ?? "center";
  context.textBaseline = "middle";
  context.direction = object.direction === "auto"
    ? (/\u0600-\u06ff/.test(object.text) ? "rtl" : "ltr")
    : object.direction ?? "ltr";
  if ("letterSpacing" in context) context.letterSpacing = `${(object.letterSpacing ?? 0) * scaleX}px`;
  if ("wordSpacing" in context) context.wordSpacing = `${(object.wordSpacing ?? 0) * scaleX}px`;
  const lines = wrapCanvasText(context, object.text, maxWidth);
  const lineOffset = (object.lineHeight ?? 1.25) * object.fontSize * scaleX;
  const anchorX = object.align === "left" ? -maxWidth / 2 : object.align === "right" ? maxWidth / 2 : 0;
  const gradientColors = [object.gradientColor1 ?? "#e7c36f"];
  if (object.gradientColor3Enabled) gradientColors.push(object.gradientColor3 ?? "#ffffff");
  gradientColors.push(object.gradientColor2 ?? "#a97826");

  lines.forEach((line, index) => {
    const lineY = (index - (lines.length - 1) / 2) * lineOffset;
    const lineWidth = Math.max(1, context.measureText(line).width);
    const lineX = object.align === "left" ? anchorX : object.align === "right" ? anchorX - lineWidth : anchorX - lineWidth / 2;
    const renderEffectPass = (color, blur, offsetX = 0, offsetY = 0) => {
      context.save();
      context.fillStyle = color;
      context.shadowColor = color;
      context.shadowBlur = blur * scaleX;
      context.shadowOffsetX = offsetX * scaleX;
      context.shadowOffsetY = offsetY * scaleY;
      context.fillText(line, anchorX, lineY);
      context.restore();
    };

    if (object.shadowEnabled) {
      renderEffectPass(
        colorWithOpacity(object.shadowColor ?? "#000000", object.shadowOpacity ?? 65),
        object.shadowBlur ?? 0,
        object.shadowOffsetX ?? 0,
        object.shadowOffsetY ?? 0,
      );
    }
    if (object.glowEnabled) {
      renderEffectPass(
        colorWithOpacity(object.glowColor ?? "#f5ca65", object.glowOpacity ?? 75),
        object.glowBlur ?? 0,
      );
    }

    if (object.strokeEnabled && (object.strokeWidth ?? 0) > 0) {
      context.strokeStyle = object.strokeColor ?? "#442d0b";
      context.lineWidth = object.strokeWidth * scaleX;
      context.lineJoin = object.strokeLineJoin === "sharp" ? "miter" : "round";
      context.strokeText(line, anchorX, lineY);
    }

    if (object.fillMode === "gradient") {
      const angle = ((object.gradientAngle ?? 0) * Math.PI) / 180;
      const radius = Math.hypot(lineWidth, lineOffset) / 2;
      const centerX = lineX + lineWidth / 2;
      const centerY = lineY;
      const gradient = object.gradientType === "radial"
        ? context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius)
        : context.createLinearGradient(
            centerX - Math.cos(angle) * radius,
            centerY - Math.sin(angle) * radius,
            centerX + Math.cos(angle) * radius,
            centerY + Math.sin(angle) * radius,
          );
      getObjectGradientStops(object).forEach((stop) => gradient.addColorStop(stop.offset / 100, colorWithOpacity(stop.color, stop.opacity)));
      context.fillStyle = gradient;
    } else if (object.fillMode !== "image" || !imageFillImage) {
      context.fillStyle = object.color ?? textEffectDefaults.color;
    }
    if (object.fillMode !== "image" || !imageFillImage) {
      context.fillText(line, anchorX, lineY);
    }
  });

  if (object.fillMode === "image" && imageFillImage) {
    const imageMask = createTextImageMask(object, imageFillImage, lines, maxWidth, lineOffset, scaleX);
    if (imageMask) context.drawImage(imageMask, -maxWidth / 2, -imageMask.height / 2);
  }
  drawTextInnerShadow(context, object, lines, maxWidth, lineOffset, scaleX, anchorX);

  context.restore();
}

function ShapeArtwork({ shape, color, className, suppressStroke = false, strokeOnly = false }) {
  const definition = islamicShapes.find(
    (item) => item.id === shape
  );

  if (!definition) {
    return null;
  }

  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{
        color,
        fill: "currentColor",
      }}
      dangerouslySetInnerHTML={{
        __html: definition.svg
          .replace(/\s+stroke=(['"]).*?\1/gi, suppressStroke ? "" : "$&")
          .replace(/\s+fill=(['"]).*?\1/gi, strokeOnly ? " fill=\"none\"" : "$&"),
      }}
    />
  );
}

function App() {
  const [editor, setEditor] = useState(true);
  const [canvasSize, setCanvasSize] = useState("ISO A4 Portrait");
  const [customWidth, setCustomWidth] = useState(canvasSizes["ISO A4 Portrait"].width);
  const [customHeight, setCustomHeight] = useState(canvasSizes["ISO A4 Portrait"].height);
  const [sizeUnit, setSizeUnit] = useState("mm");
  const [printDpi, setPrintDpi] = useState(DEFAULT_PRINT_DPI);
  const [colorSettings, setColorSettings] = useState(() => createDocumentColorSettings());
  const [iccProfiles, setIccProfiles] = useState([]);
  const [iccProfilesLoading, setIccProfilesLoading] = useState(true);
  const [iccProfilesError, setIccProfilesError] = useState("");
  const [proofColors, setProofColors] = useState({});
  const [cmykDisplayColors, setCmykDisplayColors] = useState({});
  const [proofStatus, setProofStatus] = useState("RGB preview");
  const [profileImportError, setProfileImportError] = useState("");
  const [proofEnabled, setProofEnabled] = useState(false);
  const [proofMetrics, setProofMetrics] = useState(null);
  const proofClientRef = useRef(null);
  const proofRequestRef = useRef(0);
  const cmykProfileInputRef = useRef(null);
  const profileBytesRef = useRef(new Map());
  const cmykRasterClientRef = useRef(null);
  const cmykRasterInitRef = useRef(null);
  const [dimensionError, setDimensionError] = useState("");
  const [background, setBackground] = useState("#ffffff");
  const [backgroundMode, setBackgroundMode] = useState("solid");
  const [shapePickerOpen, setShapePickerOpen] = useState(false);
  const [backgroundPanelOpen, setBackgroundPanelOpen] = useState(() => (
    typeof window === "undefined" || !window.matchMedia(COMPACT_EDITOR_QUERY).matches
  ));
  const [mobilePropertiesOpen, setMobilePropertiesOpen] = useState(false);
  const [documentSizeOpen, setDocumentSizeOpen] = useState(false);
  const [helpDialogOpen, setHelpDialogOpen] = useState(false);
  const [helpDialogSection, setHelpDialogSection] = useState("shortcuts");
  const [flowerPickerOpen, setFlowerPickerOpen] = useState(false);
  const [desktopPropertiesCollapsed, setDesktopPropertiesCollapsed] = useState(() => { try { return localStorage.getItem("qpm-docker-collapsed") === "true"; } catch { return false; } });
  const [desktopDockerVisible, setDesktopDockerVisible] = useState(() => { try { return localStorage.getItem("qpm-docker-visible") !== "false"; } catch { return true; } });
  const [openEditorMenuId, setOpenEditorMenuId] = useState(null);
  useLayoutEffect(() => {
    if (!openEditorMenuId) return undefined;
    const menu = document.getElementById(openEditorMenuId);
    const trigger = menu?.querySelector(":scope > summary");
    const panel = menu?.querySelector(":scope > .editor-menu-panel");
    if (!trigger || !panel) return undefined;

    const positionPanel = () => {
      const triggerRect = trigger.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const gap = 8;
      const top = Math.max(gap, triggerRect.bottom + gap);
      const left = Math.min(Math.max(gap, triggerRect.left), Math.max(gap, window.innerWidth - panelRect.width - gap));
      panel.style.setProperty("--menu-panel-top", `${top}px`);
      panel.style.setProperty("--menu-panel-left", `${left}px`);
      panel.style.setProperty("--menu-panel-available-height", `${Math.max(0, window.innerHeight - top - gap)}px`);
    };

    positionPanel();
    window.addEventListener("resize", positionPanel);
    window.addEventListener("scroll", positionPanel, true);
    window.visualViewport?.addEventListener("resize", positionPanel);
    window.visualViewport?.addEventListener("scroll", positionPanel);
    return () => {
      window.removeEventListener("resize", positionPanel);
      window.removeEventListener("scroll", positionPanel, true);
      window.visualViewport?.removeEventListener("resize", positionPanel);
      window.visualViewport?.removeEventListener("scroll", positionPanel);
    };
  }, [openEditorMenuId]);
  const [viewportWidth, setViewportWidth] = useState(() => typeof window === "undefined" ? 360 : window.innerWidth);
  const [backgroundImage, setBackgroundImage] = useState(null);
  const [backgroundGradientColors, setBackgroundGradientColors] = useState(["#10261f", "#31704b", "#ddbf72"]);
  const [backgroundGradientThirdEnabled, setBackgroundGradientThirdEnabled] = useState(false);
  const [backgroundGradientAngle, setBackgroundGradientAngle] = useState(35);
  const [selectedIslamicBackgroundId, setSelectedIslamicBackgroundId] = useState(null);
  const [backgroundOverlayEnabled, setBackgroundOverlayEnabled] = useState(false);
  const [backgroundOverlayOpacity, setBackgroundOverlayOpacity] = useState(25);
  const [canvasTextEdit, setCanvasTextEdit] = useState(null);
  const canvasTextEditRef = useRef(null);
  const canvasTextEditorRef = useRef(null);
  const focusedCanvasTextIdRef = useRef(null);
const [personalFonts, setPersonalFonts] = useState([]);
const [fontSearch, setFontSearch] = useState("");
const [recentFonts, setRecentFonts] = useState(() => {
    try {
      const stored = localStorage.getItem("qadri-recent-fonts");
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
const [systemFonts, setSystemFonts] = useState([]);
const [systemFontsLoading, setSystemFontsLoading] = useState(false);
const [systemFontsError, setSystemFontsError] = useState("");
const [systemFontsSupported, setSystemFontsSupported] = useState(typeof window !== "undefined" && typeof window.queryLocalFonts === "function");

const loadSystemFonts = async () => {
    if (!systemFontsSupported) {
      setSystemFontsError("System font discovery is not supported in this browser.");
      return;
    }
    setSystemFontsLoading(true);
    setSystemFontsError("");
    try {
      const fonts = await window.queryLocalFonts();
      const families = new Map();
      for (const font of fonts) {
        const family = font.family || font.fullName || "Unknown";
        if (!families.has(family)) {
          families.set(family, { family, styles: new Set() });
        }
        if (font.style) families.get(family).styles.add(font.style);
      }
      const sorted = [...families.values()]
        .map((f) => ({ family: f.family, styles: [...f.styles].sort() }))
        .sort((a, b) => a.family.localeCompare(b.family));
      setSystemFonts(sorted);
      if (sorted.length === 0) setSystemFontsError("No system fonts found.");
    } catch (error) {
      setSystemFontsError(error?.message || "Permission denied or failed to load system fonts.");
    } finally {
      setSystemFontsLoading(false);
    }
  };

  const trackRecentFont = (fontValue) => {
    if (!fontValue) return;
    setRecentFonts((prev) => {
      const filtered = prev.filter((f) => f !== fontValue);
      const next = [fontValue, ...filtered].slice(0, 5);
      try {
        localStorage.setItem("qadri-recent-fonts", JSON.stringify(next));
      } catch {}
      return next;
    });
  };
const [fontCategory, setFontCategory] = useState("All Fonts");
const [fontImportBusy, setFontImportBusy] = useState(false);
const [fontNotice, setFontNotice] = useState("");
const personalFontInputRef = useRef(null);
  const [selectedIds, setSelectedIds] = useState([]);
  useEffect(() => { selectedIdsRef.current = selectedIds; }, [selectedIds]);
  const selectedIdsRef = useRef([]);
  const [objects, setObjects] = useState([]);
  const objectsRef = useRef([]);
  useEffect(() => { objectsRef.current = objects; }, [objects]);
  const [activeTool, setActiveTool] = useState("select");
  const [smartFillOptions, setSmartFillOptions] = useState({ fillEnabled: true, fillColor: "#d5ad62", outlineEnabled: false, outlineColor: "#17352c", outlineWidth: 0.5, gapTolerance: 0 });
  const [smartFillPreview, setSmartFillPreview] = useState(null);
  const [curveFlyoutOpen, setCurveFlyoutOpen] = useState(false);
  const [curveFlyoutPosition, setCurveFlyoutPosition] = useState({ top: 0, left: 58 });
  const [advancedFlyoutOpen, setAdvancedFlyoutOpen] = useState(false);
  const [advancedFlyoutPosition, setAdvancedFlyoutPosition] = useState({ top: 0, left: 58 });
  const [pathDraft, setPathDraft] = useState(null);
  const [shapeDraft, setShapeDraft] = useState(null);
  const shapeDraftRef = useRef(null);
  const envelopeDragRef = useRef(null);
  const envelopeSourceRef = useRef(null);
  const [envelopePoints, setEnvelopePoints] = useState(null);
  // Interactive Fill state.
  const [interactiveFillObjectId, setInteractiveFillObjectId] = useState(null);
  const interactiveFillDragRef = useRef(null);
  const [interactiveFillHandles, setInteractiveFillHandles] = useState(null);
  const [interactiveFillStopDrag, setInteractiveFillStopDrag] = useState(null);
  const [interactiveFillSelectedStop, setInteractiveFillSelectedStop] = useState(0);
  const [polygonSides, setPolygonSides] = useState(6);
  const [contourDistance, setContourDistance] = useState(12);
  const [contourSteps, setContourSteps] = useState(1);
  const [contourDirection, setContourDirection] = useState("outward");
  const contourSettingsRef = useRef({ distance: contourDistance, steps: contourSteps, direction: contourDirection });
  const contourDistanceDisplay = fromCssPixels(contourDistance, sizeUnit);
  const [blendSteps, setBlendSteps] = useState(4);
  const blendStepsRef = useRef(blendSteps);
  const [blendSpacingMode, setBlendSpacingMode] = useState("steps");
  const [blendDistance, setBlendDistance] = useState(0);
  const [blendRotation, setBlendRotation] = useState(0);
  const [blendOrientation, setBlendOrientation] = useState("fixed");
  const [blendPathId, setBlendPathId] = useState(null);
  const [blendPathReverse, setBlendPathReverse] = useState(false);
  const [blendObjectAcceleration, setBlendObjectAcceleration] = useState(0);
  const [blendColorAcceleration, setBlendColorAcceleration] = useState(0);
  const [blendColorProgression, setBlendColorProgression] = useState("direct");
  const [blendNodeOffset, setBlendNodeOffset] = useState(0);
  const [blendEndpointPickId, setBlendEndpointPickId] = useState("");
  const [blendSplitPickId, setBlendSplitPickId] = useState("");
  const [blendCompoundPickId, setBlendCompoundPickId] = useState("");
  const [blendCopyPickId, setBlendCopyPickId] = useState("");
  const blendSettingsRef = useRef({ steps: 4, spacingMode: "steps", distance: 0, rotation: 0, orientation: "fixed", pathId: null, pathReverse: false, objectAcceleration: 0, colorAcceleration: 0, colorProgression: "direct", nodeOffset: 0 });
  const blendLastAppliedRef = useRef(null);
  const blendRegenTimerRef = useRef(null);
  const blendPreviewRef = useRef(null);
  const emptyClickRef = useRef(null);
  const [closedDrawing, setClosedDrawing] = useState(true);
  const [vectorFill, setVectorFill] = useState("#d5ad62");
  const [vectorStroke, setVectorStroke] = useState("#17352c");
  const [vectorStrokeWidth, setVectorStrokeWidth] = useState(0.5);
  const [vectorOpacity, setVectorOpacity] = useState(100);
  const [paletteTarget, setPaletteTarget] = useState("fill");
  const [eyedropperSampledColor, setEyedropperSampledColor] = useState(null);
  const [eyedropperSampledGradient, setEyedropperSampledGradient] = useState(null);
  const [eyedropperMode, setEyedropperMode] = useState("sample");
  const [shadeFlyoutColor, setShadeFlyoutColor] = useState(null);
  const [shadeAnchorEl, setShadeAnchorEl] = useState(null);
  const [shadeFlyoutStyle, setShadeFlyoutStyle] = useState({});
  const holdTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const [fillEnabled, setFillEnabled] = useState(false);
  const [strokeEnabled, setStrokeEnabled] = useState(true);
  const [selectionMarquee, setSelectionMarquee] = useState(null);
  const [canvasViewOffset, setCanvasViewOffset] = useState({ x: 0, y: 0 });
  const [canvasZoom, setCanvasZoom] = useState(1);
  const canvasZoomRef = useRef(1);
  const wheelZoomAnimationRef = useRef(null);
  const wheelZoomTargetRef = useRef(null);
  const wheelZoomAnchorRef = useRef(null);
  const buttonZoomAnimationRef = useRef(null);
  const buttonZoomTargetRef = useRef(null);
  const buttonZoomAnchorRef = useRef(null);
  const applyCanvasZoom = (nextZoom) => { canvasZoomRef.current = nextZoom; setCanvasZoom(nextZoom); };
  useEffect(() => () => {
    if (buttonZoomAnimationRef.current != null) cancelAnimationFrame(buttonZoomAnimationRef.current);
  }, []);
  const [clipboardReady, setClipboardReady] = useState(false);
  const [imageDerivativeVersion, setImageDerivativeVersion] = useState(0);
  useEffect(() => subscribeImageDerivatives(() => setImageDerivativeVersion((version) => version + 1)), []);
  useEffect(() => {
    if (activeTool !== "eyedropper" && activeTool !== "gradientEyedropper") {
      setEyedropperMode("sample");
      setEyedropperSampledColor(null);
    }
  }, [activeTool]);
  const [canvasViewportSize, setCanvasViewportSize] = useState({ width: 0, height: 0 });
  const [guidelines, setGuidelines] = useState([]);
  const [selectedGuidelineId, setSelectedGuidelineId] = useState(null);
  const [guidePlacementAxis, setGuidePlacementAxis] = useState(null);
  const [previewGuideline, setPreviewGuideline] = useState(null);
  const guidelineDragRef = useRef(null);
  const [groupEditMode, setGroupEditMode] = useState(false);
  const [groupEditGroupId, setGroupEditGroupId] = useState(null);
  const [selectedNodeIndex, setSelectedNodeIndex] = useState(null);
  const [selectedNodeIndices, setSelectedNodeIndices] = useState([]);
  const [vectorMessage, setVectorMessage] = useState("");
  const [svgImportBusy, setSvgImportBusy] = useState(false);
  const [svgImportNotice, setSvgImportNotice] = useState("");
  const [keepTrimCutter, setKeepTrimCutter] = useState(false);
  const [trimTopIsCutter, setTrimTopIsCutter] = useState(true);
  const [expandedGroupIds, setExpandedGroupIds] = useState([]);
 const [pages, setPages] = useState([
  {
    id: 1,
    name: "Page 1",
    objects: []
  }
]);

const [currentPageId, setCurrentPageId] = useState(1);
const [projectRecoveryReady, setProjectRecoveryReady] = useState(false);
useEffect(() => {
  document.querySelector(".workspace-page-tabs .page-tab[aria-selected='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}, [currentPageId]);
useEffect(() => {
  let active = true;
  async function loadIccProfiles() {
    let profiles = [];
    try {
      profiles = await listIccProfiles();
      let defaultProfile = profiles.find((profile) => profile.isDefault);
      if (!defaultProfile) {
        const response = await fetch(defaultCmykProfileUrl);
        if (!response.ok) throw new Error("The built-in CMYK profile could not be downloaded.");
        const bytes = await response.arrayBuffer();
        await (await getCmykRasterClient()).request("validate-profile", { bytes });
        defaultProfile = await saveIccProfile(new File([bytes], "General CMYK · CGATS21 CRPC4.icc", { type: "application/vnd.iccprofile" }), { isDefault: true });
        profiles = await listIccProfiles();
      }
      if (!active) return;
      setIccProfiles(profiles);
      setIccProfilesError("");
      let preferredProfileId = "";
      try { preferredProfileId = window.localStorage.getItem("qadri-cmyk-profile-preference") || ""; } catch { /* Private browsing may block local preferences. */ }
      setColorSettings((current) => ({
        ...ensureDocumentColorSettings(current),
        profileId: profiles.some((profile) => profile.id === current.profileId)
          ? current.profileId
          : (profiles.some((profile) => profile.id === preferredProfileId) ? preferredProfileId : defaultProfile.id),
      }));
    } catch (error) {
      if (active) {
        setIccProfiles(profiles);
        setIccProfilesError(error.message || "Could not read or initialize CMYK profiles.");
      }
    } finally {
      if (active) setIccProfilesLoading(false);
    }
  }
  loadIccProfiles();
  return () => { active = false; };
}, []);
  useEffect(() => () => cmykRasterClientRef.current?.terminate(), []);
useEffect(() => {
  proofRequestRef.current += 1;
  setProofColors({});
  setCmykDisplayColors({});
  setProofMetrics(null);
  setProofEnabled(false);
  if (colorSettings.mode !== "cmyk") {
    proofClientRef.current?.terminate();
    proofClientRef.current = null;
    setProofStatus("RGB preview");
    return undefined;
  }
  if (!colorSettings.profileId) {
    proofClientRef.current?.terminate();
    proofClientRef.current = null;
    setProofStatus("Choose a CMYK ICC profile to start proofing.");
    return undefined;
  }
  let active = true;
  const client = createCmykProofClient();
  proofClientRef.current = client;
  setProofStatus("Starting ICC proof worker…");
  (async () => {
    const profile = await readIccProfile(colorSettings.profileId);
    if (!profile) throw new Error("The selected ICC profile is missing from this device. Re-import it to enable proofing.");
    profileBytesRef.current.set(colorSettings.profileId, profile.bytes);
    await client.request("init");
    const result = await client.request("set-profile", { bytes: profile.bytes, name: profile.name });
    if (active) { setProofEnabled(true); setProofStatus(`ICC soft proof ready · ${result.name}`); }
  })().catch((error) => { if (active) setProofStatus(`Soft proof unavailable · ${error.message}`); });
  return () => {
    active = false;
    if (proofClientRef.current === client) proofClientRef.current = null;
    client.terminate();
  };
}, [colorSettings.mode, colorSettings.profileId]);
useEffect(() => {
  if (colorSettings.mode !== "cmyk" || !proofEnabled || !proofClientRef.current) return undefined;
  const client = proofClientRef.current;
  const request = ++proofRequestRef.current;
  const colors = collectArtworkColors(objects, [background, ...backgroundGradientColors, ...BASE_COLORS.map((color) => color.hex), ...(shadeFlyoutColor ? generateShades(shadeFlyoutColor, 30).map((shade) => shade.hex) : [])]);
  const rgb = new Uint8Array(colors.length * 3);
  colors.forEach((hex, index) => {
    rgb[index * 3] = Number.parseInt(hex.slice(1, 3), 16);
    rgb[index * 3 + 1] = Number.parseInt(hex.slice(3, 5), 16);
    rgb[index * 3 + 2] = Number.parseInt(hex.slice(5, 7), 16);
  });
  const nativeEntries = collectNativeCmykColors(objects);
  const timer = window.setTimeout(async () => {
    setProofStatus("Updating ICC proof preview…");
    try {
      const result = await client.request("proof", { keys: colors, rgb: rgb.buffer, options: { profileId: colorSettings.profileId, renderingIntent: colorSettings.renderingIntent ?? "relative", proofingIntent: colorSettings.proofingIntent ?? "relative", blackPointCompensation: colorSettings.blackPointCompensation !== false } }, [rgb.buffer]);
      if (request !== proofRequestRef.current) return;
      setProofColors(result.colors);
      setProofMetrics(result);
      setProofStatus(`ICC soft proof ready · ${result.profileName}`);
      if (nativeEntries.length) {
        try {
          const groupsByProfile = new Map();
          for (const entry of nativeEntries) {
            if (!entry.profileId) continue;
            if (!groupsByProfile.has(entry.profileId)) {
              const cachedBytes = profileBytesRef.current.get(entry.profileId);
              const bytes = cachedBytes ?? (await readIccProfile(entry.profileId))?.bytes;
              if (bytes) profileBytesRef.current.set(entry.profileId, bytes);
              groupsByProfile.set(entry.profileId, { profileId: entry.profileId, bytes, values: [] });
            }
            const group = groupsByProfile.get(entry.profileId);
            if (group.bytes) group.values.push({ key: entry.key, ...entry.cmyk });
          }
          const groups = [...groupsByProfile.values()].filter((group) => group.bytes && group.values.length);
          if (groups.length && request === proofRequestRef.current) {
            const nativeResult = await client.request("cmyk-to-rgb", { groups, options: { renderingIntent: colorSettings.renderingIntent ?? "relative", blackPointCompensation: colorSettings.blackPointCompensation !== false } });
            if (request === proofRequestRef.current) setCmykDisplayColors(nativeResult.colors);
          }
        } catch { /* Native display falls back to the stored HEX equivalent. */ }
      }
    } catch (error) { if (request === proofRequestRef.current) setProofStatus(`Soft proof unavailable · ${error.message}`); }
  }, 35);
  return () => window.clearTimeout(timer);
}, [colorSettings, proofEnabled, objects, background, backgroundGradientColors, shadeFlyoutColor]);
useEffect(() => {
  let active = true;
  listPersonalFonts().then(async (fonts) => {
    const restored = [];
    for (const font of fonts) {
      try {
        const face = new FontFace(font.family, await font.blob.arrayBuffer(), { weight: String(font.weight ?? 400) });
        await face.load();
        document.fonts.add(face);
        restored.push(font);
      } catch {
        // Retain unavailable records so users can see or remove them.
        restored.push({ ...font, unavailable: true });
      }
    }
    if (active) setPersonalFonts(restored);
  }).catch(() => {
    if (active) setFontNotice("Local font storage is unavailable in this browser.");
  });
  return () => { active = false; };
}, []);

useEffect(() => {
  if (!projectRecoveryReady) return;

  const currentPage = pages.find(
    (page) => page.id === currentPageId
  );

  if (currentPage) {
    setObjects(currentPage.objects || []);
  }

}, [currentPageId, projectRecoveryReady]);

useEffect(() => {
  if (!projectRecoveryReady) return;

  setPages((current) =>
    current.map((page) =>
      page.id === currentPageId
        ? {
            ...page,
            objects
          }
        : page
    )
  );

}, [objects, projectRecoveryReady]);

  const [selectedId, setSelectedId] = useState(null);
  const [dockerTab, setDockerTab] = useState(() => { try { return localStorage.getItem("qpm-docker-tab") || "properties"; } catch { return "properties"; } });
  useEffect(() => {
    try {
      localStorage.setItem("qpm-docker-tab", dockerTab);
      localStorage.setItem("qpm-docker-visible", String(desktopDockerVisible));
      localStorage.setItem("qpm-docker-collapsed", String(desktopPropertiesCollapsed));
    } catch {}
  }, [dockerTab, desktopDockerVisible, desktopPropertiesCollapsed]);
  useEffect(() => {
    const toolTabs = { text: "text", contour: "contour", envelope: "envelope", blend: "blend" };
    if (!toolTabs[activeTool]) return;
    setDockerTab(toolTabs[activeTool]);
    setDesktopDockerVisible(true);
    setDesktopPropertiesCollapsed(false);
  }, [activeTool]);
  const [rotationMode, setRotationMode] = useState(false);
  const [rotationAngle, setRotationAngle] = useState(null);
  const [powerClipPlacementImageId, setPowerClipPlacementImageId] = useState(null);
  const [powerClipEditContainerId, setPowerClipEditContainerId] = useState(null);
  const powerClipEditContainerIdRef = useRef(null);
  useEffect(() => { powerClipEditContainerIdRef.current = powerClipEditContainerId; }, [powerClipEditContainerId]);
  const [objectContextMenu, setObjectContextMenu] = useState(null);
  const [imageTraceSource, setImageTraceSource] = useState(null);
  const clickCountRef = useRef(0);
  useEffect(() => { setRotationMode(false); clickCountRef.current = 0; }, [selectedId, selectedIds]);
  useEffect(() => { setPowerClipPlacementImageId(null); setPowerClipEditContainerId(null); setObjectContextMenu(null); }, [currentPageId]);
  const [editingImageId, setEditingImageId] = useState(null);
  const [templateName, setTemplateName] = useState("Create New Poster");
  const [history, setHistory] = useState([]);
  const effectRangeHistoryRef = useRef(new Set());
  const effectRangePointerRef = useRef(null);
const [redoStack, setRedoStack] = useState([]);
const pageHistoryRef = useRef(new Map());
const pageRedoHistoryRef = useRef(new Map());
  const historySelectionSnapshotsRef = useRef(new Map());
  const textEditSessionRef = useRef(null);
const [snapGridEnabled, setSnapGridEnabled] = useState(true);
  const [snapSettings, setSnapSettings] = useState(() => {
    const defaults = { guidelines: true, objects: true, page: true, off: false, radius: 10 };
    try {
      const saved = JSON.parse(localStorage.getItem("qpm-snap-settings") ?? "null");
      if (!saved || typeof saved !== "object") return defaults;
      const radius = Number(saved.radius);
      return {
        guidelines: saved.guidelines !== false,
        objects: saved.objects !== false,
        page: saved.page !== false,
        off: saved.off === true,
        radius: [6, 10, 14, 20].includes(radius) ? radius : defaults.radius,
      };
    } catch { return defaults; }
  });
  const [snapFeedback, setSnapFeedback] = useState(null);
  useEffect(() => {
    try { localStorage.setItem("qpm-snap-settings", JSON.stringify(snapSettings)); } catch {}
  }, [snapSettings]);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportInitialFormat, setExportInitialFormat] = useState("png");
  const [cropImageId, setCropImageId] = useState(null);
  const [cropTargetId, setCropTargetId] = useState(null);
  const [clipDraft, setClipDraft] = useState(null);
  const [imageNodeEditId, setImageNodeEditId] = useState(null);
  const [imageNodeIndex, setImageNodeIndex] = useState(null);
  const [imagePolygonDraft, setImagePolygonDraft] = useState(null);
  const [selectedImageNodeIds, setSelectedImageNodeIds] = useState([]);
  const [selectedVectorNodeIds, setSelectedVectorNodeIds] = useState([]);
  const [nodeEditObjectId, setNodeEditObjectId] = useState(null);
  const [nodeEditPaths, setNodeEditPaths] = useState(null);
  const [nodeEditIndex, setNodeEditIndex] = useState(null);
  const [nodeMarquee, setNodeMarquee] = useState(null);
  const [dragNodeStart, setDragNodeStart] = useState(null);
  const [isTemplateAdmin, setIsTemplateAdmin] = useState(false);
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminLoginError, setAdminLoginError] = useState("");
  const [adminLoginBusy, setAdminLoginBusy] = useState(false);
  const [templateUploadProgress, setTemplateUploadProgress] = useState(null);
  const [templateManagerOpen, setTemplateManagerOpen] = useState(false);
  const [templateSaveOpen, setTemplateSaveOpen] = useState(false);
  const [templateSaveTarget, setTemplateSaveTarget] = useState("local");
  const [templatePreview, setTemplatePreview] = useState("");
  const [savedTemplates, setSavedTemplates] = useState([]);
  const [templateStorageError, setTemplateStorageError] = useState("");
  const [templateStorageLoading, setTemplateStorageLoading] = useState(true);
  const [onlineTemplatesLoading, setOnlineTemplatesLoading] = useState(onlineTemplatesConfigured);
  const [openingTemplateId, setOpeningTemplateId] = useState(null);
  const [savedProjects, setSavedProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [activeProjectName, setActiveProjectName] = useState("");
  const [projectStorageError, setProjectStorageError] = useState("");
  const [projectFileHandle, setProjectFileHandle] = useState(null);
  const [projectFileBaseline, setProjectFileBaseline] = useState(undefined);
  const [projectFileMessage, setProjectFileMessage] = useState("");
  const [projectRecoveryStatus, setProjectRecoveryStatus] = useState("Checking local recovery…");
  const [adminLoginEntryVisible, setAdminLoginEntryVisible] = useState(false);
  const logoClickSequenceRef = useRef({ count: 0, startedAt: 0 });
  const recoveryPromptHandledRef = useRef(false);
  const recoveryCheckGenerationRef = useRef(0);
  const baselinePendingRef = useRef(true);
  const skipRecoveryWriteRef = useRef(false);

  function getSelectedObjectCopies() {
    return selectedIdsRef.current.map((id) => {
      const object = findObject(objectsRef.current, id);
      if (!object) return null;
      const parent = findParentGroup(objectsRef.current, id);
      if (!parent) return object;
      const transformed = transformGroupChild(object, parent);
      delete transformed.groupId;
      return transformed;
    }).filter(Boolean);
  }

  function cloneObjectWithNewIds(object, prefix = "copy", offset = 0, idMap = null) {
    const cloned = {
      ...object,
      ...(object.type === "group" ? { children: object.children.map((child) => cloneObjectWithNewIds(child, prefix, 0, idMap)) } : {}),
      id: idMap?.get(object.id) ?? nextObjectId(prefix),
      x: object.x + offset,
      y: object.y + offset,
    };
    if (!idMap) {
      delete cloned.powerClipImageId;
      delete cloned.powerClipContainerId;
    }
    return cloned;
  }

  function collectObjectIds(items, ids = []) {
    for (const item of items ?? []) {
      ids.push(item.id);
      if (item.type === "group") collectObjectIds(item.children ?? [], ids);
    }
    return ids;
  }

  function buildCloneIdMap(items, prefix) {
    const map = new Map();
    for (const id of collectObjectIds(items)) {
      if (!map.has(id)) map.set(id, nextObjectId(prefix));
    }
    return map;
  }

  function remapPowerClipFields(items, idMap) {
    return (items ?? []).map((item) => {
      let next = item;
      if (item.type === "group") next = { ...next, children: remapPowerClipFields(item.children ?? [], idMap) };
      const imageId = item.powerClipImageId ? idMap.get(item.powerClipImageId) : null;
      const containerId = item.powerClipContainerId ? idMap.get(item.powerClipContainerId) : null;
      if (item.powerClipImageId || item.powerClipContainerId) {
        next = { ...next };
        if (imageId) next.powerClipImageId = imageId; else delete next.powerClipImageId;
        if (containerId) next.powerClipContainerId = containerId; else delete next.powerClipContainerId;
      }
      return next;
    });
  }

  function isPowerClipContainer(object) {
    return Boolean(object?.type === "shape" && (object.shape === "custom" || primitiveVectorShapes.includes(object.shape) || islamicShapes.some((shape) => shape.id === object.shape)));
  }

  function findFlattenedObject(items, id) {
    return flattenGroups(items ?? []).find((object) => object.id === id) ?? null;
  }

  function sanitizePowerClipObjects(items) {
    const byId = new Map();
    const collect = (list) => {
      for (const item of list ?? []) {
        byId.set(item.id, item);
        if (item.type === "group") collect(item.children ?? []);
      }
    };
    collect(items);
    const clean = (list) => (list ?? []).map((item) => {
      let next = item;
      if (item.type === "group") {
        const children = clean(item.children ?? []);
        if (children.some((child, index) => child !== (item.children ?? [])[index])) next = { ...next, children };
      }
      let needsClean = false;
      if ("powerClipImageId" in item) {
        const content = item.powerClipImageId ? byId.get(item.powerClipImageId) : null;
        if (!item.powerClipImageId || !content || content.powerClipContainerId !== item.id) needsClean = true;
      }
      if ("powerClipContainerId" in item) {
        const container = item.powerClipContainerId ? byId.get(item.powerClipContainerId) : null;
        if (!item.powerClipContainerId || !container || container.powerClipImageId !== item.id) needsClean = true;
      }
      if (needsClean) {
        next = { ...next };
        if ("powerClipImageId" in item) {
          const content = item.powerClipImageId ? byId.get(item.powerClipImageId) : null;
          if (!item.powerClipImageId || !content || content.powerClipContainerId !== item.id) delete next.powerClipImageId;
        }
        if ("powerClipContainerId" in item) {
          const container = item.powerClipContainerId ? byId.get(item.powerClipContainerId) : null;
          if (!item.powerClipContainerId || !container || container.powerClipImageId !== item.id) delete next.powerClipContainerId;
        }
      }
      return next;
    });
    return clean(items);
  }

  function powerClipPageRect(object) {
    const width = ((object.width ?? 36) / 100) * dimensions.width;
    let height;
    if (object.type === "image") {
      const imageCrop = object.crop ? normalizeCropRect(object.crop) : null;
      const aspectRatio = imageCrop
        ? getCroppedImageAspectRatio(imageCrop, object.naturalWidth ?? 1, object.naturalHeight ?? 1)
        : (object.naturalWidth && object.naturalHeight ? object.naturalWidth / object.naturalHeight : null);
      // Prefer the explicitly stored page-space frame height over deriving it from
      // the source image aspect ratio (Codex artwork-fidelity fix).
      height = object.height != null
        ? ((object.height) / 100) * dimensions.height
        : (aspectRatio ? width / aspectRatio : ((object.height ?? 36) / 100) * dimensions.height);
    } else {
      height = ((object.height ?? 36) / 100) * dimensions.height;
    }
    return {
      cx: (object.x ?? 50) / 100 * dimensions.width,
      cy: (object.y ?? 50) / 100 * dimensions.height,
      width,
      height,
      rotation: (object.rotation ?? 0) * Math.PI / 180,
      flipX: object.flipHorizontal ? -1 : 1,
      flipY: object.flipVertical ? -1 : 1,
    };
  }

  function powerClipPointToContainerLocal(container, pageX, pageY) {
    const rect = powerClipPageRect(container);
    let dx = pageX - rect.cx;
    let dy = pageY - rect.cy;
    const cos = Math.cos(-rect.rotation);
    const sin = Math.sin(-rect.rotation);
    const rotatedX = dx * cos - dy * sin;
    const rotatedY = dx * sin + dy * cos;
    return {
      x: (rotatedX * rect.flipX / Math.max(rect.width, 0.001) + 0.5) * 100,
      y: (rotatedY * rect.flipY / Math.max(rect.height, 0.001) + 0.5) * 100,
    };
  }

  function powerClipContainerFramePoint(container, pageX, pageY) {
    const rect = powerClipPageRect(container);
    let dx = pageX - rect.cx;
    let dy = pageY - rect.cy;
    const cos = Math.cos(-rect.rotation);
    const sin = Math.sin(-rect.rotation);
    return {
      x: (dx * cos - dy * sin) * rect.flipX / Math.max(rect.width, 0.001),
      y: (dx * sin + dy * cos) * rect.flipY / Math.max(rect.height, 0.001),
    };
  }

  function powerClipFrameToPagePoint(container, frameX, frameY) {
    const rect = powerClipPageRect(container);
    const localX = frameX * rect.flipX * rect.width;
    const localY = frameY * rect.flipY * rect.height;
    const cos = Math.cos(rect.rotation);
    const sin = Math.sin(rect.rotation);
    return {
      x: rect.cx + localX * cos - localY * sin,
      y: rect.cy + localX * sin + localY * cos,
    };
  }

  function powerClipImageCorners(content) {
    const rect = powerClipPageRect(content);
    const cos = Math.cos(rect.rotation);
    const sin = Math.sin(rect.rotation);
    return [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([fx, fy]) => {
      const localX = fx * rect.flipX * rect.width;
      const localY = fy * rect.flipY * rect.height;
      return {
        x: rect.cx + localX * cos - localY * sin,
        y: rect.cy + localX * sin + localY * cos,
      };
    });
  }

  function mapPowerClipContentWithContainer(previousContainer, nextContainer, startContent) {
    const previousRect = powerClipPageRect(previousContainer);
    const nextRect = powerClipPageRect(nextContainer);
    const scaleX = nextRect.width / Math.max(previousRect.width, 0.001);
    const scaleY = nextRect.height / Math.max(previousRect.height, 0.001);
    const corners = powerClipImageCorners(startContent);
    const mapped = corners.map((corner) => {
      const frame = powerClipContainerFramePoint(previousContainer, corner.x, corner.y);
      return powerClipFrameToPagePoint(nextContainer, frame.x * scaleX, frame.y * scaleY);
    });
    const centerFrame = powerClipContainerFramePoint(previousContainer, (startContent.x ?? 50) / 100 * dimensions.width, (startContent.y ?? 50) / 100 * dimensions.height);
    const center = powerClipFrameToPagePoint(nextContainer, centerFrame.x * scaleX, centerFrame.y * scaleY);
    const widthPx = Math.hypot(mapped[1].x - mapped[0].x, mapped[1].y - mapped[0].y);
    const updates = {
      x: center.x / dimensions.width * 100,
      y: center.y / dimensions.height * 100,
      width: Math.max(0.1, widthPx / dimensions.width * 100),
    };
    const rotationDelta = (nextContainer.rotation ?? 0) - (previousContainer.rotation ?? 0);
    if (rotationDelta) {
      const flipSign = Boolean(startContent.flipHorizontal) !== Boolean(startContent.flipVertical) ? -1 : 1;
      updates.rotation = (startContent.rotation ?? 0) + rotationDelta * flipSign;
    }
    return updates;
  }

  function isTopLevelObject(items, id) {
    return (items ?? []).some((item) => item.id === id);
  }

  function startPowerClipPlacement(imageObject) {
    if (!imageObject || imageObject.type !== "image") return;
    if (imageObject.powerClipContainerId) {
      setProjectFileMessage("This image is already inside a PowerClip container. Remove its PowerClip before placing it again.");
      return;
    }
    setObjectContextMenu(null);
    setPowerClipEditContainerId(null);
    setPowerClipPlacementImageId(imageObject.id);
    setProjectFileMessage("PowerClip: click a vector shape container on this page. Press Esc to cancel.");
  }

  function cancelPowerClipPlacement(message = "PowerClip placement cancelled.") {
    setPowerClipPlacementImageId(null);
    if (message) setProjectFileMessage(message);
  }

  function completePowerClipPlacement(containerObject) {
    const imageId = powerClipPlacementImageId;
    if (!imageId || !containerObject) return;
    if (containerObject.id === imageId) {
      setProjectFileMessage("Choose a container different from the image itself.");
      return;
    }
    if (!isPowerClipContainer(containerObject)) {
      setProjectFileMessage("PowerClip containers must be vector shapes. Groups and non-vector shapes cannot be containers. Click an eligible vector shape or press Esc to cancel.");
      return;
    }
    if (containerObject.powerClipImageId) {
      setProjectFileMessage("That container already has PowerClip contents. Remove the existing PowerClip before placing another image inside it.");
      return;
    }
    saveHistory();
    setObjects((current) => {
      const image = findObject(current, imageId);
      const container = findObject(current, containerObject.id);
      if (!image || !container || image.powerClipContainerId || container.powerClipImageId) return current;
      const flatImage = findFlattenedObject(current, imageId);
      const flatContainer = findFlattenedObject(current, container.id);
      let centerUpdates = {};
      if (flatImage && flatContainer) {
        centerUpdates = positionAfterCanvasDelta(image, flatContainer.x - flatImage.x, flatContainer.y - flatImage.y, findParentGroup(current, imageId));
      }
      let next = updateObjectById(current, container.id, { powerClipImageId: imageId });
      next = updateObjectById(next, imageId, { powerClipContainerId: container.id, ...centerUpdates });
      const containerIndex = next.findIndex((object) => object.id === container.id);
      const imageIndex = next.findIndex((object) => object.id === imageId);
      if (containerIndex >= 0 && imageIndex >= 0 && containerIndex !== imageIndex) {
        const [imageObject] = next.splice(imageIndex, 1);
        const nextContainerIndex = next.findIndex((object) => object.id === container.id);
        next.splice(nextContainerIndex + 1, 0, imageObject);
      }
      return next;
    });
    setPowerClipPlacementImageId(null);
    setPowerClipEditContainerId(containerObject.id);
    powerClipEditContainerIdRef.current = containerObject.id;
    selectObject(imageId);
    setProjectFileMessage("PowerClip placed and centered. Drag the image inside the container, then press Esc or click outside to finish editing.");
  }

  function enterPowerClipEdit(containerObject) {
    if (!containerObject?.powerClipImageId) return;
    setObjectContextMenu(null);
    setPowerClipEditContainerId(containerObject.id);
    powerClipEditContainerIdRef.current = containerObject.id;
    selectObject(containerObject.powerClipImageId);
  }

  function exitPowerClipEdit() {
    const containerId = powerClipEditContainerIdRef.current ?? powerClipEditContainerId;
    powerClipEditContainerIdRef.current = null;
    setPowerClipEditContainerId(null);
    if (!containerId) return;
    const contentId = findObject(objectsRef.current, containerId)?.powerClipImageId;
    if (contentId && selectedIdsRef.current.includes(contentId)) selectObject(containerId);
  }

  function removePowerClipForObject(object) {
    if (!object) return;
    const flatContainer = object.powerClipImageId ? object : null;
    const container = flatContainer ?? findFlattenedObject(objectsRef.current, object.powerClipContainerId);
    const imageId = object.type === "image" ? object.id : object.powerClipImageId;
    const containerId = container?.id ?? object.powerClipContainerId;
    if (!imageId && !containerId) return;
    saveHistory();
    setObjects((current) => {
      let next = current;
      if (imageId) next = updateObjectById(next, imageId, { powerClipContainerId: null });
      if (containerId) next = updateObjectById(next, containerId, { powerClipImageId: null });
      next = sanitizePowerClipObjects(next);
      return next;
    });
    if (containerId) setPowerClipEditContainerId(null);
    setObjectContextMenu(null);
    setProjectFileMessage("PowerClip removed. The image and container remain on the page.");
  }

  function handleObjectContextMenu(event, object) {
    event.preventDefault();
    event.stopPropagation();
    const current = objectsRef.current;
    const flat = findFlattenedObject(current, object.id) ?? findObject(current, object.id);
    if (!flat) return;
    const rawTargetId = flat.groupId && !groupEditMode ? flat.groupId : flat.id;
    const liveRoot = findBlendRoot(current, rawTargetId) ?? findContourRoot(current, rawTargetId);
    const menuTargetId = liveRoot ? liveRoot.id : rawTargetId;
    if (!selectedIdsRef.current.includes(menuTargetId)) selectObject(menuTargetId);
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - 216));
    const y = Math.max(8, Math.min(event.clientY, window.innerHeight - 340));
    setObjectContextMenu({ x, y, objectId: menuTargetId });
  }

  useEffect(() => {
    if (!objectContextMenu) return undefined;
    const closeOnOutsidePointer = (event) => {
      if (!event.target.closest?.(".object-context-menu")) setObjectContextMenu(null);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
  }, [objectContextMenu]);

  function insertNodeAtPoint(object, event) {
    const canvas = canvasRef.current;
    if (!canvas || object.shape !== "custom" || !object.paths?.length) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !fittedCanvas.width || !fittedCanvas.height) return;
    const docX = (event.clientX - rect.left) * fittedCanvas.width / rect.width;
    const docY = (event.clientY - rect.top) * fittedCanvas.height / rect.height;
    const widthPx = (Number(object.width) || 0) / 100 * fittedCanvas.width;
    const heightPx = (Number(object.height) || 0) / 100 * fittedCanvas.height;
    if (!(widthPx > 0) || !(heightPx > 0)) return;
    const centerX = (Number(object.x) || 0) / 100 * fittedCanvas.width;
    const centerY = (Number(object.y) || 0) / 100 * fittedCanvas.height;
    const radians = (Number(object.rotation) || 0) * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const relX = docX - centerX;
    const relY = docY - centerY;
    const unrotX = relX * cos + relY * sin;
    const unrotY = -relX * sin + relY * cos;
    const pivotX = (Number(object.pivotX ?? 50) - 50) / 100 * widthPx;
    const pivotY = (Number(object.pivotY ?? 50) - 50) / 100 * heightPx;
    let localX = 50 + (unrotX + pivotX) / widthPx * 100;
    let localY = 50 + (unrotY + pivotY) / heightPx * 100;
    if (object.flipHorizontal) localX = 100 - localX;
    if (object.flipVertical) localY = 100 - localY;
    const found = findNearestPathSegment(object.paths, localX, localY);
    if (!found) return;
    const path = object.paths[found.pathIndex];
    if (found.t < 0.02 || found.t > 0.98) {
      const nodeIndex = found.t <= 0.02 ? found.segmentIndex : (found.segmentIndex + 1) % path.nodes.length;
      selectObject(object.id);
      setSelectedNodeIndex(nodeIndex);
      setSelectedNodeIndices([nodeIndex]);
      return;
    }
    let result;
    try { result = insertNodeAtT(path.nodes, found.segmentIndex, found.t); } catch { return; }
    const nextPaths = object.paths.map((item, index) => index === found.pathIndex ? { ...item, nodes: result.nodes } : item);
    saveHistory();
    setObjects((current) => updateObjectById(current, object.id, { paths: nextPaths }));
    setNodeEditPaths(nextPaths);
    selectObject(object.id);
    setSelectedNodeIndex(result.index);
    setSelectedNodeIndices([result.index]);
    setVectorMessage("Node inserted at the clicked point on the outline.");
  }

  function copySelected() {
    const selected = getSelectedObjectCopies();
    if (!selected.length) return;
    objectClipboardRef.current = JSON.parse(JSON.stringify(selected));
    setClipboardReady(true);
  }

  function cutSelected() {
    if (!selectedIds.length) return;
    copySelected();
    saveHistory();
    setObjects((current) => sanitizePowerClipObjects(removeObjectsById(current, new Set(selectedIds))));
    selectObject(null);
  }

  function pasteObjects() {
    const copies = objectClipboardRef.current;
    if (!copies.length) return;
    const idMap = buildCloneIdMap(copies, "paste");
    const pasted = remapPowerClipFields(copies.map((object) => cloneObjectWithNewIds(object, "paste", 0, idMap)), idMap);
    saveHistory();
    setObjects((current) => [...current, ...pasted]);
    const pastedSelection = resolveSelectableIds(pasted.map((object) => object.id), [...objectsRef.current, ...pasted]);
    setSelectedIds(pastedSelection);
    setSelectedId(pastedSelection.at(-1) ?? null);
  }

  function selectAllObjects() {
    const ids = resolveSelectableIds(objects.map((object) => object.id));
    setSelectedIds(ids);
    setSelectedId(ids.at(-1) ?? null);
  }

  useEffect(() => {
    let active = true;
    checkAdminSession().then((admin) => listOnlineTemplates(admin).then((online) => [admin, online])).then(([admin, online]) => {
      if (!active) return;
      setIsTemplateAdmin(admin);
      setSavedTemplates((current) => [...current.filter((template) => template.source !== "online"), ...online]);
    }).catch((error) => {
      if (active && onlineTemplatesConfigured) setTemplateStorageError(error.message || "Online templates could not be loaded.");
    }).finally(() => { if (active) setOnlineTemplatesLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    readTemplates().then((templates) => {
      if (!active) return;
      setSavedTemplates((current) => [...templates, ...current.filter((template) => template.source === "online")]);
      setTemplateStorageError("");
      void migrateLegacyLocalTemplates(templates);
    }).catch((loadError) => {
      if (active) setTemplateStorageError(loadError.message || "Saved templates could not be loaded.");
    }).finally(() => { if (active) setTemplateStorageLoading(false); });
    return () => { active = false; };
  }, []);
  const uploadRef = useRef(null);
  const artworkImportRef = useRef(null);
  const svgUploadRef = useRef(null);
  const backgroundUploadRef = useRef(null);
  const textFillUploadRef = useRef(null);
  const projectFileInputRef = useRef(null);
  const canvasRef = useRef(null);
  const canvasWrapRef = useRef(null);
  const objectClipboardRef = useRef([]);
  const projectExtrasRef = useRef({});
  const dragRef = useRef(null);
  const pendingDragMoveRef = useRef(null);
  const dragMoveFrameRef = useRef(null);
  const movedDuringDragRef = useRef(false);
  const lastWorkspacePointRef = useRef(null);
  const canvasPointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const shapeIdRef = useRef(0);
  const pathDraftRef = useRef(null);
  useEffect(() => {
    const compactEditor = window.matchMedia(COMPACT_EDITOR_QUERY);
    const syncBackgroundPanel = () => {
      setBackgroundPanelOpen(!compactEditor.matches);
      setMobilePropertiesOpen(false);
    };
    compactEditor.addEventListener("change", syncBackgroundPanel);
    return () => compactEditor.removeEventListener("change", syncBackgroundPanel);
  }, []);
  useEffect(() => {
    const orientation = window.matchMedia("(orientation: portrait)");
    const fitAfterOrientationChange = () => {
      applyCanvasZoom(1);
      setCanvasViewOffset({ x: 0, y: 0 });
      setViewportWidth(window.innerWidth);
    };
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    orientation.addEventListener("change", fitAfterOrientationChange);
    window.addEventListener("resize", updateViewportWidth);
    return () => {
      orientation.removeEventListener("change", fitAfterOrientationChange);
      window.removeEventListener("resize", updateViewportWidth);
    };
  }, []);
  function changePathDraft(nextOrUpdate) {
    const next = typeof nextOrUpdate === "function" ? nextOrUpdate(pathDraftRef.current) : nextOrUpdate;
    pathDraftRef.current = next;
    setPathDraft(next);
  }
  function nextObjectId(prefix = "object") {
    shapeIdRef.current += 1;
    return `${prefix}-${shapeIdRef.current}`;
  }
  const findObject = (items, id) => {
    for (const item of items) {
      if (item.id === id) return item;
      if (item.type === "group") {
        const nested = findObject(item.children ?? [], id);
        if (nested) return nested;
      }
    }
    return null;
  };
  const findContourRoot = (items, id) => {
    const obj = items.find((o) => o.id === id);
    if (!obj) return null;
    if (obj.isContourSource) return obj;
    if (obj.contourGroupId) {
      return items.find((o) => o.isContourSource && o.contourGroupId === obj.contourGroupId) ?? null;
    }
    return null;
  };
  const contourGroupMembers = (items, root) => {
    if (!root || !Array.isArray(root.contourMemberIds)) return [];
    return root.contourMemberIds.map((mid) => items.find((o) => o.id === mid)).filter(Boolean);
  };
  const nextContourGroupId = () => nextObjectId("contour-group");
  const findBlendRoot = (items, id) => {
    const obj = items.find((o) => o.id === id);
    if (!obj) return null;
    if (obj.isBlendSource) return obj;
    if (obj.blendGroupId) {
      return items.find((o) => o.isBlendSource && o.blendGroupId === obj.blendGroupId) ?? null;
    }
    return null;
  };
  const isBlendCompatible = (object) => {
    if (!object || object.type !== "shape") return false;
    if (!["custom", ...primitiveVectorShapes].includes(object.shape)) return false;
    if (object.locked) return false;
    if (object.shape === "custom" && (!object.paths || !object.paths.length)) return false;
    return true;
  };
  const blendGroupMembers = (items, root) => {
    if (!root || !Array.isArray(root.blendMemberIds)) return [];
    return root.blendMemberIds.map((mid) => items.find((o) => o.id === mid)).filter(Boolean);
  };
  const nextBlendGroupId = () => nextObjectId("blend-group");
  const selectedObject = findObject(objects, selectedId);
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const readOnlySnapshot = () => ({
      selectedIds: [...selectedIds], selectedId,
      selectedObject: selectedObject ? { ...selectedObject } : null,
      objects: objects.map((object) => ({ ...object })),
      history: history.map((entry) => ({ ...entry, snapshot: entry.kind === "objects" ? JSON.parse(entry.snapshot) : entry.snapshot })),
      redoStack: redoStack.map((entry) => ({ ...entry, snapshot: entry.kind === "objects" ? JSON.parse(entry.snapshot) : entry.snapshot })),
    });
    Object.defineProperty(window, "__QPM_DEV_INSPECT__", { configurable: true, value: readOnlySnapshot });
    return () => { delete window.__QPM_DEV_INSPECT__; };
  }, [selectedIds, selectedId, selectedObject, objects, history, redoStack]);
  const selectedBlendRoot = findBlendRoot(objects, selectedId);
  const activeCanvasTextObject = canvasTextEdit
    ? canvasTextEdit.isNew ? canvasTextEdit.object : findObject(objects, canvasTextEdit.objectId)
    : null;
  const canEditTemplates = isTemplateAdmin;
  const selectedShapeIsVector = selectedObject?.type === "shape" && (selectedObject.shape === "custom" || primitiveVectorShapes.includes(selectedObject.shape) || islamicShapes.some((shape) => shape.id === selectedObject.shape));
  const selectedLayerIndex = objects.findIndex((object) => object.id === selectedId);
  const dimensions = canvasSize === "Custom"
    ? { width: customWidth, height: customHeight }
    : canvasSizes[canvasSize];
  const pageOrientation = dimensions.width === dimensions.height ? "square" : dimensions.width > dimensions.height ? "landscape" : "portrait";
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedObjects = objects.filter((object) => selectedIdSet.has(object.id));
  const renderableObjects = useMemo(() => flattenGroups(objects), [objects, dimensions.width, dimensions.height]);
  const smartFillFaces = useMemo(() => {
    if (activeTool !== "smartFill") return [];
    try {
      return extractPlanarFaces(smartFillSourcePaths(), { gapTolerance: smartFillOptions.gapTolerance });
    } catch {
      return [];
    }
  }, [activeTool, objects, dimensions.width, dimensions.height, smartFillOptions.gapTolerance]);
  const selectedVectorOperationEnabled = selectedObjects.length >= 2
    && selectedObjects.every((object) => object.type === "shape" && objectSupportsBoolean(object));
  const selectedBooleanOperationEnabled = selectedObjects.length >= 2
    && selectedObjects.every((object) => object.type === "image"
      || (object.type === "shape" && objectSupportsBoolean(object)));
  const breakApartCandidate = selectedObjects.length === 1 ? selectedObjects[0] : null;
  const breakApartGeometryCount = useMemo(() => {
    if (!breakApartCandidate || breakApartCandidate.type !== "shape" || breakApartCandidate.shape !== "custom" || !objectSupportsBoolean(breakApartCandidate)) return 0;
    try { return objectPolygonGeometry(breakApartCandidate)?.length ?? 0; } catch { return 0; }
  }, [breakApartCandidate, dimensions.width, dimensions.height]);
  const canBreakApartSelectedVector = breakApartGeometryCount > 1;
  const blendSourceGroupIds = new Set(objects.filter((object) => object.isBlendSource && object.blendGroupId).map((object) => object.blendGroupId));
  const canBreakApart = canBreakApartSelectedVector || selectedObjects.some((object) => object.isBlendSource || Boolean(object.blendGroupId && blendSourceGroupIds.has(object.blendGroupId)));
  const presetPhysicalSize = canvasSize === "Custom" ? null : getPresetPhysicalSize(canvasSizes[canvasSize]);
  const physicalSize = presetPhysicalSize ?? { widthIn: dimensions.width / CSS_PIXELS_PER_INCH, heightIn: dimensions.height / CSS_PIXELS_PER_INCH };
  const pageSizeSummary = `${formatUnitValue(physicalSize.widthIn * CSS_PIXELS_PER_INCH, sizeUnit)} × ${formatUnitValue(physicalSize.heightIn * CSS_PIXELS_PER_INCH, sizeUnit)} ${sizeUnit}`;
  const previewExportDimensions = getPrintExportDimensions(dimensions.width, dimensions.height, printDpi);
  const [projectSnapshot, setProjectSnapshot] = useState(() => JSON.stringify(captureProject()));
  useEffect(() => {
    const timer = window.setTimeout(() => setProjectSnapshot(JSON.stringify(captureProject())), 350);
    return () => window.clearTimeout(timer);
  }, [
    canvasSize, customWidth, customHeight, sizeUnit, printDpi, background, backgroundMode, backgroundImage,
    backgroundGradientColors, backgroundGradientThirdEnabled, backgroundGradientAngle, selectedIslamicBackgroundId, colorSettings,
    backgroundOverlayEnabled, backgroundOverlayOpacity, objects, pages, currentPageId, templateName, snapGridEnabled, guidelines, imageDerivativeVersion,
  ]);
  const hasUnsavedProjectChanges = projectFileBaseline !== undefined && projectSnapshot !== projectFileBaseline;
  const publicGalleryTemplates = publishedGalleryTemplates(savedTemplates);
  const fittedCanvas = fitWorkspacePageToViewport(
    dimensions.width,
    dimensions.height,
    canvasViewportSize.width || dimensions.width,
    canvasViewportSize.height || dimensions.height,
  );
  const workspaceCanvas = workspaceDimensions(fittedCanvas.width, fittedCanvas.height);
  const workspacePageOffset = {
    x: (workspaceCanvas.width - fittedCanvas.width) / 2,
    y: (workspaceCanvas.height - fittedCanvas.height) / 2,
  };
  const rulerViewportWidth = canvasViewportSize.width;
  const rulerViewportHeight = canvasViewportSize.height;
  const horizontalRulerTicks = createWorkspaceRulerTicks(
    rulerViewportWidth / 2 + canvasViewOffset.x - fittedCanvas.width * canvasZoom / 2 - 22,
    Math.max(0, rulerViewportWidth - 22),
    fittedCanvas.scale * canvasZoom,
    sizeUnit,
  );
  const verticalRulerTicks = createWorkspaceRulerTicks(
    rulerViewportHeight / 2 + canvasViewOffset.y - fittedCanvas.height * canvasZoom / 2 - 20,
    Math.max(0, rulerViewportHeight - 20),
    fittedCanvas.scale * canvasZoom,
    sizeUnit,
  );
  const canvasTextEditId = canvasTextEdit?.objectId ?? null;
  useEffect(() => {
    if (!canvasTextEditId) {
      focusedCanvasTextIdRef.current = null;
      return;
    }
    if (focusedCanvasTextIdRef.current === canvasTextEditId) return;
    focusedCanvasTextIdRef.current = canvasTextEditId;
    const field = canvasTextEditorRef.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    const end = field.value.length;
    field.setSelectionRange(end, end);
  }, [canvasTextEditId]);
  useEffect(() => {
    const root = findBlendRoot(objects, selectedId);
    if (root) {
      setBlendSteps(root.blendSteps);
      setBlendSpacingMode(root.blendSpacingMode);
      setBlendDistance(root.blendDistance);
      setBlendRotation(root.blendRotation);
      setBlendOrientation(root.blendOrientation);
      setBlendPathId(root.blendPathId);
      setBlendPathReverse(root.blendPathReverse);
      setBlendObjectAcceleration(root.blendObjectAcceleration ?? 0);
      setBlendColorAcceleration(root.blendColorAcceleration ?? 0);
      setBlendColorProgression(root.blendColorProgression ?? "direct");
      setBlendNodeOffset(root.blendNodeOffset ?? 0);
      blendSettingsRef.current = { steps: root.blendSteps, spacingMode: root.blendSpacingMode, distance: root.blendDistance, rotation: root.blendRotation, orientation: root.blendOrientation, pathId: root.blendPathId, pathReverse: root.blendPathReverse, objectAcceleration: root.blendObjectAcceleration ?? 0, colorAcceleration: root.blendColorAcceleration ?? 0, colorProgression: root.blendColorProgression ?? "direct", nodeOffset: root.blendNodeOffset ?? 0 };
    }
  }, [selectedId]);
  useEffect(() => {
    const root = findBlendRoot(objects, selectedId);
    if (!root) return undefined;
    const rootSettings = { steps: root.blendSteps, spacingMode: root.blendSpacingMode, distance: root.blendDistance, rotation: root.blendRotation, orientation: root.blendOrientation, pathId: root.blendPathId, pathReverse: root.blendPathReverse, objectAcceleration: root.blendObjectAcceleration ?? 0, colorAcceleration: root.blendColorAcceleration ?? 0, colorProgression: root.blendColorProgression ?? "direct", nodeOffset: root.blendNodeOffset ?? 0 };
    const current = { steps: blendSteps, spacingMode: blendSpacingMode, distance: blendDistance, rotation: blendRotation, orientation: blendOrientation, pathId: blendPathId, pathReverse: blendPathReverse, objectAcceleration: blendObjectAcceleration, colorAcceleration: blendColorAcceleration, colorProgression: blendColorProgression, nodeOffset: blendNodeOffset };
    if (JSON.stringify(current) === JSON.stringify(rootSettings)) return undefined;
    const timer = window.setTimeout(() => regenerateBlend(root, current), 250);
    return () => window.clearTimeout(timer);
  }, [blendSteps, blendSpacingMode, blendDistance, blendRotation, blendOrientation, blendPathId, blendPathReverse, blendObjectAcceleration, blendColorAcceleration, blendColorProgression, blendNodeOffset]);
  useEffect(() => {
    if (blendRegenTimerRef.current !== null) {
      window.clearTimeout(blendRegenTimerRef.current);
      blendRegenTimerRef.current = null;
    }
    const roots = objects.filter((o) => o.isBlendSource);
    let regenRoot = null;
    for (const root of roots) {
      const target = objects.find((o) => o.id === root.blendTargetId);
      if (!target) continue;
      const key = root.id;
      const current = `${root.x}|${root.y}|${root.width}|${root.height}|${target.x}|${target.y}|${target.width}|${target.height}`;
      const prev = blendLastAppliedRef.current?.[key];
      if (prev === current) continue;
      blendLastAppliedRef.current = { ...blendLastAppliedRef.current, [key]: current };
      regenRoot = root;
      break;
    }
    if (!regenRoot) return undefined;
    blendRegenTimerRef.current = window.setTimeout(() => {
      blendRegenTimerRef.current = null;
      const freshRoot = objects.find((o) => o.id === regenRoot.id && o.isBlendSource);
      if (!freshRoot) return;
      const freshTarget = objects.find((o) => o.id === freshRoot.blendTargetId);
      if (!freshTarget) return;
      const freshSettings = { steps: freshRoot.blendSteps, spacingMode: freshRoot.blendSpacingMode, distance: freshRoot.blendDistance, rotation: freshRoot.blendRotation, orientation: freshRoot.blendOrientation, pathId: freshRoot.blendPathId, pathReverse: freshRoot.blendPathReverse, objectAcceleration: freshRoot.blendObjectAcceleration ?? 0, colorAcceleration: freshRoot.blendColorAcceleration ?? 0, colorProgression: freshRoot.blendColorProgression ?? "direct", nodeOffset: freshRoot.blendNodeOffset ?? 0 };
      regenerateBlend(freshRoot, freshSettings);
    }, 400);
    return () => {
      if (blendRegenTimerRef.current !== null) {
        window.clearTimeout(blendRegenTimerRef.current);
        blendRegenTimerRef.current = null;
      }
    };
  }, [objects]);
  useEffect(() => {
    const root = findContourRoot(objects, selectedId);
    if (root) {
      setContourDistance(root.contourDistance);
      setContourSteps(root.contourSteps);
      setContourDirection(root.contourDirection);
      contourSettingsRef.current = { distance: root.contourDistance, steps: root.contourSteps, direction: root.contourDirection };
    }
  }, [selectedId]);
  useEffect(() => {
    const previous = contourSettingsRef.current;
    if (previous.distance === contourDistance && previous.steps === contourSteps && previous.direction === contourDirection) return undefined;
    contourSettingsRef.current = { distance: contourDistance, steps: contourSteps, direction: contourDirection };
    const root = findContourRoot(objects, selectedId);
    if (!root) return undefined;
    const timer = window.setTimeout(() => createContours(), 300);
    return () => window.clearTimeout(timer);
  }, [contourDistance, contourSteps, contourDirection]);
  useEffect(() => {
    if (!editor || !canvasWrapRef.current) return undefined;
    const workspace = canvasWrapRef.current;
    const onWheel = (event) => {
      if (event.target.closest("input, textarea, select, [contenteditable='true'], .editor-menu, .properties-panel, [data-wheel-scroll]")) return;
      if (!event.deltaY) return;
      event.preventDefault();
      let currentViewOffset = canvasViewOffset;
      if (buttonZoomAnimationRef.current != null) {
        cancelAnimationFrame(buttonZoomAnimationRef.current);
        buttonZoomAnimationRef.current = null;
        currentViewOffset = buttonZoomAnchorRef.current?.offset ?? currentViewOffset;
        buttonZoomAnchorRef.current = null;
        buttonZoomTargetRef.current = null;
        setCanvasViewOffset(currentViewOffset);
        applyCanvasZoom(canvasZoomRef.current);
      }
      const bounds = workspace.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
      const start = wheelZoomTargetRef.current ?? canvasZoomRef.current;
      const target = clampCanvasZoom(start * Math.pow(1.2, -Math.max(-240, Math.min(240, delta)) / 100), fittedCanvas.scale);
      if (Math.abs(target - canvasZoomRef.current) < 0.0001) return;
      wheelZoomTargetRef.current = target;
      const pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const priorAnchor = wheelZoomAnchorRef.current;
      if (!priorAnchor || Math.hypot(priorAnchor.pointer.x - pointer.x, priorAnchor.pointer.y - pointer.y) > 0.5) {
        const pageBounds = canvasRef.current?.getBoundingClientRect();
        if (!pageBounds?.width || !pageBounds?.height) return;
        wheelZoomAnchorRef.current = {
          pointer,
          offset: currentViewOffset,
          document: {
            x: (event.clientX - pageBounds.left) / pageBounds.width * fittedCanvas.width,
            y: (event.clientY - pageBounds.top) / pageBounds.height * fittedCanvas.height,
          },
        };
      }
      const anchor = wheelZoomAnchorRef.current;
      if (wheelZoomAnimationRef.current != null) cancelAnimationFrame(wheelZoomAnimationRef.current);
      let previous = performance.now();
      const animate = (now) => {
        const current = canvasZoomRef.current;
        const goal = wheelZoomTargetRef.current;
        if (goal == null || !anchor) {
          wheelZoomAnimationRef.current = null;
          return;
        }
        const elapsed = Math.min(48, now - previous);
        previous = now;
        const fraction = 1 - Math.exp(-elapsed / 48);
        const next = Math.abs(goal - current) < 0.0007 ? goal : current + (goal - current) * fraction;
        if (next !== current) {
          const desiredOffset = {
            x: anchor.pointer.x - bounds.width / 2 - (anchor.document.x - fittedCanvas.width / 2) * next,
            y: anchor.pointer.y - bounds.height / 2 - (anchor.document.y - fittedCanvas.height / 2) * next,
          };
          anchor.offset = clampCanvasPanWithMargins(desiredOffset, workspaceCanvas.width, workspaceCanvas.height, bounds.width, bounds.height, next);
          canvasZoomRef.current = next;
          if (canvasRef.current) {
            canvasRef.current.style.transform = `translate(${anchor.offset.x}px, ${anchor.offset.y}px) scale(${next})`;
            canvasRef.current.style.setProperty("--inverse-canvas-zoom", String(1 / next));
          }
          const guidelineLayer = workspace.querySelector(".workspace-guideline-layer");
          if (guidelineLayer) {
            guidelineLayer.style.transform = "";
            guidelineLayer.style.setProperty("--inverse-canvas-zoom", "1");
          }
          workspace.querySelectorAll("[style*='--inverse-canvas-zoom']:not(.workspace-guideline-layer)").forEach((element) => {
            element.style.setProperty("--inverse-canvas-zoom", String(1 / next));
          });
        }
        if (next === goal) {
          wheelZoomAnimationRef.current = null;
          wheelZoomTargetRef.current = null;
          setCanvasViewOffset(anchor.offset);
          applyCanvasZoom(goal);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            if (wheelZoomAnimationRef.current != null || wheelZoomTargetRef.current != null
              || wheelZoomAnchorRef.current !== anchor) return;
            const page = canvasRef.current?.getBoundingClientRect();
            if (page?.width && page?.height) {
              const actualX = page.left - bounds.left + anchor.document.x / fittedCanvas.width * page.width;
              const actualY = page.top - bounds.top + anchor.document.y / fittedCanvas.height * page.height;
              const correction = { x: anchor.pointer.x - actualX, y: anchor.pointer.y - actualY };
              if (Math.hypot(correction.x, correction.y) > 0.05) {
                setCanvasViewOffset((offset) => clampCanvasPanWithMargins(
                  { x: offset.x + correction.x, y: offset.y + correction.y },
                  workspaceCanvas.width, workspaceCanvas.height, bounds.width, bounds.height, goal,
                ));
              }
            }
            wheelZoomAnchorRef.current = null;
          }));
          return;
        }
        wheelZoomAnimationRef.current = requestAnimationFrame(animate);
      };
      wheelZoomAnimationRef.current = requestAnimationFrame(animate);
    };
    workspace.addEventListener("wheel", onWheel, { passive: false });
    return () => workspace.removeEventListener("wheel", onWheel);
  }, [editor, fittedCanvas.width, fittedCanvas.height, fittedCanvas.scale, workspaceCanvas.width, workspaceCanvas.height, canvasViewOffset]);

  useEffect(() => {
    if (!editor) return undefined;
    const closeMenusOutside = (event) => {
      if (event.target.closest(".editor-menu")) return;
      setOpenEditorMenuId(null);
      if (!event.target.closest(".snap-settings-popover")) document.querySelectorAll(".snap-settings-popover[open]").forEach((menu) => { menu.open = false; });
    };
    document.addEventListener("pointerdown", closeMenusOutside);
    return () => document.removeEventListener("pointerdown", closeMenusOutside);
  }, [editor]);
  useEffect(() => {
    if (!editor) return undefined;
    const element = canvasWrapRef.current;
    if (!element) return undefined;
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      setCanvasViewportSize((current) => (
        Math.abs(current.width - bounds.width) < 0.5 && Math.abs(current.height - bounds.height) < 0.5
          ? current
          : { width: bounds.width, height: bounds.height }
      ));
      const nextFit = fitWorkspacePageToViewport(dimensions.width, dimensions.height, bounds.width, bounds.height);
      const nextWorkspace = workspaceDimensions(nextFit.width, nextFit.height);
      setCanvasViewOffset((current) => clampCanvasPanWithMargins(current, nextWorkspace.width, nextWorkspace.height, bounds.width, bounds.height, canvasZoom));
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    const firstMeasure = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(firstMeasure);
      window.removeEventListener("resize", measure);
    };
  }, [editor, dimensions.width, dimensions.height, canvasZoom]);
  useEffect(() => {
    applyCanvasZoom(1);
    setCanvasViewOffset({ x: 0, y: 0 });
  }, [dimensions.width, dimensions.height]);
  const selectedIslamicBackground = islamicBackgrounds.find((design) => design.id === selectedIslamicBackgroundId);
  const activeBackgroundImage = backgroundMode === "upload"
    ? resolveImageSource(backgroundImage)
    : backgroundMode === "islamic" && selectedIslamicBackground
      ? getIslamicBackgroundSvg(selectedIslamicBackground)
      : null;
  const displayBackgroundImage = backgroundMode === "upload"
    ? resolveDisplayImageSource(backgroundImage, fittedCanvas.width * canvasZoom * (window.devicePixelRatio || 1))
    : activeBackgroundImage;
  const activeGradientColors = backgroundGradientThirdEnabled
    ? backgroundGradientColors
    : backgroundGradientColors.slice(0, 2);
  const getDisplayColor = (color) => colorSettings.mode === "cmyk" ? proofColors[color?.toLowerCase()] ?? color : color;
  const displayGradientColors = activeGradientColors.map(getDisplayColor);
  const displayBackground = getDisplayColor(background);
  const backgroundGradientCss = getCssBackgroundGradient(displayGradientColors, backgroundGradientAngle);

  function assignNativeCmyk(field) {
    const cmyk = rgbHexToCmyk(selectedObject?.[field]);
    if (!cmyk || !colorSettings.profileId) return;
    saveHistory();
    const entry = createNativeCmykColorSpace(cmyk, colorSettings.profileId);
    updateSelected({ [field]: cmykToRgbHex(entry.cmyk), colorSpaces: withNativeColorSpace(selectedObject, field, entry).colorSpaces });
  }

  function updateNativeCmykValue(field, channel, rawValue) {
    const entry = getNativeColorSpace(selectedObject, field);
    if (!entry) return;
    const value = Number(rawValue);
    const cmyk = normalizeCmykValues({ ...entry.cmyk, [channel]: Number.isFinite(value) ? value : entry.cmyk[channel] });
    const nextEntry = createNativeCmykColorSpace(cmyk, entry.profileId);
    updateSelected({ [field]: cmykToRgbHex(cmyk), colorSpaces: withNativeColorSpace(selectedObject, field, nextEntry).colorSpaces });
  }

  function clearNativeCmykValue(field) {
    if (!getNativeColorSpace(selectedObject, field)) return;
    saveHistory();
    updateSelected({ colorSpaces: withoutNativeColorSpaces(selectedObject, [field]).colorSpaces });
  }

  function renderNativeCmykFields(field) {
    if (colorSettings.mode !== "cmyk" || !selectedObject) return null;
    const hex = selectedObject[field];
    const entry = getNativeColorSpace(selectedObject, field);
    if (!entry) {
      return <div className="native-cmyk-fields">
        <small>RGB HEX {typeof hex === "string" ? hex : "—"}</small>
        <button type="button" disabled={!colorSettings.profileId} onClick={() => assignNativeCmyk(field)}>Assign CMYK values</button>
      </div>;
    }
    const profileName = iccProfiles.find((profile) => profile.id === entry.profileId)?.name;
    return <div className="native-cmyk-fields">
      <small>Native CMYK{profileName ? ` · ${profileName}` : " · profile missing"}</small>
      <div className="native-cmyk-inputs">
        {["c", "m", "y", "k"].map((channel) => <label key={channel}>{channel.toUpperCase()}<input aria-label={`Native CMYK ${channel.toUpperCase()} for ${field}`} type="number" min="0" max="100" step="1" value={entry.cmyk[channel]} onFocus={saveHistory} onChange={(event) => updateNativeCmykValue(field, channel, event.target.value)} /></label>)}
      </div>
      <small>HEX preview {typeof hex === "string" ? hex : "—"}</small>
      <button type="button" onClick={() => clearNativeCmykValue(field)}>Use RGB HEX</button>
    </div>;
  }

  function resolveSelectableObjectId(id, items = objectsRef.current) {
    if (id == null) return id;
    const object = findObject(items, id);
    if (!object || object.type !== "image" || !object.powerClipContainerId) return id;
    if (powerClipEditContainerIdRef.current === object.powerClipContainerId) return id;
    return findObject(items, object.powerClipContainerId)?.id ?? id;
  }

  function resolveSelectableIds(ids, items = objectsRef.current) {
    return [...new Set((ids ?? []).map((id) => resolveSelectableObjectId(id, items)).filter((id) => id != null))];
  }

  function selectObject(id, additive = false) {
    if (id == null) {
      setSelectedId(null);
      setSelectedIds([]);
      if (window.matchMedia(COMPACT_EDITOR_QUERY).matches) setMobilePropertiesOpen(false);
      return;
    }
    id = resolveSelectableObjectId(id);
    setSelectedId(id);
    const parentGroup = findParentGroup(objects, id);
    if (parentGroup) setExpandedGroupIds((current) => current.includes(parentGroup.id) ? current : [...current, parentGroup.id]);
    setSelectedIds((current) => additive
      ? current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
      : [id]);
    if (window.matchMedia(COMPACT_EDITOR_QUERY).matches) {
      setMobilePropertiesOpen(true);
      const type = findObject(objects, id)?.type ?? (String(id).startsWith("text-") ? "text" : String(id).startsWith("image-") ? "image" : "shape");
      setDockerTab(type === "image" ? "image" : type === "text" ? "text" : "properties");
      window.setTimeout(() => {
        const targetName = type === "text" ? "Text" : type === "image" ? "Image" : "Shape";
        const groups = [...document.querySelectorAll(".properties-panel > .text-section")];
        const target = groups.find((group) => group.querySelector("summary")?.textContent.trim() === targetName);
        groups.forEach((group) => { group.open = group === target; });
      }, 0);
    }
  }

  function findLayerObject(items, value) {
    for (const item of items) {
      if (String(item.id) === value) return item;
      if (item.type === "group") {
        const nested = findLayerObject(item.children ?? [], value);
        if (nested) return nested;
      }
    }
    return null;
  }

  function selectLayersFromEvent(event) {
    const ids = resolveSelectableIds([...event.target.selectedOptions]
      .map((option) => findLayerObject(objects, option.value)?.id)
      .filter((id) => id != null), objects);
    const child = ids.map((id) => findParentGroup(objects, id)).find(Boolean);
    setSelectedIds(ids);
    setSelectedId(ids.at(-1) ?? null);
    setGroupEditMode(Boolean(child));
    setGroupEditGroupId(child?.id ?? null);
    if (window.matchMedia(COMPACT_EDITOR_QUERY).matches) {
      setMobilePropertiesOpen(ids.length > 0);
      const selected = ids.length ? findObject(objects, ids.at(-1)) : null;
      window.setTimeout(() => {
        const name = selected?.type === "text" ? "Text" : selected?.type === "image" ? "Image" : "Shape";
        const groups = [...document.querySelectorAll(".properties-panel > .text-section")];
        const target = groups.find((group) => group.querySelector("summary")?.textContent.trim() === name);
        groups.forEach((group) => { group.open = Boolean(target) && group === target; });
      }, 0);
    }
  }

  function findParentGroup(items, id) {
    for (const item of items) {
      if (item.type !== "group") continue;
      if ((item.children ?? []).some((child) => child.id === id)) return item;
      const nested = findParentGroup(item.children ?? [], id);
      if (nested) return nested;
    }
    return null;
  }

  function positionAfterCanvasDelta(object, deltaX, deltaY, parentGroup = null) {
    if (!parentGroup) return { x: object.x + deltaX, y: object.y + deltaY };
    const rendered = transformGroupChild(object, parentGroup);
    const scale = groupScale(parentGroup);
    let dx = (rendered.x + deltaX - parentGroup.x) * dimensions.width;
    let dy = (rendered.y + deltaY - parentGroup.y) * dimensions.height;
    const radians = -(parentGroup.rotation ?? 0) * Math.PI / 180;
    const rotatedX = dx * Math.cos(radians) - dy * Math.sin(radians);
    const rotatedY = dx * Math.sin(radians) + dy * Math.cos(radians);
    dx = rotatedX * (parentGroup.flipHorizontal ? -1 : 1) / Math.max(scale.x, 0.001);
    dy = rotatedY * (parentGroup.flipVertical ? -1 : 1) / Math.max(scale.y, 0.001);
    const base = parentGroup.baseBounds ?? { x: parentGroup.x, y: parentGroup.y };
    return {
      x: (base.x * dimensions.width + dx) / dimensions.width,
      y: (base.y * dimensions.height + dy) / dimensions.height,
    };
  }

  function alignSelectedObject(alignment) {
    if (!selectedObject || selectedObject.locked || selectedIds.length !== 1 || !canvasRef.current) return;
    const canvasBounds = canvasRef.current.getBoundingClientRect();
    const element = canvasRef.current.querySelector(
      `.canvas-control-object[data-object-id="${CSS.escape(String(selectedObject.id))}"]`,
    );
    if (!element || canvasBounds.width <= 0 || canvasBounds.height <= 0) return;
    const objectBounds = element.getBoundingClientRect();
    const width = Math.min(objectBounds.width, canvasBounds.width);
    const height = Math.min(objectBounds.height, canvasBounds.height);
    const currentCenterX = objectBounds.left + objectBounds.width / 2;
    const currentCenterY = objectBounds.top + objectBounds.height / 2;
    const targetCenterX = alignment === "center" || alignment === "left" || alignment === "right"
      ? alignment === "center" || objectBounds.width >= canvasBounds.width
        ? canvasBounds.left + canvasBounds.width / 2
        : alignment === "left"
          ? canvasBounds.left + width / 2
          : canvasBounds.right - width / 2
      : Math.min(canvasBounds.right - width / 2, Math.max(canvasBounds.left + width / 2, currentCenterX));
    const targetCenterY = alignment === "center" || alignment === "top" || alignment === "bottom"
      ? alignment === "center" || objectBounds.height >= canvasBounds.height
        ? canvasBounds.top + canvasBounds.height / 2
        : alignment === "top"
          ? canvasBounds.top + height / 2
          : canvasBounds.bottom - height / 2
      : Math.min(canvasBounds.bottom - height / 2, Math.max(canvasBounds.top + height / 2, currentCenterY));
    const deltaX = (targetCenterX - currentCenterX) / canvasBounds.width * 100;
    const deltaY = (targetCenterY - currentCenterY) / canvasBounds.height * 100;
    const parentGroup = findParentGroup(objects, selectedObject.id);
    saveHistory();
    setObjects((current) => {
      const object = findObject(current, selectedObject.id);
      if (!object) return current;
      let next = updateObjectById(current, object.id, positionAfterCanvasDelta(object, deltaX, deltaY, parentGroup));
      if (object.powerClipImageId && isTopLevelObject(current, object.id) && isTopLevelObject(current, object.powerClipImageId)) {
        const content = findObject(current, object.powerClipImageId);
        if (content) next = updateObjectById(next, content.id, { x: content.x + deltaX, y: content.y + deltaY });
      }
      return next;
    });
    setCanvasViewOffset({ x: 0, y: 0 });
  }

  function effectiveSnapModes() {
    const off = snapSettings.off === true;
    return {
      guidelines: !off && snapSettings.guidelines !== false,
      objects: !off && snapSettings.objects !== false,
      page: !off && snapSettings.page !== false,
      grid: !off && snapGridEnabled,
    };
  }

  function snapRadiusPercent() {
    const rect = canvasRef.current?.getBoundingClientRect();
    const radius = Number(snapSettings.radius) || 10;
    if (!rect?.width || !rect?.height) return { x: 0, y: 0 };
    return { x: radius / rect.width * 100, y: radius / rect.height * 100 };
  }

  function buildCurrentSnapTargets(excludeIds = new Set()) {
    const modes = effectiveSnapModes();
    const guidelineTargets = guidelines.map((guide) => ({
      ...guide,
      positionPct: guide.axis === "vertical"
        ? guide.position / dimensions.width * 100
        : guide.position / dimensions.height * 100,
    }));
    return buildSnapTargets({
      objects: flattenGroups(objects),
      guidelines: guidelineTargets,
      pageWidthPx: dimensions.width,
      pageHeightPx: dimensions.height,
      modes,
      excludeIds,
    });
  }

  function clearSnapFeedback() {
    setSnapFeedback((current) => current ? null : current);
  }

  function runSnap(candidates, excludeIds = new Set(), { includeGrid = false } = {}) {
    const modes = effectiveSnapModes();
    if (!modes.guidelines && !modes.objects && !modes.page && !(includeGrid && modes.grid)) {
      clearSnapFeedback();
      return { dx: 0, dy: 0, lines: [], markers: [], label: null };
    }
    const targets = buildCurrentSnapTargets(excludeIds);
    const radius = snapRadiusPercent();
    const result = findSnapAdjustment(candidates, targets, radius.x, radius.y, includeGrid && modes.grid ? 2 : 0);
    setSnapFeedback(result.label ? { lines: result.lines, markers: result.markers, label: result.label } : null);
    return result;
  }

  function resolvedSelectionPairs() {
    const ids = resolveSelectableIds(selectedIds);
    const pairs = [];
    for (const id of ids) {
      const object = findObject(objects, id);
      if (object) pairs.push({ id, object });
    }
    return pairs;
  }

  function moveObjectsByDeltas(deltaById) {
    const entries = [...deltaById.entries()].filter(([, delta]) => Math.abs(delta.dx) > 1e-9 || Math.abs(delta.dy) > 1e-9);
    if (!entries.length) return false;
    const powerClipFollows = [];
    for (const [id] of entries) {
      const object = findObject(objects, id);
      if (object?.powerClipImageId && !deltaById.has(object.powerClipImageId)) {
        const content = findObject(objects, object.powerClipImageId);
        if (content) powerClipFollows.push({ container: { ...object }, content: { ...content } });
      }
    }
    saveHistory();
    // Record the selection belonging to the pre-move snapshot so undo restores
    // the full multi-selection (a stale entry for the same snapshot may exist).
    historySelectionSnapshotsRef.current.set(serializeObjectSnapshot(objects), [...selectedIds]);
    while (historySelectionSnapshotsRef.current.size > 100) {
      historySelectionSnapshotsRef.current.delete(historySelectionSnapshotsRef.current.keys().next().value);
    }
    setObjects((current) => {
      let next = current;
      for (const [id, delta] of entries) {
        const object = findObject(next, id);
        if (!object) continue;
        const parentGroup = findParentGroup(next, id);
        next = updateObjectById(next, id, positionAfterCanvasDelta(object, delta.dx, delta.dy, parentGroup));
      }
      for (const follow of powerClipFollows) {
        const nextContainer = findObject(next, follow.container.id);
        if (nextContainer) next = updateObjectById(next, follow.content.id, mapPowerClipContentWithContainer(follow.container, nextContainer, follow.content));
      }
      return next;
    });
    return true;
  }

  function alignSelectionOnShortcut(kind) {
    if (pathDraft) return false;
    const pairs = resolvedSelectionPairs();
    if (pairs.length < 2) return false;
    const aabbs = pairs.map(({ object }) => getObjectAabb(object, dimensions.width, dimensions.height));
    if (aabbs.some((box) => !box)) return false;
    const reference = aabbs.at(-1);
    const deltas = new Map();
    pairs.forEach(({ id }, index) => {
      if (index === pairs.length - 1) return;
      deltas.set(id, alignmentDeltaFor(kind, aabbs[index], reference));
    });
    return moveObjectsByDeltas(deltas);
  }

  function centerSelectionOnPage() {
    const pairs = resolvedSelectionPairs();
    if (!pairs.length) return false;
    const aabbs = pairs.map(({ object }) => getObjectAabb(object, dimensions.width, dimensions.height));
    const union = unionAabb(aabbs);
    if (!union) return false;
    const delta = {
      dx: PAGE_CENTER_AABB.centerX - union.centerX,
      dy: PAGE_CENTER_AABB.centerY - union.centerY,
    };
    const deltas = new Map(pairs.map(({ id }) => [id, delta]));
    moveObjectsByDeltas(deltas);
    return true;
  }

  function selectionLocked() {
    return selectedIds.some((id) => Boolean(findObject(objects, id)?.locked));
  }

  function rotateSelectionBy(degrees) {
    if (!selectedIds.length || selectionLocked()) return false;
    saveHistory();
    const step = ((degrees % 360) + 360) % 360;
    setObjects((current) => {
      let next = current;
      for (const id of selectedIds) {
        const object = findObject(current, id);
        if (!object) continue;
        const rotation = Math.round((((Number(object.rotation) || 0) + step) % 360 + 360) % 360);
        next = updateObjectById(next, id, { rotation });
      }
      return next;
    });
    return true;
  }

  function applyAlignment(alignment) {
    if (!selectedIds.length || pathDraft) return false;
    if (alignment === "page-center") return centerSelectionOnPage();
    if (alignment === "flip-horizontal") {
      flipSelected("horizontal");
      return true;
    }
    if (alignment === "flip-vertical") {
      flipSelected("vertical");
      return true;
    }
    if (alignment === "rotate-90") return rotateSelectionBy(90);
    if (alignment === "rotate-neg-90") return rotateSelectionBy(-90);
    if (selectionLocked()) return false;
    if (selectedIds.length === 1) {
      alignSelectedObject(alignment);
      return true;
    }
    if (alignment === "center") {
      const pairs = resolvedSelectionPairs();
      if (pairs.length < 2) return false;
      const aabbs = pairs.map(({ object }) => getObjectAabb(object, dimensions.width, dimensions.height));
      if (aabbs.some((box) => !box)) return false;
      const reference = aabbs.at(-1);
      const deltas = new Map();
      pairs.forEach(({ id }, index) => {
        if (index === pairs.length - 1) return;
        deltas.set(id, { dx: reference.centerX - aabbs[index].centerX, dy: reference.centerY - aabbs[index].centerY });
      });
      return moveObjectsByDeltas(deltas);
    }
    return alignSelectionOnShortcut(alignment);
  }

  function setSelectionLocked(locked) {
    if (!selectedIds.length) return;
    saveHistory();
    setObjects((current) => {
      let next = current;
      for (const id of selectedIds) {
        if (findObject(current, id)) next = updateObjectById(next, id, { locked });
      }
      return next;
    });
  }

  function locateSelectedObject() {
    if (!selectedObject || !canvasRef.current) return;
    canvasRef.current.scrollIntoView({ block: "center", inline: "center" });
    const canvasBounds = canvasRef.current.getBoundingClientRect();
    const element = canvasRef.current.querySelector(
      `.canvas-control-object[data-object-id="${CSS.escape(String(selectedObject.id))}"]`,
    );
    if (!element) return;
    const objectBounds = element.getBoundingClientRect();
    setCanvasViewOffset((current) => ({
      x: current.x + canvasBounds.left + canvasBounds.width / 2 - (objectBounds.left + objectBounds.width / 2),
      y: current.y + canvasBounds.top + canvasBounds.height / 2 - (objectBounds.top + objectBounds.height / 2),
    }));
  }

  function resetCanvasView() {
    setCanvasViewOffset({ x: 0, y: 0 });
    applyCanvasZoom(1);
  }

  function closePageSetup() {
    setDocumentSizeOpen(false);
    resetCanvasView();
  }

  function clampCanvasViewOffset(offset, zoom = canvasZoom, preserveAnchor = false) {
    const wrap = canvasWrapRef.current;
    const viewportWidth = canvasViewportSize.width || wrap?.clientWidth || fittedCanvas.width;
    const viewportHeight = canvasViewportSize.height || wrap?.clientHeight || fittedCanvas.height;
    return preserveAnchor
      ? clampCanvasPanWithMargins(offset, workspaceCanvas.width, workspaceCanvas.height, viewportWidth, viewportHeight, zoom)
      : clampCanvasPan(offset, workspaceCanvas.width, workspaceCanvas.height, viewportWidth, viewportHeight, zoom);
  }

  function changeCanvasZoom(multiplier, anchorPoint = null) {
    if (viewportWidth <= 600) {
      const wrap = canvasWrapRef.current;
      const canvas = canvasRef.current;
      const bounds = wrap?.getBoundingClientRect();
      if (wrap && canvas && bounds?.width && bounds?.height) {
        let currentViewOffset = canvasViewOffset;
        if (wheelZoomAnimationRef.current != null) {
          cancelAnimationFrame(wheelZoomAnimationRef.current);
          wheelZoomAnimationRef.current = null;
          currentViewOffset = wheelZoomAnchorRef.current?.offset ?? currentViewOffset;
          wheelZoomTargetRef.current = null;
          wheelZoomAnchorRef.current = null;
          setCanvasViewOffset(currentViewOffset);
          applyCanvasZoom(canvasZoomRef.current);
        }

        const goal = clampCanvasZoom(
          (buttonZoomTargetRef.current ?? canvasZoomRef.current) * multiplier,
          fittedCanvas.scale,
        );
        buttonZoomTargetRef.current = goal;
        if (buttonZoomAnimationRef.current == null) {
          const current = canvasZoomRef.current;
          buttonZoomAnchorRef.current = {
            zoom: current,
            offset: currentViewOffset,
            point: anchorPoint ?? { x: bounds.width / 2, y: bounds.height / 2 },
            bounds,
            previousTime: performance.now(),
          };
          const animateButtonZoom = (now) => {
            const anchor = buttonZoomAnchorRef.current;
            const target = buttonZoomTargetRef.current;
            if (!anchor || target == null) {
              buttonZoomAnimationRef.current = null;
              return;
            }
            const elapsed = Math.min(48, Math.max(0, now - anchor.previousTime));
            anchor.previousTime = now;
            const from = canvasZoomRef.current;
            const fraction = 1 - Math.exp(-elapsed / 52);
            const next = Math.abs(target - from) < 0.0005 ? target : from + (target - from) * fraction;
            if (next !== from) {
              const offset = zoomOffsetAtPoint(
                anchor.offset, anchor.zoom, next, anchor.point.x, anchor.point.y,
                anchor.bounds.width, anchor.bounds.height, fittedCanvas.width, fittedCanvas.height,
                true, workspaceCanvas.width, workspaceCanvas.height,
              );
              canvasZoomRef.current = next;
              canvas.style.transform = `translate(${offset.x}px, ${offset.y}px) scale(${next})`;
              canvas.style.setProperty("--inverse-canvas-zoom", String(1 / next));
              wrap.querySelectorAll("[style*='--inverse-canvas-zoom']").forEach((element) => {
                if (element !== canvas) element.style.setProperty("--inverse-canvas-zoom", String(1 / next));
              });
              document.querySelectorAll(".zoom-readout, .command-zoom-value").forEach((element) => {
                element.textContent = `${Math.round(next * fittedCanvas.scale * 100)}%`;
              });
              anchor.offset = offset;
            }
            if (next === target) {
              buttonZoomAnimationRef.current = null;
              buttonZoomTargetRef.current = null;
              buttonZoomAnchorRef.current = null;
              setCanvasViewOffset(anchor.offset);
              applyCanvasZoom(target);
              return;
            }
            buttonZoomAnimationRef.current = requestAnimationFrame(animateButtonZoom);
          };
          buttonZoomAnimationRef.current = requestAnimationFrame(animateButtonZoom);
        }
        return;
      }
    }
    const nextZoom = clampCanvasZoom(canvasZoom * multiplier, fittedCanvas.scale);
    applyCanvasZoom(nextZoom);
    const wrap = canvasWrapRef.current;
    const bounds = wrap?.getBoundingClientRect();
    if (!bounds?.width || !bounds?.height) {
      setCanvasViewOffset((current) => clampCanvasViewOffset(current, nextZoom, true));
      return;
    }
    const point = anchorPoint ?? { x: bounds.width / 2, y: bounds.height / 2 };
    setCanvasViewOffset((current) => zoomOffsetAtPoint(current, canvasZoom, nextZoom, point.x, point.y,
      bounds.width, bounds.height, fittedCanvas.width, fittedCanvas.height, true, workspaceCanvas.width, workspaceCanvas.height));
  }

  function zoomCanvasToActualSize() {
    const nextZoom = clampCanvasZoom(1 / Math.max(fittedCanvas.scale, 0.001), fittedCanvas.scale);
    applyCanvasZoom(nextZoom);
    setCanvasViewOffset((current) => clampCanvasViewOffset(current, nextZoom));
  }

  function fitWorkspaceInView() {
    const zoom = fitWorkspaceZoom(
      dimensions.width,
      dimensions.height,
      canvasViewportSize.width || canvasWrapRef.current?.clientWidth || 0,
      canvasViewportSize.height || canvasWrapRef.current?.clientHeight || 0,
    );
    if (!zoom) return;
    setCanvasViewOffset({ x: 0, y: 0 });
    applyCanvasZoom(zoom);
  }

  function fitObjectsInView(ids) {
    const chosen = objects.filter((object) => ids.includes(object.id));
    if (!chosen.length || !canvasViewportSize.width || !canvasViewportSize.height) return;
    const boxes = chosen.map((object) => {
      const widthPercent = object.type === "text"
        ? Math.min(95, Math.max(8, (String(object.text ?? "").length * (object.fontSize ?? 32) * 0.58 / dimensions.width) * 100))
        : object.width ?? (object.type === "image" ? 36 : 18);
      const heightPercent = object.type === "text"
        ? Math.min(60, Math.max(5, ((object.fontSize ?? 32) * (String(object.text ?? "").split("\n").length + 1.2) / dimensions.height) * 100))
        : object.height ?? (object.type === "image" ? widthPercent : 18);
      return {
        left: object.x / 100 * fittedCanvas.width - widthPercent / 200 * fittedCanvas.width,
        top: object.y / 100 * fittedCanvas.height - heightPercent / 200 * fittedCanvas.height,
        right: object.x / 100 * fittedCanvas.width + widthPercent / 200 * fittedCanvas.width,
        bottom: object.y / 100 * fittedCanvas.height + heightPercent / 200 * fittedCanvas.height,
      };
    });
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    const fit = fitBoundsInViewport({ x: left, y: top, width: Math.max(0.01, right - left), height: Math.max(0.01, bottom - top) },
      fittedCanvas.width, fittedCanvas.height, canvasViewportSize.width, canvasViewportSize.height, workspaceCanvas.width, workspaceCanvas.height, fittedCanvas.scale);
    if (!fit) return;
    applyCanvasZoom(fit.zoom);
    setCanvasViewOffset(fit.offset);
  }

  function fitSelectionInView() {
    fitObjectsInView(selectedIds);
  }

  function fitDrawingInView() {
    fitObjectsInView(objects.map((object) => object.id));
  }

  function closeMobileProperties() {
    setMobilePropertiesOpen(false);
    setBackgroundPanelOpen(false);
    document.querySelectorAll(".properties-panel > .text-section[open]").forEach((section) => { section.open = false; });
  }

  function deselectAll() {
    selectObject(null);
  }

  function toggleFullscreen() {
    const root = document.documentElement;
    const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
    const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (request) Promise.resolve(request.call(root)).catch(() => {});
    } else if (exit) {
      Promise.resolve(exit.call(document)).catch(() => {});
    }
  }

  function openHelp(section = "shortcuts") {
    setHelpDialogSection(section);
    setHelpDialogOpen(true);
  }

  function closeDocument() {
    if (!confirmProjectReplacement(hasUnsavedProjectChanges)) return;
    setEditor(false);
  }

  function openMobileProperty(section) {
    if (section === "background") {
      setBackgroundPanelOpen(true);
      setDocumentSizeOpen(true);
      return;
    }
    const targetSelector = section === "arrange"
      ? ".properties-panel > .text-section:nth-of-type(1)"
      : null;
    setBackgroundPanelOpen(false);
    window.setTimeout(() => {
      const target = targetSelector
        ? document.querySelector(targetSelector)
        : [...document.querySelectorAll(".properties-panel > .text-section")].find((item) => (
            item.querySelector("summary")?.textContent.trim() === (selectedObject?.type === "text" ? "Text" : selectedObject?.type === "image" ? "Image" : "Shape")
          ));
      document.querySelectorAll(".properties-panel > .text-section[open]").forEach((item) => {
        if (item !== target) item.open = false;
      });
      if (target && section !== "background") target.open = true;
    }, 0);
    setMobilePropertiesOpen(true);
  }

  function updateObjectById(items, id, updates) {
    return items.map((item) => {
      if (item.id === id) {
        let next = { ...item, ...updates };
        if (!("colorSpaces" in updates)) {
          const clearedFields = COLOR_PAINT_FIELDS.filter((field) => field in updates && typeof updates[field] === "string");
          if (clearedFields.length) next = withoutNativeColorSpaces(next, clearedFields);
        }
        return next;
      }
      if (item.type === "group") return { ...item, children: updateObjectById(item.children ?? [], id, updates) };
      return item;
    });
  }

  function groupScale(group) {
    return {
      x: group.width / Math.max(group.baseBounds?.width ?? group.width, 0.001),
      y: group.height / Math.max(group.baseBounds?.height ?? group.height, 0.001),
    };
  }

  function transformGroupChild(child, group) {
    const scale = groupScale(group);
    const base = group.baseBounds ?? { x: group.x, y: group.y, width: group.width, height: group.height };
    const canvasWidth = dimensions.width;
    const canvasHeight = dimensions.height;
    let dx = ((child.x - base.x) * canvasWidth) * scale.x;
    let dy = ((child.y - base.y) * canvasHeight) * scale.y;
    if (group.flipHorizontal) dx *= -1;
    if (group.flipVertical) dy *= -1;
    const radians = (group.rotation ?? 0) * Math.PI / 180;
    const centerX = group.x + (dx * Math.cos(radians) - dy * Math.sin(radians)) / canvasWidth;
    const centerY = group.y + (dx * Math.sin(radians) + dy * Math.cos(radians)) / canvasHeight;
    const scaleFactor = Math.sqrt(Math.abs(scale.x * scale.y));
    const next = {
      ...child,
      x: centerX,
      y: centerY,
      rotation: (child.rotation ?? 0) + (group.rotation ?? 0),
      flipHorizontal: Boolean(child.flipHorizontal) !== Boolean(group.flipHorizontal),
      flipVertical: Boolean(child.flipVertical) !== Boolean(group.flipVertical),
      opacity: (child.opacity ?? 100) * (group.opacity ?? 100) / 100,
      transparencyMasks: [
        ...(child.transparencyMasks ?? []),
        ...(group.transparencyMask ? [group.transparencyMask] : []),
      ],
      groupId: group.id,
    };
    if (child.type === "image") next.width = (child.width ?? 36) * scaleFactor;
    else if (child.type === "text") next.fontSize = (child.fontSize ?? 36) * scaleFactor;
    else if (child.type === "shape") {
      if (islamicShapes.some((shape) => shape.id === child.shape) || child.shape === "custom") {
        next.width = (child.width ?? 38) * scale.x;
        next.height = (child.height ?? 38) * scale.y;
      } else {
        next.width = (child.width ?? 140) * scale.x;
        next.height = (child.height ?? 16) * scale.y;
      }
    }
    return next;
  }

  function flattenGroups(items) {
    return items.flatMap((item) => {
      if (item.type !== "group") return [item];
      return flattenGroups((item.children ?? []).map((child) => transformGroupChild(child, item)));
    });
  }

  function saveHistory(snapshot = serializeObjectSnapshot(objects), kind = "objects") {
    // React may pass a pointer event when this function is used directly as a handler.
    if (typeof snapshot !== "string") snapshot = serializeObjectSnapshot(objects);
    if (import.meta.env.DEV) {
      const seq = (window.__QPM_TRACE_SEQ__ = (window.__QPM_TRACE_SEQ__ ?? 0) + 1);
      console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ seq, event: "saveHistory-call", kind, caller: new Error().stack?.split("\n").slice(2, 5), selectedIds, selectedId, selectedObject: selectedObject ? { ...selectedObject } : null, objects: objects.map((item) => ({ ...item })), serialized: JSON.parse(snapshot), historyLength: history.length, top: history.at(-1) ?? null, redoLength: redoStack.length }));
    }
    setHistory((previous) => {
      const next = pushHistoryEntry(previous, { kind, snapshot });
      if (import.meta.env.DEV) { const seq = (window.__QPM_TRACE_SEQ__ = (window.__QPM_TRACE_SEQ__ ?? 0) + 1); console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ seq, event: "saveHistory-commit", beforeLength: previous.length, afterLength: next.length, entry: next.at(-1) })); }
      return next;
    });
    setRedoStack([]);
  }

  function beginEffectRangeHistory(field, event) {
    if (event?.type === "keydown" && !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) return;
    if (effectRangeHistoryRef.current.has(field)) {
      if (event?.type === "pointerdown" && (!effectRangePointerRef.current || effectRangePointerRef.current.field !== field)) {
        effectRangePointerRef.current = { field, x: event.clientX, y: event.clientY };
      }
      return;
    }
    effectRangeHistoryRef.current.add(field);
    effectRangePointerRef.current = event?.type === "pointerdown" ? { field, x: event.clientX, y: event.clientY } : null;
    saveHistory();
  }

  function endEffectRangeHistory(field, event) {
    if (!effectRangeHistoryRef.current.has(field)) return;
    if (event?.type === "pointerup") {
      const pointer = effectRangePointerRef.current;
      const moved = pointer && (Math.abs(event.clientX - pointer.x) > 3 || Math.abs(event.clientY - pointer.y) > 3);
      if (!moved) return;
    }
    effectRangeHistoryRef.current.delete(field);
    if (effectRangePointerRef.current?.field === field) effectRangePointerRef.current = null;
  }

  function beginTextEdit(object) {
    if (!object) return;
    textEditSessionRef.current = {
      objectId: object.id,
      originalText: object.text,
      snapshot: serializeObjectSnapshot(objects),
      recorded: false,
      appended: false,
    };
  }

  function updateTextFromEditor(value) {
    const object = objects.find((item) => item.id === selectedId);
    if (!object) return;

    let session = textEditSessionRef.current;
    if (!session || session.objectId !== object.id) {
      beginTextEdit(object);
      session = textEditSessionRef.current;
    }

    if (value !== object.text) {
      if (value !== session.originalText && !session.recorded) {
        const lastHistoryEntry = history.at(-1);
        session.appended = lastHistoryEntry?.kind !== "objects" || lastHistoryEntry.snapshot !== session.snapshot;
        if (session.appended) {
          setHistory((previous) => previous.at(-1)?.kind === "objects" && previous.at(-1).snapshot === session.snapshot
            ? previous
            : [...previous, { kind: "objects", snapshot: session.snapshot }]);
        }
        setRedoStack([]);
        session.recorded = true;
      } else if (value === session.originalText && session.recorded) {
        if (session.appended) {
          setHistory((previous) => previous.at(-1)?.kind === "objects" && previous.at(-1).snapshot === session.snapshot
            ? previous.slice(0, -1)
            : previous);
        }
        session.recorded = false;
        session.appended = false;
      }
    }

    updateSelected({ text: value });
  }

  function endTextEdit(objectId) {
    if (textEditSessionRef.current?.objectId === objectId) {
      textEditSessionRef.current = null;
    }
  }

function undo() {
  if (import.meta.env.DEV) console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ event: "undo-enter", selectedIds, selectedId, objects: objects.map((item) => ({ ...item })), historyLength: history.length, redoLength: redoStack.length, top: history.at(-1) ?? null }));
  if (pathDraft?.length) {
    changePathDraft((current) => current.length > 1 ? current.slice(0, -1) : null);
    return;
  }
  if (!history.length) return;

  const last =
    history[history.length - 1];

  if (last.kind === "guidelines") {
    const restoredGuidelines = normalizeGuidelines(JSON.parse(last.snapshot));
    setRedoStack((previous) => [...previous, { kind: "guidelines", snapshot: JSON.stringify(guidelines) }]);
    setGuidelines(restoredGuidelines);
    setSelectedGuidelineId((current) => restoredGuidelines.some((guide) => guide.id === current) ? current : restoredGuidelines.at(-1)?.id ?? null);
  } else {
    historySelectionSnapshotsRef.current.set(serializeObjectSnapshot(objects), [...selectedIds]);
    setRedoStack((previous) => [...previous, { kind: "objects", snapshot: serializeObjectSnapshot(objects) }]);
    const restored = restoreObjectSnapshot(last.snapshot);
    if (import.meta.env.DEV) console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ event: "undo-restored", restored, selectedIds }));
    setObjects(restored);
    if (imageNodeEditId) setImagePolygonDraft(findObject(restored, imageNodeEditId)?.imageClipPolygon ?? [...DEFAULT_IMAGE_POLYGON]);
    if (nodeEditObjectId) setNodeEditPaths(findObject(restored, nodeEditObjectId)?.paths ?? null);
    const rememberedSelection = historySelectionSnapshotsRef.current.get(last.snapshot);
    const stillSelected = resolveSelectableIds((rememberedSelection ?? selectedIds).filter((id) => findObject(restored, id)), restored);
    setSelectedIds(stillSelected);
    setSelectedId(stillSelected.at(-1) ?? null);
  }

  setHistory((prev) =>
    prev.slice(0, -1)
  );
}
function redo() {
  if (import.meta.env.DEV) console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ event: "redo-enter", selectedIds, selectedId, objects: objects.map((item) => ({ ...item })), historyLength: history.length, redoLength: redoStack.length, top: redoStack.at(-1) ?? null }));
  if (!redoStack.length) return;

  const last =
    redoStack[redoStack.length - 1];

  if (last.kind === "guidelines") {
    const restoredGuidelines = normalizeGuidelines(JSON.parse(last.snapshot));
    setHistory((previous) => [...previous, { kind: "guidelines", snapshot: JSON.stringify(guidelines) }]);
    setGuidelines(restoredGuidelines);
    setSelectedGuidelineId((current) => restoredGuidelines.some((guide) => guide.id === current) ? current : restoredGuidelines.at(-1)?.id ?? null);
  } else {
    historySelectionSnapshotsRef.current.set(serializeObjectSnapshot(objects), [...selectedIds]);
    setHistory((previous) => pushHistoryEntry(previous, { kind: "objects", snapshot: serializeObjectSnapshot(objects) }));
    const restored = restoreObjectSnapshot(last.snapshot);
    if (import.meta.env.DEV) console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ event: "redo-restored", restored, selectedIds }));
    setObjects(restored);
    if (imageNodeEditId) setImagePolygonDraft(findObject(restored, imageNodeEditId)?.imageClipPolygon ?? [...DEFAULT_IMAGE_POLYGON]);
    if (nodeEditObjectId) setNodeEditPaths(findObject(restored, nodeEditObjectId)?.paths ?? null);
    const rememberedSelection = historySelectionSnapshotsRef.current.get(last.snapshot);
    const stillSelected = resolveSelectableIds((rememberedSelection ?? selectedIds).filter((id) => findObject(restored, id)), restored);
    setSelectedIds(stillSelected);
    setSelectedId(stillSelected.at(-1) ?? null);
  }

  setRedoStack((prev) =>
    prev.slice(0, -1)
  );
}

function addPage() {

  const nextPageNumber = pages.reduce((highest, page) => {
    const match = String(page.name ?? "").match(/^Page\s+(\d+)$/i);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0) + 1;
  const nextPageId = pages.reduce((highest, page) => {
    const id = Number(page.id);
    return Number.isSafeInteger(id) ? Math.max(highest, id + 1) : highest;
  }, Date.now());
  const newPage = {
    id: nextPageId,
    name: `Page ${nextPageNumber}`,
    objects: []
  };

  setPages((current) => [
    ...current,
    newPage
  ]);

  switchPage(newPage.id);
}

function renamePage(pageId) {

  const name = prompt("Page Name");

  if (!name) return;

  setPages((current) =>
    current.map((page) =>
      page.id === pageId
        ? {
            ...page,
            name
          }
        : page
    )
  );
}
function deletePage(pageId) {

  if (pages.length === 1) {
    alert("At least one page is required");
    return;
  }

  const remainingPages =
    pages.filter(
      (page) => page.id !== pageId
    );

  setPages(remainingPages);
  pageHistoryRef.current.delete(String(pageId));
  pageRedoHistoryRef.current.delete(String(pageId));

  if (currentPageId === pageId) {
    const nextId = remainingPages[0].id;
    setHistory(pageHistoryRef.current.get(String(nextId)) ?? []);
    setRedoStack(pageRedoHistoryRef.current.get(String(nextId)) ?? []);
    setSelectedId(null);
    setSelectedIds([]);
    setGroupEditMode(false);
    setGroupEditGroupId(null);
    setCurrentPageId(nextId);
  }
}

function switchPage(pageId) {
  if (String(pageId) === String(currentPageId)) return;
  pageHistoryRef.current.set(String(currentPageId), history);
  pageRedoHistoryRef.current.set(String(currentPageId), redoStack);
  setPages((current) => current.map((page) => (
    String(page.id) === String(currentPageId) ? { ...page, objects } : page
  )));
  setHistory(pageHistoryRef.current.get(String(pageId)) ?? []);
  setRedoStack(pageRedoHistoryRef.current.get(String(pageId)) ?? []);
  setSelectedId(null);
  setSelectedIds([]);
  setGroupEditMode(false);
  setGroupEditGroupId(null);
  setCurrentPageId(pageId);
}

function renderPageTabs(compact = false) {
  return <nav className={`page-tabs${compact ? " is-compact" : ""}`} aria-label="Document pages">
    <button type="button" className="page-tab-add" aria-label="Add Page" title="Add Page" onClick={addPage}>+</button>
    <div className="page-tabs-list" role="tablist" aria-label="Pages">
      {pages.map((page, index) => <button
        key={page.id}
        type="button"
        role="tab"
        aria-selected={currentPageId === page.id}
        aria-label={page.name}
        title={page.name}
        className={`page-tab${currentPageId === page.id ? " is-current" : ""}`}
        onClick={() => switchPage(page.id)}
      >{compact ? `${index + 1}` : page.name}</button>)}
    </div>
  </nav>;
}

  function resetPoster() {
    setCanvasSize("ISO A4 Portrait");
    setCustomWidth(canvasSizes["ISO A4 Portrait"].width);
    setCustomHeight(canvasSizes["ISO A4 Portrait"].height);
    setBackground("#ffffff");
    setBackgroundMode("solid");
    setBackgroundImage(null);
    setSelectedIslamicBackgroundId(null);
    setBackgroundOverlayEnabled(false);
    setObjects([]);
    setGuidelines([]);
    setSelectedGuidelineId(null);
    setGuidePlacementAxis(null);
    setPreviewGuideline(null);
    setCanvasTextEdit(null);
    canvasTextEditRef.current = null;
    setSelectedId(null);
    setSelectedIds([]);
    changePathDraft(null);
    setActiveTool("select");
    setTemplateName("Create New Poster");
  }

  function resetBackground() {
    setBackground("#ffffff");
    setBackgroundMode("solid");
    setBackgroundImage(null);
    setSelectedIslamicBackgroundId(null);
    setBackgroundGradientColors(["#10261f", "#31704b", "#ddbf72"]);
    setBackgroundGradientThirdEnabled(false);
    setBackgroundGradientAngle(35);
    setBackgroundOverlayEnabled(false);
    setBackgroundOverlayOpacity(25);
    setGuidelines([]);
  }

  function resetProjectState() {
    projectExtrasRef.current = {};
    resetPoster();
    setSizeUnit("mm");
    setPrintDpi(DEFAULT_PRINT_DPI);
    setColorSettings(createDocumentColorSettings());
    setDimensionError("");
    setCanvasViewOffset({ x: 0, y: 0 });
    setPages([{ id: 1, name: "Page 1", objects: [] }]);
    setCurrentPageId(1);
    setBackgroundGradientColors(["#10261f", "#31704b", "#ddbf72"]);
    setBackgroundGradientThirdEnabled(false);
    setBackgroundGradientAngle(35);
    setBackgroundOverlayOpacity(25);
    setSnapGridEnabled(true);
    setHistory([]);
    setRedoStack([]);
    pageHistoryRef.current.clear();
    pageRedoHistoryRef.current.clear();
    setActiveProjectId(null);
    setActiveProjectName("");
    setProjectFileHandle(null);
    setProjectFileMessage("");
    baselinePendingRef.current = true;
  }

  function startBlankPoster() {
    createNewProject();
  }

  function createNewProject() {
    if (!confirmProjectReplacement(hasUnsavedProjectChanges)) return;
    resetProjectState();
    setDocumentSizeOpen(true);
    setEditor(true);
  }

  function openTemplate(template) {
    resetProjectState();
    const mainId = `${template.id}-main`;
    setCanvasSize("Square 1080x1080");
    setCustomWidth(1080);
    setCustomHeight(1080);
    setBackground(template.background);
    setBackgroundMode("solid");
    setBackgroundImage(null);
    setSelectedIslamicBackgroundId(null);
    setBackgroundOverlayEnabled(false);
    setObjects([
      { id: `${template.id}-frame`, type: "shape", shape: "circle-outline", x: 50, y: 48, width: 236, height: 236, color: template.accent },
      { id: `${template.id}-divider`, type: "shape", shape: "line", x: 50, y: 58, width: 128, height: 3, color: template.accent },
      { id: `${template.id}-subtitle`, type: "text", text: template.subtitle, x: 50, y: 67, fontSize: 18, ...textEffectDefaults, color: template.textColor, bold: false, align: "center", fontFamily: "Arial, sans-serif" },
      { id: mainId, type: "text", text: template.text, x: 50, y: 47, fontSize: template.fontSize, ...textEffectDefaults, color: template.textColor, bold: true, align: "center", fontFamily: "Arial, sans-serif" },
    ]);
    selectObject(mainId);
    setTemplateName(template.name);
    setEditor(true);
  }

  function updateSelected(updates) {
    if (import.meta.env.DEV) { const seq = (window.__QPM_TRACE_SEQ__ = (window.__QPM_TRACE_SEQ__ ?? 0) + 1); console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ seq, event: "updateSelected-call", selectedId, updates, current: findObject(objects, selectedId) })); }
    setObjects((current) => {
      let next = updateObjectById(current, selectedId, updates);
      const previous = findObject(current, selectedId);
      const updated = findObject(next, selectedId);
      if (previous?.powerClipImageId && updated && ["x", "y", "width", "height", "rotation"].some((key) => key in updates)
        && isTopLevelObject(current, previous.id) && isTopLevelObject(current, previous.powerClipImageId)) {
        const content = findObject(current, previous.powerClipImageId);
        if (content) next = updateObjectById(next, content.id, mapPowerClipContentWithContainer(previous, updated, content));
      }
      if (import.meta.env.DEV) { const seq = (window.__QPM_TRACE_SEQ__ = (window.__QPM_TRACE_SEQ__ ?? 0) + 1); console.info("[QPM_HISTORY_TRACE]", JSON.stringify({ seq, event: "updateSelected-commit", selectedId, updated: findObject(next, selectedId) })); }
      return next;
    });
  }

  function updateSelectedFromToolbar(updates) {
    saveHistory();
    updateSelected(updates);
  }

  function applyPaletteColor(color, target = paletteTarget) {
    if (activeTool === "interactiveFill" && interactiveFillObjectId && target === "fill" && color !== "none") {
      const current = findFlattenedObject(objects, interactiveFillObjectId);
      const stops = current ? getObjectGradientStops(current) : [];
      const index = Math.max(0, Math.min(stops.length - 1, interactiveFillSelectedStop));
      if (stops[index]) {
        patchInteractiveFillStop(index, { color });
        return;
      }
    }
    const ids = new Set(selectedIds);
    if (!ids.size) {
      if (target === "fill") setVectorFill(color === "none" ? vectorFill : color);
      else setVectorStroke(color === "none" ? vectorStroke : color);
      if (color === "none") target === "fill" ? setFillEnabled(false) : setStrokeEnabled(false);
      else target === "fill" ? setFillEnabled(true) : setStrokeEnabled(true);
      return;
    }
    let changed = false;
    const updateTree = (item, inheritedSelection = false) => {
      const chosen = inheritedSelection || ids.has(item.id);
      if (item.type === "group") return { ...item, children: (item.children ?? []).map((child) => updateTree(child, chosen)) };
      if (!chosen) return item;
      let updates;
      if (target === "fill" && item.type === "shape") {
        updates = color === "none" ? { fillEnabled: false } : { color, fillEnabled: true, fillMode: "solid" };
      } else if (target === "fill" && item.type === "text") {
        updates = color === "none"
          ? { color: "transparent", fillMode: "solid", fillOpacity: 0 }
          : { color, fillMode: "solid", fillOpacity: 100 };
      } else if (target === "outline" && item.type === "image") {
        updates = color === "none" ? { imageOutlineEnabled: false } : { imageOutlineColor: color, imageOutlineEnabled: true };
      } else if (target === "outline" && (item.type === "shape" || item.type === "text")) {
        updates = color === "none" ? { strokeEnabled: false } : { strokeColor: color, strokeEnabled: true };
      }
      if (!updates) return item;
      const nativeField = target === "fill" ? "color" : item.type === "image" ? "imageOutlineColor" : "strokeColor";
      if (nativeField in updates) updates = { ...updates, colorSpaces: withoutNativeColorSpaces(item, [nativeField]).colorSpaces };
      if (Object.entries(updates).every(([key, value]) => item[key] === value)) return item;
      changed = true;
      return { ...item, ...updates };
    };
    const next = objects.map((item) => updateTree(item));
    if (!changed) return;
    saveHistory(serializeObjectSnapshot(objects));
    setObjects(next);
  }

  // Flyout dimensions constant - must match CSS .shade-flyout min-width
  const FLYOUT_WIDTH = 113;
  const FLYOUT_GAP = 8;

  useEffect(() => {
    if (!shadeFlyoutColor) return;
    const closeFlyout = () => {
      longPressTriggeredRef.current = false;
      setShadeFlyoutColor(null);
      setShadeAnchorEl(null);
    };
    const onKey = (e) => { if (e.key === "Escape") closeFlyout(); };
    const onPointer = (e) => {
      const target = e.target;
      if (target && target.closest && target.closest(".shade-flyout")) return;
      closeFlyout();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onPointer, true); };
  }, [shadeFlyoutColor]);

  useEffect(() => {
    if (!shadeFlyoutColor || !shadeAnchorEl) return;
    const update = () => {
      const rect = shadeAnchorEl.getBoundingClientRect();
      if (!rect) return;
      const railRect = shadeAnchorEl.closest(".desktop-color-rail")?.getBoundingClientRect();
      let left = (railRect?.left ?? rect.left) - FLYOUT_WIDTH - FLYOUT_GAP;
      if (left < 8) left = rect.right + FLYOUT_GAP;
      let top = rect.top;
      const estimatedHeight = 180;
      if (top + estimatedHeight > window.innerHeight - 8) top = window.innerHeight - estimatedHeight - 8;
      if (top < 8) top = 8;
      const newStyle = { position: "fixed", left: `${left}px`, top: `${top}px`, zIndex: 9999 };
      setShadeFlyoutStyle(newStyle);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [shadeFlyoutColor, shadeAnchorEl]);

  // Palette applicability must look through group descendants and children
  // selected in group-edit mode (selectedObjects only holds top-level objects).
  function paletteApplicableObject(object, target) {
    if (!object) return null;
    if (object.type === "group") {
      for (const child of object.children ?? []) {
        const found = paletteApplicableObject(child, target);
        if (found) return found;
      }
      return null;
    }
    const applicable = target === "fill"
      ? object.type === "shape" || object.type === "text"
      : object.type === "shape" || object.type === "text" || object.type === "image";
    return applicable ? object : null;
  }
  const paletteResolvedSelection = (() => {
    const ids = new Set(selectedIds);
    const resolved = [];
    const collect = (items) => {
      for (const item of items) {
        if (ids.has(item.id)) resolved.push(item);
        if (item.type === "group") collect(item.children ?? []);
      }
    };
    if (ids.size) collect(objects);
    return resolved;
  })();
  const paletteFirstApplicable = (target) => {
    for (const object of paletteResolvedSelection) {
      const found = paletteApplicableObject(object, target);
      if (found) return found;
    }
    return null;
  };
  const paletteCanApply = selectedIds.length === 0 || paletteFirstApplicable(paletteTarget) != null;

  function renderColorPalette(compact = false) {
    const paletteObject = paletteFirstApplicable(paletteTarget);
    const interactiveStop = activeTool === "interactiveFill" && paletteTarget === "fill"
      ? interactiveFillObject()?.gradientStops?.[interactiveFillSelectedStop]
        ?? getObjectGradientStops(interactiveFillObject() ?? {})[interactiveFillSelectedStop]
      : null;
    const currentColor = interactiveStop?.color ?? (paletteTarget === "outline"
      ? paletteObject?.strokeColor ?? paletteObject?.imageOutlineColor ?? selectedObject?.strokeColor ?? selectedObject?.imageOutlineColor ?? vectorStroke
      : paletteObject?.color ?? selectedObject?.color ?? vectorFill);
    const noPaint = paletteTarget === "fill"
      ? (paletteObject ? paletteObject.fillEnabled === false || paletteObject.color === "transparent" : selectedObject?.fillEnabled === false || selectedObject?.color === "transparent")
      : (paletteObject ? paletteObject.strokeEnabled === false || paletteObject.imageOutlineEnabled === false : selectedObject?.strokeEnabled === false || selectedObject?.imageOutlineEnabled === false);
    const canApply = paletteCanApply;

    const calculateFlyoutStyle = (anchorEl) => {
      const rect = anchorEl.getBoundingClientRect();
      const railRect = anchorEl.closest(".desktop-color-rail")?.getBoundingClientRect();
      let left = (railRect?.left ?? rect.left) - FLYOUT_WIDTH - FLYOUT_GAP;
      if (left < 8) left = rect.right + FLYOUT_GAP;
      let top = rect.top;
      const estimatedHeight = 180;
      if (top + estimatedHeight > window.innerHeight - 8) top = window.innerHeight - estimatedHeight - 8;
      if (top < 8) top = 8;
      return { position: "fixed", left: `${left}px`, top: `${top}px`, zIndex: 9999 };
    };

    const startHold = (event, hex) => {
      if (event.button !== 0) return;
      const anchor = event.currentTarget;
      longPressTriggeredRef.current = false;
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = window.setTimeout(() => {
        const initialStyle = calculateFlyoutStyle(anchor);
        longPressTriggeredRef.current = true;
        setShadeFlyoutColor(hex);
        setShadeAnchorEl(anchor);
        setShadeFlyoutStyle(initialStyle);
      }, 450);
    };

    const cancelHold = () => {
      if (holdTimerRef.current) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };

    return <section className={`qadri-color-palette${compact ? " is-compact" : ""}`} aria-label="Color palette" onClick={compact ? (event) => event.stopPropagation() : undefined}>
      <div className="palette-target-switch" role="group" aria-label="Color target">
        <button type="button" className={paletteTarget === "fill" ? "is-active" : ""} aria-pressed={paletteTarget === "fill"} onClick={() => setPaletteTarget("fill")}>Fill</button>
        <button type="button" className={paletteTarget === "outline" ? "is-active" : ""} aria-pressed={paletteTarget === "outline"} onClick={() => setPaletteTarget("outline")}>Outline</button>
      </div>
      {eyedropperMode === "apply" && eyedropperSampledColor && <div className="palette-sampled-color" style={{ backgroundColor: eyedropperSampledColor }} title={`Sampled: ${eyedropperSampledColor} · Click objects to apply`}><span className="sampled-color-label">Sampled</span><span className="sampled-color-hex">{eyedropperSampledColor}</span></div>}
      <div className="palette-current-color">
        <span>{paletteTarget === "fill" ? "Current fill" : "Current outline"}</span>
        <label title="Choose a custom color" style={{ backgroundColor: noPaint ? "transparent" : getDisplayColor(currentColor) }}>
          <input type="color" aria-label={`Custom ${paletteTarget} color`} value={/^#[\da-f]{6}$/i.test(currentColor ?? "") ? currentColor : "#000000"} disabled={!canApply} onChange={(event) => applyPaletteColor(event.target.value)} />
        </label>
      </div>
      <div className="palette-swatches" role="group" aria-label="Named colors">
        <button type="button" className={`palette-swatch palette-swatch-none${noPaint ? " is-active" : ""}`} aria-label={paletteTarget === "fill" ? "No fill" : "No outline"} title={paletteTarget === "fill" ? "No fill" : "No outline"} disabled={!canApply} onClick={() => applyPaletteColor("none")} onContextMenu={(event) => { event.preventDefault(); applyPaletteColor("none", "outline"); }}><span>∕</span></button>
        {BASE_COLORS.map((color) => <button
          key={color.hex}
          type="button"
          className={`palette-swatch${!noPaint && currentColor?.toLowerCase() === color.hex ? " is-active" : ""}`}
          style={{ "--swatch-color": getDisplayColor(color.hex) }}
          aria-label={`${paletteTarget === "fill" ? "Fill" : "Outline"} ${color.name}`}
          title={`${color.name} · ${color.hex} (press and hold for shades)`}
          disabled={!canApply}
          onClick={() => {
            if (longPressTriggeredRef.current) {
              longPressTriggeredRef.current = false;
              return;
            }
            applyPaletteColor(color.hex);
          }}
          onContextMenu={(event) => { event.preventDefault(); applyPaletteColor(color.hex, "outline"); }}
          onPointerDown={(event) => startHold(event, color.hex)}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
        />)}
      </div>
      {compact && <label className="palette-custom-button" title="Choose a custom color">
        <span>Custom</span>
        <input type="color" aria-label={`Custom palette ${paletteTarget} color`} value={/^#[\da-f]{6}$/i.test(currentColor ?? "") ? currentColor : "#000000"} disabled={!canApply} onChange={(event) => applyPaletteColor(event.target.value)} />
      </label>}
      <small>{selectedIds.length ? `${selectedIds.length} selected · click applies ${paletteTarget}` : `Click to set drawing ${paletteTarget}`}</small>
    </section>;
  }

  // Render flyout once at app level (not per palette)
  const canApply = paletteCanApply;
  const flyoutPortal = shadeFlyoutColor ? createPortal(
    <div className="shade-flyout" role="menu" aria-label="Shade variants" style={shadeFlyoutStyle}>
      {generateShades(shadeFlyoutColor, 30).map((shade, index) => (
        <button
          key={index}
          type="button"
          className="shade-swatch"
          style={{ "--swatch-color": getDisplayColor(shade.hex) }}
          aria-label={`Apply shade ${shade.hex}`}
          title={shade.hex}
          disabled={!canApply}
          onClick={() => { longPressTriggeredRef.current = false; applyPaletteColor(shade.hex); setShadeFlyoutColor(null); setShadeAnchorEl(null); }}
          onContextMenu={(event) => { event.preventDefault(); longPressTriggeredRef.current = false; applyPaletteColor(shade.hex, "outline"); setShadeFlyoutColor(null); setShadeAnchorEl(null); }}
        />
      ))}
    </div>,
    document.body
  ) : null;

  function beginImageCrop() {
    if (selectedObject?.type === "image") setCropImageId(selectedObject.id);
  }

  function applyImageCrop({ crop, imageSize }) {
    if (!cropImageId) return;
    saveHistory();
    setObjects((current) => updateObjectById(current, cropImageId, {
      crop: normalizeCropRect(crop),
      naturalWidth: imageSize.width,
      naturalHeight: imageSize.height,
    }));
    setCropImageId(null);
  }

  const DEFAULT_CLIP_RECT = Object.freeze({ x: 0, y: 0, width: 1, height: 1 });

  function beginUniversalCrop(objectId) {
    const object = findObject(objects, objectId);
    if (!object) return;
    const existing = object.clip ?? null;
    setClipDraft(existing ? { ...normalizeCropRect(existing) } : { ...DEFAULT_CLIP_RECT });
    setCropTargetId(objectId);
  }

  function updateClipDraft(updates) {
    setClipDraft((previous) => previous ? { ...previous, ...updates } : null);
  }

  function applyUniversalClip() {
    if (!cropTargetId || !clipDraft) return;
    saveHistory();
    const normalized = normalizeCropRect(clipDraft);
    setObjects((current) => updateObjectById(current, cropTargetId, { clip: normalized }));
    setCropTargetId(null);
    setClipDraft(null);
  }

  function cancelUniversalClip() {
    setCropTargetId(null);
    setClipDraft(null);
  }

  function startCropTool() {
    if (!selectedObject) return;
    if (selectedObject.type === "image") { beginImageCrop(); return; }
    beginUniversalCrop(selectedObject.id);
  }

  const DEFAULT_IMAGE_POLYGON = Object.freeze([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);

  function activateNodeTool() {
    if (!selectedObject) return;
    setActiveTool("node");
    setSelectedNodeIndex(null);
    setSelectedNodeIndices([]);
    setImageNodeIndex(null);
    setSelectedImageNodeIds([]);
    setSelectedVectorNodeIds([]);
    setNodeEditObjectId(null);
    setNodeEditPaths(null);
    setNodeEditIndex(null);
    if (selectedObject.type === "image") {
      const existing = selectedObject.imageClipPolygon ?? null;
      setImagePolygonDraft(existing ? existing.map((point) => ({ x: point.x, y: point.y })) : [...DEFAULT_IMAGE_POLYGON]);
      setImageNodeEditId(selectedObject.id);
    } else if (selectedObject.type === "shape" && selectedObject.shape === "custom" && selectedObject.paths) {
      setNodeEditObjectId(selectedObject.id);
      setNodeEditPaths(selectedObject.paths.map(function(p) {
        return { ...p, nodes: p.nodes.map(function(n) { return { ...n }; }) };
      }));
      setImageNodeEditId(null);
      setImagePolygonDraft(null);
    } else {
      setImageNodeEditId(null);
      setImagePolygonDraft(null);
      setNodeEditObjectId(null);
      setNodeEditPaths(null);
    }
  }

  function beginImageNodeDrag(event, index) {
    if (!imageNodeEditId) return;
    event.preventDefault();
    event.stopPropagation();
    const nodesToMove = selectedImageNodeIds.includes(index) ? selectedImageNodeIds : [index];
    const nodeSnapshot = {};
    nodesToMove.forEach((i) => {
      nodeSnapshot[String(i)] = { x: imagePolygonDraft[i].x, y: imagePolygonDraft[i].y };
    });
    dragRef.current = {
      type: "image-node",
      id: imageNodeEditId,
      pointerId: event.pointerId,
      index,
      historySaved: false,
      startPointerX: event.clientX,
      startPointerY: event.clientY,
      startPolygon: imagePolygonDraft ? imagePolygonDraft.map((point) => ({ x: point.x, y: point.y })) : null,
      nodeSnapshot,
    };
    if (!selectedImageNodeIds.includes(index)) {
      setSelectedImageNodeIds([index]);
      setImageNodeIndex(index);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function applyImageNodeEdit() {
    if (!imageNodeEditId || !imagePolygonDraft) return;
    setObjects((current) => updateObjectById(current, imageNodeEditId, { imageClipPolygon: imagePolygonDraft.map((point) => ({ x: point.x, y: point.y })) }));
  }

  function getNodeMarqueeSelection(marquee) {
    const canvas = canvasRef.current;
    const bounds = canvas?.getBoundingClientRect();
    if (!bounds || !marquee) return { image: [], vector: [] };
    const left = bounds.left + Math.min(marquee.startX, marquee.currentX) / 100 * bounds.width;
    const right = bounds.left + Math.max(marquee.startX, marquee.currentX) / 100 * bounds.width;
    const top = bounds.top + Math.min(marquee.startY, marquee.currentY) / 100 * bounds.height;
    const bottom = bounds.top + Math.max(marquee.startY, marquee.currentY) / 100 * bounds.height;
    const containsCenter = (element) => {
      const rect = element.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      return x >= left && x <= right && y >= top && y <= bottom;
    };
    const image = imageNodeEditId
      ? [...document.querySelectorAll(`.canvas-control-object[data-object-id="${CSS.escape(String(imageNodeEditId))}"] .image-node`)]
        .filter(containsCenter)
        .map((node) => Number(node.dataset.nodeIndex))
        .filter(Number.isFinite)
      : [];
    const vector = nodeEditObjectId
      ? [...document.querySelectorAll(`.canvas-control-object[data-object-id="${CSS.escape(String(nodeEditObjectId))}"] .vector-node`)]
        .filter(containsCenter)
        .map((node) => `${node.dataset.pathIndex}:${node.dataset.nodeIndex}`)
      : [];
    return { image, vector };
  }

  function cancelImageNodeEdit() {
    setImageNodeEditId(null);
    setImageNodeIndex(null);
    setImagePolygonDraft(null);
    setSelectedImageNodeIds([]);
  }

  function toggleImageNodeSelection(index) {
    if (!imagePolygonDraft) return;
    setSelectedImageNodeIds((prev) => {
      const next = prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index];
      setImageNodeIndex(prev.includes(index) ? null : index);
      return next;
    });
  }

  function clearImageNodeSelection() {
    setSelectedImageNodeIds([]);
    setImageNodeIndex(null);
  }

  function selectImageNodesInRect(rect) {
    if (!imagePolygonDraft) return;
    const selected = [];
    imagePolygonDraft.forEach((point, index) => {
      if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) {
        selected.push(index);
      }
    });
    setSelectedImageNodeIds(selected);
    setImageNodeIndex(selected.length === 1 ? selected[0] : null);
  }

  function addImageNodeAtSegment(segmentIndex, t) {
    if (!imagePolygonDraft || imagePolygonDraft.length < 2) return;
    const count = imagePolygonDraft.length;
    const fromIndex = segmentIndex % count;
    const toIndex = (fromIndex + 1) % count;
    const first = imagePolygonDraft[fromIndex];
    const second = imagePolygonDraft[toIndex];
    const point = { x: first.x + (second.x - first.x) * t, y: first.y + (second.y - first.y) * t };
    const next = [...imagePolygonDraft];
    next.splice(toIndex, 0, point);
    saveHistory();
    setImagePolygonDraft(next);
    setObjects((current) => updateObjectById(current, imageNodeEditId, { imageClipPolygon: next }));
    setSelectedImageNodeIds([toIndex]);
    setImageNodeIndex(toIndex);
  }

  function deleteImageNodeAt(index) {
    if (!imagePolygonDraft) return;
    if (imagePolygonDraft.length <= 3) return;
    const next = imagePolygonDraft.filter((_, i) => i !== index);
    saveHistory();
    setImagePolygonDraft(next);
    setObjects((current) => updateObjectById(current, imageNodeEditId, { imageClipPolygon: next }));
    setSelectedImageNodeIds(selectedImageNodeIds.filter((i) => i !== index && i < next.length));
    setImageNodeIndex(selectedImageNodeIds.length > 0 ? selectedImageNodeIds[0] : null);
  }

  function activateVectorNodeTool(object) {
    if (!object) return;
    setActiveTool("node");
    setNodeEditObjectId(object.id);
    setNodeEditIndex(null);
    setSelectedVectorNodeIds([]);
    if (object.type === "shape" && object.shape === "custom" && object.paths) {
      setNodeEditPaths(object.paths.map(function(p) {
        return { ...p, nodes: p.nodes.map(function(n) { return { ...n }; }) };
      }));
    } else {
      setNodeEditPaths(null);
    }
  }

  function toggleVectorNodeSelection(pathIndex, nodeIndex) {
    const id = pathIndex + ":" + nodeIndex;
    setSelectedVectorNodeIds((prev) => {
      const next = prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id];
      setNodeEditIndex(next.length === 1 ? next[0] : null);
      return next;
    });
  }

  function clearVectorNodeSelection() {
    setSelectedVectorNodeIds([]);
    setNodeEditIndex(null);
  }

  function dragSelectedVectorNodes(deltaX, deltaY) {
    if (!nodeEditPaths || selectedVectorNodeIds.length === 0) return;
    setNodeEditPaths((prev) => prev.map((path, pIdx) => {
      const nextNodes = path.nodes.map((node, nIdx) => {
        const id = pIdx + ":" + nIdx;
        if (selectedVectorNodeIds.includes(id)) {
          return { ...node, x: node.x + deltaX, y: node.y + deltaY };
        }
        return node;
      });
      return { ...path, nodes: nextNodes };
    }));
  }

  function addVectorNodeAtSegment(pathIndex, segmentIndex, t) {
    const paths = findObject(objects, nodeEditObjectId)?.paths ?? nodeEditPaths;
    if (!paths) return;
    const path = paths[pathIndex];
    if (!path || !path.nodes || path.nodes.length < 2) return;
    const fromIndex = segmentIndex % path.nodes.length;
    const result = insertNodeAtT(path.nodes, fromIndex, t);
    const next = [...paths];
    next[pathIndex] = { ...path, nodes: result.nodes };
    saveHistory();
    setNodeEditPaths(next);
    setObjects((current) => updateObjectById(current, nodeEditObjectId, { paths: next }));
    const id = pathIndex + ":" + result.index;
    setSelectedVectorNodeIds([id]);
    setNodeEditIndex(id);
  }

  function deleteVectorNodeAt(pathIndex, nodeIndex) {
    const paths = findObject(objects, nodeEditObjectId)?.paths ?? nodeEditPaths;
    if (!paths) return;
    const path = paths[pathIndex];
    if (!path || path.nodes.length <= (path.closed ? 3 : 2)) return;
    const next = [...paths];
    const nextNodes = path.nodes.filter((_, i) => i !== nodeIndex);
    next[pathIndex] = { ...path, nodes: nextNodes };
    saveHistory();
    setNodeEditPaths(next);
    setObjects((current) => updateObjectById(current, nodeEditObjectId, { paths: next }));
    setSelectedVectorNodeIds(selectedVectorNodeIds.filter((id) => {
      const parts = id.split(":");
      return !(Number(parts[0]) === pathIndex && Number(parts[1]) === nodeIndex);
    }));
    setNodeEditIndex(null);
  }

  function applyVectorNodeEdit() {
    if (!nodeEditObjectId || !nodeEditPaths) return;
    saveHistory();
    setObjects((current) => updateObjectById(current, nodeEditObjectId, { paths: nodeEditPaths }));
    setNodeEditObjectId(null);
    setNodeEditPaths(null);
    setSelectedVectorNodeIds([]);
    setNodeEditIndex(null);
  }

  function cancelVectorNodeEdit() {
    setNodeEditObjectId(null);
    setNodeEditPaths(null);
    setSelectedVectorNodeIds([]);
    setNodeEditIndex(null);
  }

  function updateCustomDimension(axis, value) {
    const pixels = toCssPixels(value, sizeUnit);
    if (!pixels || pixels > 50_000) {
      setDimensionError("Enter a positive size. Custom dimensions must be 50,000 CSS pixels or smaller.");
      return;
    }
    setDimensionError("");
    if (axis === "width") setCustomWidth(pixels);
    else setCustomHeight(pixels);
  }

  function updateCanvasDimensions(nextWidth, nextHeight) {
    setCanvasSize("Custom");
    setCustomWidth(nextWidth);
    setCustomHeight(nextHeight);
    setDimensionError("");
  }

  function changeDocumentColorMode(mode) {
    if (mode === colorSettings.mode) return;
    if (!window.confirm("Changing document color mode can change the displayed appearance. Original artwork colors will be preserved and can be restored by switching back to RGB. Continue?")) return;
    setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), mode, profileId: mode === "cmyk" ? current.profileId ?? null : null }));
  }

  function rememberIccProfile(profileId) {
    try {
      if (profileId) window.localStorage.setItem("qadri-cmyk-profile-preference", profileId);
      else window.localStorage.removeItem("qadri-cmyk-profile-preference");
    } catch { /* Profile selection still works for the current session. */ }
  }

  async function importCmykProfile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setProfileImportError("");
    try {
      const bytes = await file.arrayBuffer();
      // Keep the validated ArrayBuffer available for the in-memory cache; transferring it
      // here detaches it before the import handler can cache it.
      await (await getCmykRasterClient()).request("validate-profile", { bytes });
      const profile = await saveIccProfile(file);
      const savedProfile = await readIccProfile(profile.id);
      if (!savedProfile?.bytes || savedProfile.bytes.byteLength !== bytes.byteLength) {
        throw new Error("The validated profile could not be read back from local storage.");
      }
      profileBytesRef.current.set(profile.id, bytes);
      setIccProfiles(await listIccProfiles());
      setIccProfilesError("");
      setIccProfilesLoading(false);
      rememberIccProfile(profile.id);
      setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), mode: "cmyk", profileId: profile.id }));
    } catch (error) { setProfileImportError(`ICC profile import failed · ${error.message}`); }
  }

  function changeCanvasSize(nextSize) {
    if (nextSize === "Custom" && canvasSize !== "Custom") {
      setCustomWidth(physicalSize.widthIn * CSS_PIXELS_PER_INCH);
      setCustomHeight(physicalSize.heightIn * CSS_PIXELS_PER_INCH);
    }
    setCanvasSize(nextSize);
    setDimensionError("");
  }

  function updatePageOrientation(orientation) {
    if (orientation === "square") {
      setCanvasSize("Instagram Post 1080x1080");
      setCustomWidth(1080);
      setCustomHeight(1080);
      setDimensionError("");
      return;
    }
    if (pageOrientation === orientation) return;
    const pairedPresets = {
      "ISO A4 Portrait": "ISO A4 Landscape",
      "ISO A4 Landscape": "ISO A4 Portrait",
      "ISO A3 Portrait": "ISO A3 Landscape",
      "ISO A3 Landscape": "ISO A3 Portrait",
    };
    if (pairedPresets[canvasSize]) {
      setCanvasSize(pairedPresets[canvasSize]);
    } else {
      setCanvasSize("Custom");
      setCustomWidth(dimensions.height);
      setCustomHeight(dimensions.width);
    }
    setDimensionError("");
  }

 async function importPersonalFont(event) {
   const files = [...(event.target.files ?? [])];
   event.target.value = "";
   if (!files.length) return;
   setFontImportBusy(true);
   setFontNotice("");
   try {
     const knownIds = new Set(personalFonts.map((font) => font.id));
     for (const file of files) {
       const prepared = await preparePersonalFont(file);
       if (knownIds.has(prepared.id)) {
         setFontNotice(`${file.name} is already in My Fonts.`);
         continue;
       }
       const face = new FontFace(prepared.family, await prepared.blob.arrayBuffer(), { weight: String(prepared.weight) });
       await face.load();
       document.fonts.add(face);
       await savePersonalFont(prepared);
       knownIds.add(prepared.id);
       setPersonalFonts((current) => [...current, prepared]);
       setFontNotice(`${prepared.label} was added to My Fonts on this device.`);
     }
   } catch (error) {
     setFontNotice(error.message || "This font could not be imported.");
   } finally {
     setFontImportBusy(false);
   }
 }

 async function renamePersonalFont(font, label) {
   const renamed = { ...font, label: label.trim() || font.family };
   await savePersonalFont(renamed);
   setPersonalFonts((current) => current.map((item) => item.id === font.id ? renamed : item));
 }

 async function removePersonalFont(font) {
   if (!window.confirm(`Delete ${font.label || font.family} from My Fonts on this device?`)) return;
   await deletePersonalFont(font.id);
   setPersonalFonts((current) => current.filter((item) => item.id !== font.id));
   for (const face of document.fonts) if (face.family === font.family) document.fonts.delete(face);
   setFontNotice("Font deleted from local browser storage.");
 }

 function setSelectedTransparencyMask(mask) {
   if (!selectedObject) return;
   const next = { ...selectedObject };
   if (mask) next.transparencyMask = normalizeTransparencyMask(mask);
   else delete next.transparencyMask;
   saveHistory();
   setObjects((current) => updateObjectById(current, selectedId, next));
 }

 function updateSelectedTransparencyMask(updates) {
   if (!selectedObject) return;
   updateSelected({
     transparencyMask: normalizeTransparencyMask({
       ...selectedObject.transparencyMask,
       ...updates,
       stops: updates.stops ?? selectedObject.transparencyMask?.stops ?? defaultTransparencyStops,
     }),
   });
 }

 function changeTransparencyType(type) {
   if (!selectedObject) return;
   if (type === "none") {
     setSelectedTransparencyMask(null);
     return;
   }
   setSelectedTransparencyMask({
     ...selectedObject.transparencyMask,
     type,
     stops: selectedObject.transparencyMask?.stops ?? defaultTransparencyStops,
   });
 }

  function flipSelected(axis) {
    if (selectedIds.length === 0) return;
    saveHistory();
    const field = axis === "horizontal" ? "flipHorizontal" : "flipVertical";
    const toggles = {};
    for (const id of selectedIds) {
      const object = findObject(objects, id);
      if (object) toggles[id] = !Boolean(object[field]);
    }
    let next = objects;
    for (const id of selectedIds) {
      if (id in toggles) next = updateObjectById(next, id, { [field]: toggles[id] });
    }
    setObjects(next);
  }

  function applyTextDesign(design) {
    updateSelected({
      ...textEffectDefaults,
      ...design.style,
      fillMode: selectedObject.fillMode === "image" ? "image" : design.style.fillMode,
      imageFillSrc: selectedObject.imageFillSrc ?? null,
      imageFillScale: selectedObject.imageFillScale ?? textEffectDefaults.imageFillScale,
      imageFillX: selectedObject.imageFillX ?? textEffectDefaults.imageFillX,
      imageFillY: selectedObject.imageFillY ?? textEffectDefaults.imageFillY,
      textDesignLabel: design.label,
    });
  }

  function resetTextDesign() {
    updateSelected({
      ...textEffectDefaults,
      fontFamily: fontOptions[0].value,
      fontSize: 36,
      bold: false,
      italic: false,
      align: "center",
      direction: "auto",
      lineHeight: 1.25,
      letterSpacing: 0,
      textDesignLabel: null,
    });
  }

  function setCanvasTextEditing(next) {
    canvasTextEditRef.current = next;
    setCanvasTextEdit(next);
  }

  function beginCanvasTextEditing(object, isNew = false) {
    if (!object) return;
    const current = canvasTextEditRef.current;
    if (current?.objectId !== object.id) finishCanvasTextEditing(current?.objectId);
    if (!isNew && current?.objectId !== object.id) beginTextEdit(object);
    if (window.matchMedia(COMPACT_EDITOR_QUERY).matches) setMobilePropertiesOpen(false);
    setCanvasTextEditing({
      objectId: object.id,
      object,
      value: object.text ?? "",
      originalText: object.text ?? "",
      isNew,
    });
  }

  function revealTextPropertiesOnMobile() {
    if (!window.matchMedia(COMPACT_EDITOR_QUERY).matches) return;
    setMobilePropertiesOpen(true);
    window.setTimeout(() => {
      const groups = [...document.querySelectorAll(".properties-panel > .text-section")];
      const target = groups.find((group) => group.querySelector("summary")?.textContent.trim() === "Text");
      groups.forEach((group) => { group.open = group === target; });
    }, 0);
  }

  function finishCanvasTextEditing(objectId) {
    const edit = canvasTextEditRef.current;
    if (!edit || (objectId && edit.objectId !== objectId)) return;
    setCanvasTextEditing(null);
    if (!edit.isNew) {
      endTextEdit(edit.objectId);
      revealTextPropertiesOnMobile();
      return;
    }
    if (!edit.value.trim()) return;

    saveHistory(serializeObjectSnapshot(objects));
    const createdObject = { ...edit.object, text: edit.value };
    setObjects((current) => [...current, createdObject]);
    setSelectedId(createdObject.id);
    setSelectedIds([createdObject.id]);
    setSelectedGuidelineId(null);
    setActiveTool("select");
    revealTextPropertiesOnMobile();
  }

  function createCanvasTextDraft(point) {
    if (!point) return;
    finishCanvasTextEditing(canvasTextEditRef.current?.objectId);
    const object = {
      id: nextObjectId("text"),
      type: "text",
      locked: false,
      text: "",
      x: point.x,
      y: point.y,
      fontSize: 36,
      ...textEffectDefaults,
      bold: false,
      italic: false,
      align: "center",
      direction: "auto",
      lineHeight: 1.25,
      letterSpacing: 0,
      fontFamily: fontOptions[0].value,
    };
    beginCanvasTextEditing(object, true);
  }

  function addTextAt(point) {
    saveHistory();
    const id = nextObjectId("text");
    setObjects((current) => [...current, {
      id,
      type: "text",
      locked: false,
      text: "اپنا متن یہاں لکھیں",
      x: point?.x ?? 50,
      y: point?.y ?? 50,
      fontSize: 36,
      ...textEffectDefaults,
      bold: false,
      italic: false,
      align: "center",
      direction: "auto",
      lineHeight: 1.25,
      letterSpacing: 0,
      fontFamily: fontOptions[0].value,
    }]);
    selectObject(id);
  }

  function addText() {
    addTextAt(lastWorkspacePointRef.current);
  }

  function addShape(shapeType = "divider") {
    saveHistory();
    const id = `shape-${shapeIdRef.current++}`;
    const isDivider = shapeType === "divider";
    setObjects((current) => [...current, {
      id,
      type: "shape",
      shape: shapeType,
      locked: false,
      x: lastWorkspacePointRef.current?.x ?? 50,
      y: lastWorkspacePointRef.current?.y ?? 50,
      width: isDivider ? 58 : 38,
      height: isDivider ? 14 : 38,
      color: "#d5ad62",
      keepAspectRatio: proportionalShapeIds.has(shapeType),
    }]);
    selectObject(id);
  }

  function setShapeDraftState(next) {
    shapeDraftRef.current = next;
    setShapeDraft(next);
  }

  function createPrimitiveObject(tool, start, end, keepSquare = false) {
    if (!start || !end || !Number.isFinite(start.x) || !Number.isFinite(start.y) || !Number.isFinite(end.x) || !Number.isFinite(end.y)) return null;
    let width = Math.abs(end.x - start.x);
    let height = Math.abs(end.y - start.y);
    if (keepSquare) {
      // Convert to pixel space for aspect-ratio-correct square/circle
      const pageW = dimensions?.width || 1;
      const pageH = dimensions?.height || 1;
      const widthPx = width * pageW / 100;
      const heightPx = height * pageH / 100;
      const sizePx = Math.max(widthPx, heightPx);
      width = sizePx / pageW * 100;
      height = sizePx / pageH * 100;
    } else if (tool === "polygon") {
      const size = Math.max(width, height);
      width = size;
      height = size;
    }
    if (width < 0.4 || height < 0.4) return null;
    const x = (start.x + end.x) / 2;
    const y = (start.y + end.y) / 2;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {
      id: nextObjectId("shape"),
      type: "shape",
      shape: tool,
      x,
      y,
      width,
      height,
      ...(tool === "polygon" ? { sides: polygonSides } : {}),
      color: vectorFill,
      fillEnabled,
      fillOpacity: 100,
      strokeEnabled,
      strokeColor: vectorStroke,
      strokeOpacity: 100,
      strokeWidth: vectorStrokeWidth,
      opacity: vectorOpacity,
      keepAspectRatio: keepSquare || tool === "polygon",
      locked: false,
    };
  }

  function finishShapeGesture() {
    const draft = shapeDraftRef.current;
    if (!draft) return;
    setShapeDraftState(null);
    if (draft.tool === "knife") {
      performKnifeCut(draft.start, draft.point);
      return;
    }
    if (!draft.start || !draft.point || !Number.isFinite(draft.start.x) || !Number.isFinite(draft.start.y) || !Number.isFinite(draft.point.x) || !Number.isFinite(draft.point.y)) {
      setVectorMessage("Drag farther to draw a vector shape.");
      return;
    }
    const vector = createPrimitiveObject(draft.tool, draft.start, draft.point, draft.keepSquare);
    if (!vector) {
      setVectorMessage("Drag farther to draw a vector shape.");
      return;
    }
    const next = [...objects, vector];
    commitVectorOperation(next, selectedIds, [vector.id]);
    setVectorMessage(`${draft.tool[0].toUpperCase()}${draft.tool.slice(1)} created as an editable vector object.`);
  }

  function createPageRectangle() {
    const rectangle = createPrimitiveObject("rectangle", { x: 0, y: 0 }, { x: 100, y: 100 }, false);
    if (!rectangle) return;
    commitVectorOperation([...objects, rectangle], selectedIds, [rectangle.id]);
    setActiveTool("select");
  }

  async function convertSelectedToCurves() {
    const single = selectedIds.length === 1 ? (findObject(objects, selectedIds[0]) ?? selectedObject) : null;
    if (single?.type === "text") {
      await convertTextObjectToCurves(single);
      return;
    }
    if (!selectedObject || !primitiveVectorShapes.includes(selectedObject.shape)) {
      setVectorMessage("Convert to Curves supports text, rectangles, ellipses, and regular polygons.");
      return;
    }
    let converted;
    try { converted = convertPrimitiveToCurves(selectedObject); } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    saveHistory();
    setObjects((current) => updateObjectById(current, selectedObject.id, converted));
    setSelectedNodeIndex(null);
    setSelectedNodeIndices([]);
    setVectorMessage(`${selectedObject.shape[0].toUpperCase()}${selectedObject.shape.slice(1)} converted to editable curves.`);
  }

  function replaceTopLevelObjectWithMany(id, replacements) {
    saveHistory();
    setObjects((current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return current;
      const next = [...current];
      next.splice(index, 1, ...replacements);
      return next;
    });
    const ids = resolveSelectableIds(replacements.map((item) => item.id));
    setSelectedIds(ids);
    setSelectedId(ids.at(-1) ?? null);
  }

  async function buildTextCurvesObject(object) {
    const text = String(object.text ?? "");
    if (!text.trim()) throw new Error("The selected text is empty.");
    const fontSize = Number(object.fontSize) || 16;
    const lhPx = lineHeightPx(object);
    const lines = splitTextLines(text);
    const rtl = object.direction === "rtl" || isRtlScriptText(text);
    try { await document.fonts.load(textFontCanvasString(object, 1, resolveTextFontFamily), text); } catch { /* fall back to loaded page fonts */ }
    const measureCtx = document.createElement("canvas").getContext("2d");
    measureCtx.font = textFontCanvasString(object, 1, resolveTextFontFamily);
    try { measureCtx.letterSpacing = `${object.letterSpacing ?? 0}px`; } catch { /* unsupported in this browser */ }
    const lineWidths = lines.map((line) => measureCtx.measureText(line).width);
    const boxWidth = Math.max(...lineWidths, 1);
    const boxHeight = Math.max(lines.length * lhPx, fontSize);
    const strokeWidth = object.strokeEnabled ? Math.max(0, Number(object.strokeWidth) || 0) : 0;
    // Canvas font metrics describe the nominal em box, but Nastaliq marks and
    // swashes can extend well beyond it. Keep generous ink-safe space on every
    // side before tracing so the rasterizer never clips those glyph extents.
    const pad = fontSize * 2 + strokeWidth + 4;
    let scale = Math.min(6, Math.max(1, 180 / fontSize));
    scale = Math.min(scale, 2400 / Math.max(boxWidth + pad * 2, 1), 2400 / Math.max(boxHeight + pad * 2, 1));
    scale = Math.max(scale, 0.25);
    const rawWidth = Math.ceil((boxWidth + pad * 2) * scale);
    const rawHeight = Math.ceil((boxHeight + pad * 2) * scale);
    if (rawWidth * rawHeight > 3_000_000) scale *= Math.sqrt(3_000_000 / (rawWidth * rawHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round((boxWidth + pad * 2) * scale));
    canvas.height = Math.max(2, Math.round((boxHeight + pad * 2) * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = textFontCanvasString(object, scale, resolveTextFontFamily);
    try { ctx.letterSpacing = `${(object.letterSpacing ?? 0) * scale}px`; } catch { /* unsupported in this browser */ }
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#000000";
    const ascentSource = lines.find((line) => line.trim()) ?? "Ag";
    const ascent = measureCtx.measureText(ascentSource).fontBoundingBoxAscent || fontSize * 0.85;
    const align = object.align ?? "center";
    lines.forEach((line, index) => {
      if (!line) return;
      const width = lineWidths[index];
      const lineLeft = align === "right" ? boxWidth - width : align === "center" ? (boxWidth - width) / 2 : 0;
      const y = (pad + index * lhPx + ascent) * scale;
      const anchor = rtl ? (pad + lineLeft + width) * scale : (pad + lineLeft) * scale;
      ctx.textAlign = rtl ? "right" : "left";
      if (strokeWidth > 0) {
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = strokeWidth * scale;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.strokeText(line, anchor, y);
      }
      ctx.fillText(line, anchor, y);
    });
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const inkBounds = getRasterInkBounds(imageData);
    if (!inkBounds) throw new Error("The selected text did not render any visible glyphs.");
    if (inkBounds.left === 0 || inkBounds.top === 0 || inkBounds.right >= canvas.width - 1 || inkBounds.bottom >= canvas.height - 1) {
      throw new Error("The rendered glyphs reached the raster edge; conversion stopped to prevent clipped outlines.");
    }
    const settings = { ...presetTraceOptions("outline", rtl ? "Arabic Calligraphy" : "Line Art"), method: "outline", colorMode: "mono", removeBackground: true, backgroundColor: "#ffffff", backgroundTolerance: 30, foreground: "dark" };
    const result = traceBitmap(imageData, settings);
    const paths = (result.regions ?? []).flatMap((region) => region.paths ?? []).map((path) => ({
      ...path,
      nodes: path.nodes.map((node) => ({
        ...node,
        x: node.x / canvas.width * 100,
        y: node.y / canvas.height * 100,
        in: { x: (node.in?.x ?? 0) / canvas.width * 100, y: (node.in?.y ?? 0) / canvas.height * 100 },
        out: { x: (node.out?.x ?? 0) / canvas.width * 100, y: (node.out?.y ?? 0) / canvas.height * 100 },
      })),
    }));
    if (!paths.length) throw new Error("The text did not produce editable outlines.");
    const fillColor = object.fillMode === "gradient" ? (object.gradientColor1 ?? object.color ?? textEffectDefaults.color) : (object.color ?? textEffectDefaults.color);
    return {
      id: nextObjectId("text-curves"),
      type: "shape",
      shape: "custom",
      paths,
      fillRule: "evenodd",
      fillEnabled: true,
      color: fillColor,
      fillOpacity: object.fillOpacity ?? 100,
      strokeEnabled: false,
      strokeWidth: 1,
      x: object.x,
      y: object.y,
      width: canvas.width / scale / fittedCanvas.width * 100,
      height: canvas.height / scale / fittedCanvas.height * 100,
      rotation: object.rotation ?? 0,
      pivotX: object.pivotX ?? 50,
      pivotY: object.pivotY ?? 50,
      skewX: object.skewX ?? 0,
      skewY: object.skewY ?? 0,
      flipHorizontal: Boolean(object.flipHorizontal),
      flipVertical: Boolean(object.flipVertical),
      opacity: object.opacity ?? 100,
      convertedFromText: text,
    };
  }

  async function convertTextObjectToCurves(object) {
    if (!objects.some((item) => item.id === object.id)) {
      setVectorMessage("Convert to Curves works on text that is not inside a group. Ungroup the text first.");
      return;
    }
    let shape;
    try { shape = await buildTextCurvesObject(object); } catch (error) {
      setVectorMessage(error.message || "Text could not be converted to curves.");
      return;
    }
    replaceTopLevelObjectWithMany(object.id, [shape]);
    setSelectedNodeIndex(null);
    setSelectedNodeIndices([]);
    setVectorMessage("Text converted to editable vector curves.");
  }

  async function breakApartText(object) {
    if (!objects.some((item) => item.id === object.id)) {
      setVectorMessage("Break Apart works on text that is not inside a group. Ungroup the text first.");
      return;
    }
    const lines = splitTextLines(object.text ?? "");
    const nonEmpty = lines.map((value, index) => ({ value, index })).filter(({ value }) => value.length > 0);
    if (lines.length > 1 && nonEmpty.length > 1) {
      const lh = lineHeightPx(object);
      const created = nonEmpty.map(({ value, index }) => ({
        ...object,
        id: nextObjectId("line"),
        text: value,
        y: object.y + (index - (lines.length - 1) / 2) * lh / fittedCanvas.height * 100,
      }));
      replaceTopLevelObjectWithMany(object.id, created);
      setVectorMessage(`Break Apart separated ${created.length} text lines.`);
      return;
    }
    const line = lines.find((value) => value.trim()) ?? "";
    if (!line.trim()) {
      setVectorMessage("The selected text is empty.");
      return;
    }
    if (object.direction === "rtl" || isRtlScriptText(line)) {
      let shape;
      try { shape = await buildTextCurvesObject({ ...object, text: line }); } catch (error) {
        setVectorMessage(error.message || "The line could not be converted for Break Apart.");
        return;
      }
      let created = [shape];
      try {
        const parts = breakApartVector(objectPolygonGeometry(shape), {
          color: shape.color,
          fillEnabled: true,
          strokeEnabled: false,
          opacity: shape.opacity,
          canvasWidth: dimensions.width,
          canvasHeight: dimensions.height,
        });
        if (parts.length > 1) created = parts.map((part) => ({ ...shape, ...part, id: nextObjectId("glyph"), rotation: 0, flipHorizontal: false, flipVertical: false }));
      } catch { /* keep the single converted glyph-group shape */ }
      replaceTopLevelObjectWithMany(object.id, created);
      setVectorMessage(created.length > 1 ? `Break Apart created ${created.length} editable glyph vectors with shaping preserved.` : "Break Apart converted the line to editable glyph vectors.");
      return;
    }
    try { await document.fonts.load(textFontCanvasString(object, 1, resolveTextFontFamily), line); } catch { /* fall back to loaded page fonts */ }
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = textFontCanvasString(object, 1, resolveTextFontFamily);
    try { ctx.letterSpacing = `${object.letterSpacing ?? 0}px`; } catch { /* unsupported in this browser */ }
    const clusters = graphemeClusters(line);
    const advances = [];
    let prefix = "";
    for (const cluster of clusters) {
      advances.push(Math.max(0, ctx.measureText(prefix + cluster).width - ctx.measureText(prefix).width));
      prefix += cluster;
    }
    const offsets = charCenterOffsets(advances, object.align ?? "center", ctx.measureText(line).width);
    const created = [];
    clusters.forEach((cluster, index) => {
      if (!cluster.trim()) return;
      created.push({
        ...object,
        id: nextObjectId("char"),
        text: cluster,
        letterSpacing: 0,
        wordSpacing: 0,
        x: object.x + offsets[index] / fittedCanvas.width * 100,
      });
    });
    if (!created.length) {
      setVectorMessage("Break Apart found no characters to separate.");
      return;
    }
    replaceTopLevelObjectWithMany(object.id, created);
    setVectorMessage(`Break Apart separated ${created.length} characters.`);
  }

  function selectedShapeStyle(source = selectedObject) {
    return {
      color: source?.color ?? vectorFill,
      fillEnabled: source?.fillEnabled !== false,
      strokeEnabled: source?.strokeEnabled,
      strokeColor: source?.strokeColor,
      strokeWidth: source?.strokeWidth,
      fillOpacity: source?.svgImported ? (source.fillOpacity ?? 1) * 100 : source?.fillOpacity ?? 100,
      strokeOpacity: source?.svgImported ? (source.strokeOpacity ?? 1) * 100 : source?.strokeOpacity ?? 100,
      strokeLineJoin: source?.strokeLineJoin,
      opacity: source?.opacity,
      transparencyMask: source?.transparencyMask,
      transparencyMasks: source?.transparencyMasks,
      canvasWidth: dimensions.width,
      canvasHeight: dimensions.height,
    };
  }

  function createContours() {
    const sources = selectedIds.map((id) => objects.find((object) => object.id === id)).filter((object) => object?.type === "shape");
    if (sources.length === 0) {
      setVectorMessage("Contour needs one or more supported closed vector shapes selected.");
      return;
    }
    const invalid = sources.filter((object) => {
      try { return !objectPolygonGeometry(object)?.length; } catch { return true; }
    });
    if (invalid.length > 0) {
      setVectorMessage("Contour supports closed vector shapes only.");
      return;
    }
    let next = [...objects];
    const createdIds = [];
    const rootIds = [];
    let messageCount = 0;
    try {
      for (const source of sources) {
        const root = findContourRoot(next, source.id) ?? source;
        const baseSource = root.contourSourceId ? findObject(next, root.contourSourceId) ?? root : root;
        const base = objectPolygonGeometry(baseSource);
        if (!base?.length) continue;
        const distance = contourDistance;
        const steps = contourSteps;
        const direction = contourDirection;
        let previous = base;
        const generated = [];
        for (let step = 1; step <= steps; step += 1) {
          const current = offsetPolygonGeometry(base, (direction === "outward" ? 1 : -1) * distance * step);
          const ring = direction === "outward"
            ? current
            : applyBooleanGeometry("difference", [previous, current]);
          generated.push(createVectorFromGeometry(ring, {
            ...selectedShapeStyle(baseSource),
            color: baseSource.strokeEnabled ? baseSource.strokeColor ?? baseSource.color : baseSource.color,
          }));
          previous = current;
        }
        const groupId = root.contourGroupId || nextContourGroupId();
        const oldMemberIds = new Set(root.contourMemberIds ?? []);
        next.forEach((object) => { if (object.contourSourceId === root.id) oldMemberIds.add(object.id); });
        const created = generated.map((object, index) => ({
          ...object,
          id: nextObjectId("contour"),
          shape: "custom",
          contourSourceId: root.id,
          contourGroupId: groupId,
          contourStep: index + 1,
          contourDistance: distance,
          contourDirection: direction,
        }));
        createdIds.push(...created.map((object) => object.id));
        next = next.filter((object) => !oldMemberIds.has(object.id));
        const rootIndex = next.findIndex((object) => object.id === root.id);
        const insertAt = rootIndex + (direction === "inward" ? 1 : 0);
        next.splice(insertAt, 0, ...created);
        const updatedRootIndex = next.findIndex((object) => object.id === root.id);
        next[updatedRootIndex] = {
          ...next[updatedRootIndex],
          isContourSource: true,
          contourGroupId: groupId,
          contourDistance: distance,
          contourSteps: steps,
          contourDirection: direction,
          contourMemberIds: created.map((object) => object.id),
        };
        rootIds.push(root.id);
        messageCount += generated.length;
      }
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    if (createdIds.length === 0) {
      setVectorMessage("Contour could not generate geometry for the selected shape.");
      return;
    }
    commitVectorOperation(next, selectedIds, rootIds);
    setVectorMessage(`Created ${messageCount} editable contour step${messageCount === 1 ? "" : "s"}. Editing settings regenerates this contour.`);
  }

  function releaseContour() {
    const contours = selectedIds.map((id) => objects.find((object) => object.id === id)).filter((object) => object?.contourSourceId);
    if (contours.length === 0) {
      setVectorMessage("Select one or more Contour objects to Release.");
      return;
    }
    saveHistory();
    setObjects(objects.map((object) => {
      if (object.contourSourceId) {
        return { ...object, contourSourceId: undefined, contourStep: undefined, contourDistance: undefined, contourDirection: undefined };
      }
      return object;
    }));
    setSelectedIds(contours.map((object) => object.id));
    setSelectedId(contours.at(-1)?.id ?? null);
    setVectorMessage(`Released ${contours.length} contour object${contours.length === 1 ? "" : "s"} from source.`);
  }

  function expandContour() {
    const contours = selectedIds.map((id) => objects.find((object) => object.id === id)).filter((object) => object?.contourSourceId);
    if (contours.length === 0) {
      setVectorMessage("Select one or more Contour objects to Expand.");
      return;
    }
    let next = [...objects];
    const created = [];
    for (const contour of contours) {
      let geometry;
      try { geometry = objectPolygonGeometry(contour); } catch { continue; }
      if (!geometry?.length) continue;
      let parts;
      try {
        if (geometry.length > 1) {
          parts = breakApartVector(geometry, selectedShapeStyle(contour));
        } else {
          parts = [createVectorFromGeometry(geometry, selectedShapeStyle(contour))];
        }
      } catch { continue; }
      const sourceIndex = next.findIndex((object) => object.id === contour.id);
      if (sourceIndex < 0) continue;
      next.splice(sourceIndex, 1);
      const insertParts = parts.map((part, index) => ({
        ...part,
        id: nextObjectId("contour-expand"),
        shape: "custom",
        x: contour.x,
        y: contour.y,
        width: contour.width,
        height: contour.height,
      }));
      next.splice(sourceIndex, 0, ...insertParts);
      created.push(...insertParts);
    }
    if (created.length === 0) {
      setVectorMessage("Could not expand the selected Contour objects.");
      return;
    }
    commitVectorOperation(next, selectedIds, created.map((object) => object.id));
    setVectorMessage(`Expanded ${created.length} contour object${created.length === 1 ? "" : "s"} into independent editable vectors.`);
  }

  function breakApartContour() {
    const target = selectedIds.length ? objects.find((object) => object.id === selectedIds[0]) : null;
    const root = findContourRoot(objects, target ? target.id : null);
    if (!root) {
      setVectorMessage("Select a live Contour object to Break Apart.");
      return;
    }
    const members = contourGroupMembers(objects, root);
    const memberIds = new Set(members.map((m) => m.id));
    const next = objects.map((object) => {
      if (object.id === root.id) {
        return Object.fromEntries(Object.entries(object).filter(([key]) => !["isContourSource", "contourGroupId", "contourDistance", "contourSteps", "contourDirection", "contourMemberIds"].includes(key)));
      }
      if (memberIds.has(object.id)) {
        return Object.fromEntries(Object.entries(object).filter(([key]) => !["contourSourceId", "contourGroupId", "contourStep", "contourDistance", "contourDirection"].includes(key)));
      }
      return object;
    });
    commitVectorOperation(next, selectedIds, [root.id, ...members.map((m) => m.id)]);
    setVectorMessage(`Broke apart ${members.length + 1} contour object${members.length + 1 === 1 ? "" : "s"} into independent editable vectors.`);
  }

  function createBlend(stepCount = blendSteps, sourceOverride = null, targetOverride = null) {
    let sources;
    if (sourceOverride && targetOverride) {
      sources = [sourceOverride, targetOverride];
    } else {
      const selected = objects.filter((object) => selectedIds.includes(object.id));
      sources = selected.map((object) => objects.find((o) => o.id === object.id)).filter(Boolean);
      if (sources.length !== 2) {
        const root = selected.map((object) => findBlendRoot(objects, object.id)).filter(Boolean)[0];
        if (root && root.blendTargetId) {
          const target = objects.find((object) => object.id === root.blendTargetId);
          sources = [root, target].filter(Boolean);
        }
      }
    }
    if (sources.length !== 2 || sources.some((object) => !object || object.type !== "shape" || !["custom", ...primitiveVectorShapes].includes(object.shape))) {
      setVectorMessage("Blend needs two editable custom vectors or primitive shapes.");
      return;
    }
    const source = sources[0];
    const target = sources[1];
    if (blendSpacingMode === "equal-gap" && blendPathId) {
      setVectorMessage("Equal visual gap spacing is available for straight-line blends. Use Path distance for path blends.");
      return;
    }
    let generated;
    try {
      const curves = [source, target].map((object) => object.shape === "custom" ? object : convertPrimitiveToCurves(object));
      generated = createBlendVectors(curves[0], curves[1], stepCount, { objectAcceleration: blendObjectAcceleration, colorAcceleration: blendColorAcceleration, colorProgression: blendColorProgression, nodeOffset: blendNodeOffset });
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    const blendGroupId = nextBlendGroupId();
    const settings = {
      blendSteps: stepCount,
      blendSpacingMode,
      blendDistance,
      blendRotation,
      blendOrientation,
      blendPathId,
      blendPathReverse,
      blendObjectAcceleration,
      blendColorAcceleration,
      blendColorProgression,
      blendNodeOffset,
    };
    if (blendSpacingMode === "equal-gap" && !blendPathId) {
      try { generated = applyEqualBlendGaps(generated, curves[0], curves[1], dimensions); }
      catch (error) { setVectorMessage(error.message); return; }
    }
    const oldMemberIds = new Set();
    let existingRoot = null;
    if (source.blendGroupId) {
      existingRoot = objects.find((object) => object.isBlendSource && object.blendGroupId === source.blendGroupId) ?? source;
    } else if (target.blendGroupId) {
      existingRoot = objects.find((object) => object.isBlendSource && object.blendGroupId === target.blendGroupId) ?? target;
    }
    if (existingRoot) {
      (existingRoot.blendMemberIds ?? []).filter((mid) => mid !== existingRoot.id).forEach((mid) => oldMemberIds.add(mid));
    }
    const previousBlendEnd = existingRoot?.blendTargetId
      ? objects.find((object) => object.id === existingRoot.blendTargetId)
      : null;
    const root = {
      ...source,
      isBlendSource: true,
      blendGroupId,
      blendTargetId: target.id,
      blendMemberIds: [source.id, target.id],
      ...settings,
    };
    const rootTarget = {
      ...target,
      blendGroupId,
    };
    const created = generated.map((object, index) => ({
      ...object,
      id: nextObjectId("blend"),
      shape: "custom",
      isBlendSource: false,
      blendGroupId,
      blendSourceId: source.id,
      blendTargetId: target.id,
      blendStep: index + 1,
      blendStepCount: stepCount,
    }));
    created.forEach((object) => root.blendMemberIds.push(object.id));
    const next = objects.filter((object) => !oldMemberIds.has(object.id));
    const detached = (object) => Object.fromEntries(Object.entries(object).filter(([key]) => ![
      "isBlendSource", "blendGroupId", "blendTargetId", "blendMemberIds", "blendSteps", "blendSpacingMode", "blendDistance", "blendRotation", "blendOrientation", "blendPathId", "blendPathReverse", "blendObjectAcceleration", "blendColorAcceleration", "blendColorProgression", "blendNodeOffset", "blendSourceId", "blendStep", "blendStepCount",
    ].includes(key)));
    if (existingRoot && existingRoot.id !== source.id) {
      const staleStartIndex = next.findIndex((object) => object.id === existingRoot.id);
      if (staleStartIndex >= 0) next.splice(staleStartIndex, 1, detached(existingRoot));
    }
    if (previousBlendEnd && previousBlendEnd.id !== target.id && !next.some((object) => object.id === previousBlendEnd.id)) {
      next.push(detached(previousBlendEnd));
    }
    let sourceIndex = next.findIndex((object) => object.id === source.id);
    if (sourceIndex < 0) next.push(root);
    else next.splice(sourceIndex, 1, root);
    let targetIndex = next.findIndex((object) => object.id === target.id);
    if (targetIndex < 0) next.push(rootTarget);
    else next.splice(targetIndex, 1, rootTarget);
    const insertAt = Math.max(
      next.findIndex((object) => object.id === root.id),
      next.findIndex((object) => object.id === rootTarget.id)
    ) + 1;
    next.splice(insertAt, 0, ...created);
    commitVectorOperation(next, [source.id], [root.id, target.id, ...created.map((object) => object.id)]);
    blendLastAppliedRef.current = {
      ...blendLastAppliedRef.current,
      [root.id]: `${root.x}|${root.y}|${root.width}|${root.height}|${target.x}|${target.y}|${target.width}|${target.height}`,
    };
    setVectorMessage(`Created ${created.length} editable blend shapes. Editing settings regenerates this live blend.`);
  }

  function samplePathPolyline(pathObject) {
    if (!pathObject || !Array.isArray(pathObject.paths)) return [];
    const rings = flattenVectorPath(pathObject.paths);
    const points = [];
    for (const ring of rings) {
      for (const pt of ring) points.push({ x: pt[0], y: pt[1] });
    }
    return points.length >= 2 ? points : [];
  }

  function replaceBlendEndpoint(which) {
    const root = selectedBlendRoot;
    const replacement = objects.find((object) => object.id === blendEndpointPickId);
    const currentTarget = root?.blendTargetId ? objects.find((object) => object.id === root.blendTargetId) : null;
    if (!root || !replacement || !currentTarget || replacement.blendGroupId || replacement.type !== "shape") {
      setVectorMessage("Choose an editable shape outside the selected live Blend.");
      return;
    }
    if (which === "start") createBlend(root.blendSteps, replacement, currentTarget);
    else createBlend(root.blendSteps, root, replacement);
    setBlendEndpointPickId("");
  }

  function splitBlend() {
    const root = selectedBlendRoot;
    if (!root) {
      setVectorMessage("Select a live Blend to split.");
      return;
    }
    const splitObj = blendSplitPickId ? objects.find((o) => o.id === blendSplitPickId) : null;
    if (!splitObj || !splitObj.blendStep || splitObj.id === root.id || splitObj.id === root.blendTargetId) {
      setVectorMessage("Choose an intermediate Blend object (not Source or Target) to split at.");
      return;
    }
    const members = blendGroupMembers(objects, root);
    const splitIndex = members.findIndex((m) => m.id === splitObj.id);
    if (splitIndex <= 0 || splitIndex >= members.length - 1) {
      setVectorMessage("Split point must be an intermediate object, not Source or Target.");
      return;
    }
    const firstHalf = members.slice(0, splitIndex + 1);
    const secondHalf = members.slice(splitIndex);
    const firstSource = firstHalf[0];
    const firstTarget = firstHalf[firstHalf.length - 1];
    const secondSource = secondHalf[0];
    const secondTarget = secondHalf[secondHalf.length - 1];
    const steps = Math.max(1, Math.floor(root.blendSteps / 2));
    createBlend(steps, firstSource, firstTarget);
    createBlend(steps, secondSource, secondTarget);
    setBlendSplitPickId("");
    setVectorMessage("Split Blend into two blends at the chosen intermediate.");
  }

  function compoundBlend() {
    const root = selectedBlendRoot;
    if (!root) {
      setVectorMessage("Select a live Blend to compound.");
      return;
    }
    const addObj = blendCompoundPickId ? objects.find((o) => o.id === blendCompoundPickId) : null;
    if (!addObj || addObj.blendGroupId || !isBlendCompatible(addObj) || addObj.id === root.id || addObj.id === root.blendTargetId) {
      setVectorMessage("Choose an editable shape outside the selected live Blend to add.");
      return;
    }
    const target = objects.find((o) => o.id === root.blendTargetId);
    if (!target) return;
    const curves = [root, addObj, target].map((o) => o.shape === "custom" ? o : convertPrimitiveToCurves(o));
    let generated;
    try {
      generated = createBlendVectors(curves[0], curves[2], root.blendSteps, { objectAcceleration: root.blendObjectAcceleration ?? 0, colorAcceleration: root.blendColorAcceleration ?? 0, colorProgression: root.blendColorProgression ?? "direct", nodeOffset: root.blendNodeOffset ?? 0 });
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    const blendGroupId = root.blendGroupId;
    const oldMemberIds = new Set((root.blendMemberIds ?? []).filter((mid) => mid !== root.id));
    const created = generated.map((object, index) => ({
      ...object,
      id: nextObjectId("blend"),
      shape: "custom",
      isBlendSource: false,
      blendGroupId,
      blendSourceId: root.id,
      blendTargetId: target.id,
      blendStep: index + 1,
      blendStepCount: root.blendSteps,
    }));
    const memberIds = [...root.blendMemberIds, addObj.id, ...created.map((c) => c.id)];
    const nextRoot = { ...root, blendMemberIds: memberIds };
    const cleanedAddObj = Object.fromEntries(Object.entries(addObj).filter(([key]) => !["blendGroupId", "blendSourceId", "blendTargetId", "blendStep", "blendStepCount"].includes(key)));
    const nextTarget = { ...target, blendGroupId };
    const next = objects.filter((o) => !oldMemberIds.has(o.id) && o.id !== addObj.id);
    const rootIdx = next.findIndex((o) => o.id === root.id);
    if (rootIdx >= 0) next.splice(rootIdx, 1, nextRoot);
    else next.push(nextRoot);
    const targetIdx = next.findIndex((o) => o.id === target.id);
    if (targetIdx >= 0) next.splice(targetIdx, 1, nextTarget);
    else next.push(nextTarget);
    const insertAt = Math.max(rootIdx, targetIdx) + 1;
    next.splice(insertAt, 0, cleanedAddObj, ...created);
    commitVectorOperation(next, selectedIds, [root.id, target.id, addObj.id, ...created.map((c) => c.id)]);
    setBlendCompoundPickId("");
    setVectorMessage("Added object to the live Blend as a compound member.");
  }

  function copyBlendAttributes() {
    const sourceRoot = blendCopyPickId ? objects.find((o) => o.id === blendCopyPickId) : null;
    if (!sourceRoot || !sourceRoot.isBlendSource) {
      setVectorMessage("Choose a live Blend Source to copy attributes from.");
      return;
    }
    const targetRoot = selectedBlendRoot;
    if (!targetRoot || targetRoot.id === sourceRoot.id) {
      setVectorMessage("Select a different live Blend Source to copy attributes to.");
      return;
    }
    const copyableFields = ["blendSteps", "blendSpacingMode", "blendDistance", "blendRotation", "blendOrientation", "blendPathId", "blendPathReverse", "blendObjectAcceleration", "blendColorAcceleration", "blendColorProgression", "blendNodeOffset"];
    const updates = {};
    copyableFields.forEach((field) => { updates[field] = sourceRoot[field]; });
    const next = objects.map((o) => o.id === targetRoot.id ? { ...o, ...updates } : o);
    commitVectorOperation(next, selectedIds, [targetRoot.id]);
    regenerateBlend(targetRoot, { steps: targetRoot.blendSteps, spacingMode: targetRoot.blendSpacingMode, distance: targetRoot.blendDistance, rotation: targetRoot.blendRotation, orientation: targetRoot.blendOrientation, pathId: targetRoot.blendPathId, pathReverse: targetRoot.blendPathReverse, objectAcceleration: targetRoot.blendObjectAcceleration ?? 0, colorAcceleration: targetRoot.blendColorAcceleration ?? 0, colorProgression: targetRoot.blendColorProgression ?? "direct", nodeOffset: targetRoot.blendNodeOffset ?? 0 });
    setBlendCopyPickId("");
    setVectorMessage("Copied Blend attributes (excluding fill/outline) from source Blend.");
  }

  function pointAlongPath(points, t) {
    const segs = [];
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      segs.push({ from: points[i - 1], to: points[i], d, start: total });
      total += d;
    }
    if (total <= 0) return { x: points[0].x, y: points[0].y, angle: 0 };
    const target = t * total;
    let seg = segs[segs.length - 1];
    for (const s of segs) {
      if (target >= s.start && target <= s.start + s.d) { seg = s; break; }
    }
    const u = seg.d <= 0 ? 0 : (target - seg.start) / seg.d;
    const x = seg.from.x + (seg.to.x - seg.from.x) * u;
    const y = seg.from.y + (seg.to.y - seg.from.y) * u;
    let angle = 0;
    if (seg.to.x !== seg.from.x || seg.to.y !== seg.from.y) {
      angle = Math.atan2(seg.to.y - seg.from.y, seg.to.x - seg.from.x) * 180 / Math.PI;
    }
    return { x, y, angle };
  }

  function effectiveBlendStepCount(settings, root) {
    if (settings.spacingMode === "distance" && Number(settings.distance) > 0 && root) {
      const target = objects.find((object) => object.id === root.blendTargetId);
      if (target) {
        if (root.blendPathId) {
          const pathObject = objects.find((object) => object.id === root.blendPathId);
          const points = samplePathPolyline(pathObject);
          const pathLength = points.slice(1).reduce((total, point, index) => {
            const previous = points[index];
            const dx = ((point.x - previous.x) / 100) * (pathObject?.width ?? 0) / 100 * dimensions.width;
            const dy = ((point.y - previous.y) / 100) * (pathObject?.height ?? 0) / 100 * dimensions.height;
            return total + Math.hypot(dx, dy);
          }, 0);
          if (pathLength > 0) return Math.max(1, Math.min(64, Math.round(pathLength / Number(settings.distance))));
        }
        const dx = ((target.x - root.x) / 100) * dimensions.width;
        const dy = ((target.y - root.y) / 100) * dimensions.height;
        const span = Math.hypot(dx, dy);
        return Math.max(1, Math.min(64, Math.round(span / Number(settings.distance))));
      }
    }
    return Number(settings.steps) || 1;
  }

  function regenerateBlend(root, settings) {
    if (!root || !root.isBlendSource) return;
    const target = objects.find((object) => object.id === root.blendTargetId);
    if (!target) return;
    const stepCount = effectiveBlendStepCount(settings, root);
    let generated;
    try {
      const curves = [root, target].map((object) => object.shape === "custom" ? object : convertPrimitiveToCurves(object));
      generated = createBlendVectors(curves[0], curves[1], stepCount, { objectAcceleration: settings.objectAcceleration, colorAcceleration: settings.colorAcceleration, colorProgression: settings.colorProgression, nodeOffset: settings.nodeOffset });
      if (root.blendPathId) {
        if (settings.spacingMode === "equal-gap") {
          throw new Error("Equal visual gap spacing is available for straight-line blends. Use Path distance for path blends.");
        }
        const pathObject = objects.find((object) => object.id === root.blendPathId);
        const pathPoints = samplePathPolyline(pathObject);
        const reverse = Boolean(root.blendPathReverse);
        const alongPath = root.blendOrientation === "along-path";
        if (pathPoints.length >= 2 && pathObject) {
          generated.forEach((object, index) => {
            const t = reverse ? 1 - (index + 1) / (stepCount + 1) : (index + 1) / (stepCount + 1);
            const pos = pointAlongPath(pathPoints, t);
            object.x = pathObject.x - pathObject.width / 2 + (pos.x / 100) * pathObject.width;
            object.y = pathObject.y - pathObject.height / 2 + (pos.y / 100) * pathObject.height;
            if (alongPath) object.rotation = (object.rotation ?? 0) + pos.angle;
          });
        }
      } else if (settings.spacingMode === "equal-gap") {
        generated = applyEqualBlendGaps(generated, curves[0], curves[1], dimensions);
      }
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    const oldMemberIds = new Set((root.blendMemberIds ?? []).filter((mid) => mid !== root.id));
    const existingIntermediates = (root.blendMemberIds ?? []).filter((mid) => mid !== root.id && mid !== target.id);
    const created = generated.map((object, index) => ({
      ...object,
      id: existingIntermediates[index] ?? nextObjectId("blend"),
      shape: "custom",
      isBlendSource: false,
      blendGroupId: root.blendGroupId,
      blendSourceId: root.id,
      blendTargetId: target.id,
      blendStep: index + 1,
      blendStepCount: stepCount,
    }));
    const newMemberIds = [root.id, target.id, ...created.map((o) => o.id)];
    const next = objects.filter((object) => !oldMemberIds.has(object.id));
    const updatedRoot = {
      ...root,
      blendMemberIds: newMemberIds,
      blendSteps: stepCount,
      blendSpacingMode: settings.spacingMode,
      blendDistance: settings.distance,
      blendRotation: settings.rotation,
      blendOrientation: settings.orientation,
      blendPathId: settings.pathId,
      blendPathReverse: settings.pathReverse,
      blendObjectAcceleration: settings.objectAcceleration ?? 0,
      blendColorAcceleration: settings.colorAcceleration ?? 0,
      blendColorProgression: settings.colorProgression ?? "direct",
      blendNodeOffset: settings.nodeOffset ?? 0,
    };
    let rootIndex = next.findIndex((object) => object.id === root.id);
    if (rootIndex < 0) next.push(updatedRoot);
    else next.splice(rootIndex, 1, updatedRoot);
    rootIndex = next.findIndex((object) => object.id === root.id);
    let targetIndex = next.findIndex((object) => object.id === target.id);
    if (targetIndex < 0) next.push({ ...target, blendGroupId: root.blendGroupId });
    else next.splice(targetIndex, 1, { ...target, blendGroupId: root.blendGroupId });
    targetIndex = next.findIndex((object) => object.id === target.id);
    const insertAt = Math.max(rootIndex, targetIndex) + 1;
    next.splice(insertAt, 0, ...created);
    commitVectorOperation(next, [root.id], [root.id, ...created.map((o) => o.id)]);
    setVectorMessage(`Regenerated live blend with ${created.length} step${created.length === 1 ? "" : "s"}.`);
  }

  function breakApartBlend() {
    const target = selectedIds.length ? objects.find((object) => object.id === selectedIds[0]) : null;
    const root = findBlendRoot(objects, target ? target.id : null);
    if (!root) {
      setVectorMessage("Select a live Blend object to Break Apart.");
      return;
    }
    const members = blendGroupMembers(objects, root);
    const memberIds = new Set(members.map((m) => m.id));
    const blendTarget = objects.find((object) => object.id === root.blendTargetId);
    const intermediates = members.filter((m) => m.id !== root.id && m.id !== root.blendTargetId);

    const blendFields = ["isBlendSource", "blendGroupId", "blendTargetId", "blendMemberIds", "blendSteps", "blendSpacingMode", "blendDistance", "blendRotation", "blendOrientation", "blendPathId", "blendPathReverse", "blendColorFrom", "blendColorTo", "blendObjectAcceleration", "blendColorAcceleration", "blendColorProgression", "blendNodeOffset"];
    const memberFields = ["blendGroupId", "blendSourceId", "blendTargetId", "blendStep", "blendStepCount"];

    const cleanedRoot = Object.fromEntries(Object.entries(root).filter(([key]) => !blendFields.includes(key)));
    const cleanedTarget = blendTarget ? Object.fromEntries(Object.entries(blendTarget).filter(([key]) => !memberFields.includes(key))) : null;
    const cleanedIntermediates = intermediates.map((m) => Object.fromEntries(Object.entries(m).filter(([key]) => !memberFields.includes(key))));

    const groupId = nextObjectId("group");
    const blendGroup = {
      id: groupId,
      type: "group",
      x: root.x,
      y: root.y,
      width: Math.max(root.width, 0.2),
      height: Math.max(root.height, 0.2),
      baseBounds: { x: root.x, y: root.y, width: Math.max(root.width, 0.2), height: Math.max(root.height, 0.2) },
  rotation: 0,
  pivotX: 50,
  pivotY: 50,
  skewX: 0,
  skewY: 0,
      flipHorizontal: false,
      flipVertical: false,
      children: cleanedIntermediates,
    };

    const next = objects
      .filter((object) => !memberIds.has(object.id))
      .concat([cleanedRoot, cleanedTarget, blendGroup].filter(Boolean));

    commitVectorOperation(next, selectedIds, [root.id, root.blendTargetId, groupId]);
    setVectorMessage(`Broke apart blend. Source and Target kept independent; ${cleanedIntermediates.length} intermediates grouped.`);
  }


  function performKnifeCut(start, end) {
    const selected = objects.filter((object) => selectedIds.includes(object.id));
    if (!selected.length || selected.some((object) => object.type !== "shape")) {
      setVectorMessage("Knife needs one or more closed vector shapes selected.");
      return;
    }
    const startPx = [start.x * dimensions.width / 100, start.y * dimensions.height / 100];
    const endPx = [end.x * dimensions.width / 100, end.y * dimensions.height / 100];
    let pieces;
    try {
      pieces = selected.flatMap((object) => splitGeometryByLine(objectPolygonGeometry(object), startPx, endPx, dimensions.width, dimensions.height)
        .map((geometry) => ({ ...createVectorFromGeometry(geometry, selectedShapeStyle(object)), sourceId: object.id })));
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    if (pieces.length !== selected.length * 2) {
      setVectorMessage("Knife did not split every selected shape; all source objects were left unchanged.");
      return;
    }
    const firstIndex = Math.min(...selected.map((object) => objects.indexOf(object)));
    const removeIds = new Set(selected.map((object) => object.id));
    const created = pieces.map(({ sourceId, ...object }) => ({ ...object, id: nextObjectId("cut"), shape: "custom" }));
    const next = objects.filter((object) => !removeIds.has(object.id));
    next.splice(Math.min(firstIndex, next.length), 0, ...created);
    commitVectorOperation(next, selectedIds, created.map((object) => object.id));
    setVectorMessage(`Knife split the selected vector into ${created.length} editable pieces.`);
  }

  function activateEnvelopeTool() {
    if (selectedObject?.shape !== "custom" || selectedObject.svgPathData) {
      setVectorMessage("Envelope needs a custom vector. Convert a primitive to curves first.");
      return;
    }
    setEnvelopePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);
    envelopeSourceRef.current = {
      id: selectedObject.id,
      paths: selectedObject.paths.map((path) => ({ ...path, nodes: path.nodes.map((node) => ({ ...node, in: { ...node.in }, out: { ...node.out } })) })),
    };
    setActiveTool("envelope");
  }

  function interactiveFillHandlesFor(object) {
    if (!object) return null;
    const type = object.gradientType ?? "linear";
    const storedStart = object.gradientStart;
    const storedEnd = object.gradientEnd;
    const angle = storedStart && storedEnd
      ? (Math.atan2(storedEnd.y - storedStart.y, storedEnd.x - storedStart.x) * 180 / Math.PI + 360) % 360
      : object.gradientAngle ?? 0;
    const stops = getObjectGradientStops(object);
    const baseStops = stops.map((stop) => ({ offset: stop.offset, color: stop.color, opacity: stop.opacity ?? 100 }));
if (object?.gradientType === "ellipse") {
      const cx = Number.isFinite(object.gradientCx) ? object.gradientCx : 50;
      const cy = Number.isFinite(object.gradientCy) ? object.gradientCy : 50;
      const rx = object.gradientRadius ?? 70;
      const ry = object.gradientRadiusY ?? object.gradientRadius ?? 70;
      const radians = (angle * Math.PI) / 180;
      const start = { x: cx, y: cy };
      const end = { x: cx + Math.cos(radians) * rx, y: cy + Math.sin(radians) * ry };
      return {
        type: "ellipse",
        cx, cy, r: rx, radiusY: ry,
        angle,
        stops: baseStops,
        start,
        end,
        stopsPositioned: baseStops.map((stop) => ({
          ...stop,
          x: cx + Math.cos(radians) * rx * stop.offset / 100,
          y: cy + Math.sin(radians) * ry * stop.offset / 100,
        })),
      };
    }
    if (gradientTypeIsRadial(object)) {
      const cx = Number.isFinite(object.gradientCx) ? object.gradientCx : 50;
      const cy = Number.isFinite(object.gradientCy) ? object.gradientCy : 50;
      const radians = (angle * Math.PI) / 180;
      const radius = object.gradientRadius ?? 70;
      const start = { x: cx, y: cy };
      const end = { x: cx + Math.cos(radians) * radius, y: cy + Math.sin(radians) * radius };
      return {
        type: "radial",
        cx, cy, r: radius,
        angle,
        stops: baseStops,
        start,
        end,
        stopsPositioned: baseStops.map((stop) => ({
          ...stop,
          x: cx + Math.cos(radians) * radius * stop.offset / 100,
          y: cy + Math.sin(radians) * radius * stop.offset / 100,
        })),
      };
    }
    if (gradientTypeIsConic(object)) {
      return {
        type: "conic",
        angle,
        stops: baseStops,
        start: { x: 50, y: 50 },
        end: { x: 50, y: 50 },
        stopsPositioned: baseStops.map((stop) => {
          const radians = ((angle + stop.offset * 3.6) * Math.PI) / 180;
          return { ...stop, x: 50 + Math.cos(radians) * 50, y: 50 + Math.sin(radians) * 50 };
        }),
      };
    }
    if (gradientTypeIsRectangular(object)) {
      const radians = (angle * Math.PI) / 180;
      const start = { x: 0 - Math.sin(radians) * 50, y: 0 + Math.cos(radians) * 50 };
      const end = { x: 100 + Math.sin(radians) * 50, y: 100 - Math.cos(radians) * 50 };
      return {
        type: "rectangular",
        angle,
        stops: baseStops,
        start,
        end,
        stopsPositioned: baseStops.map((stop) => ({
          ...stop,
          x: start.x + (end.x - start.x) * stop.offset / 100,
          y: start.y + (end.y - start.y) * stop.offset / 100,
        })),
      };
    }
    const radians = (angle * Math.PI) / 180;
    const dx = Math.cos(radians) * 50;
    const dy = Math.sin(radians) * 50;
    const start = storedStart ? { x: storedStart.x, y: storedStart.y } : { x: 50 - dx, y: 50 - dy };
    const end = storedEnd ? { x: storedEnd.x, y: storedEnd.y } : { x: 50 + dx, y: 50 + dy };
    return {
      type: "linear",
      angle,
      stops: baseStops,
      start,
      end,
      stopsPositioned: baseStops.map((stop) => ({
        ...stop,
        x: start.x + (end.x - start.x) * stop.offset / 100,
        y: start.y + (end.y - start.y) * stop.offset / 100,
      })),
    };
  }

  function hexToRgb(color) {
    if (typeof color !== "string") return null;
    const value = color.trim().replace(/^#/, "");
    const full = value.length === 3 ? [...value].map((c) => c + c).join("") : value;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  }

  function mixHexColor(start, end, t) {
    const a = hexToRgb(start);
    const b = hexToRgb(end);
    if (!a || !b) return end;
    const clamped = Math.max(0, Math.min(1, t));
    const mix = (x, y) => Math.round(x + (y - x) * clamped);
    return `#${[mix(a[0], b[0]), mix(a[1], b[1]), mix(a[2], b[2])].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  function interpolateStopColor(stops, offset) {
    const sorted = [...stops].sort((a, b) => a.offset - b.offset);
    if (!sorted.length) return "#d5ad62";
    if (offset <= sorted[0].offset) return sorted[0].color;
    const last = sorted[sorted.length - 1];
    if (offset >= last.offset) return last.color;
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (offset >= a.offset && offset <= b.offset) {
        const t = b.offset === a.offset ? 0 : (offset - a.offset) / (b.offset - a.offset);
        const opacity = (a.opacity ?? 100) + ((b.opacity ?? 100) - (a.opacity ?? 100)) * t;
        return { color: mixHexColor(a.color, b.color, t), opacity: Math.max(0, Math.min(100, opacity)) };
      }
    }
    return last.color;
  }

  function interactiveFillStopsSorted(object) {
    return getObjectGradientStops(object).slice().sort((a, b) => a.offset - b.offset);
  }

  function insertInteractiveFillStopAt(offset, color) {
    if (!interactiveFillObjectId) return;
    const current = findObject(objects, interactiveFillObjectId);
    if (!current) return;
    const stops = interactiveFillStopsSorted(current);
    const clamped = Math.max(0, Math.min(100, Number(offset) || 0));
    if (stops.some((stop) => Math.abs(stop.offset - clamped) < 0.5)) return;
    const sampled = interpolateStopColor(stops, clamped);
    const newStop = {
      offset: clamped,
      color: color ?? (sampled && typeof sampled === "object" ? sampled.color : sampled),
      opacity: sampled && typeof sampled === "object" ? sampled.opacity : 100,
    };
    const next = [...stops, newStop].sort((a, b) => a.offset - b.offset);
    updateInteractiveFillObject({ gradientStops: next });
    setInteractiveFillSelectedStop(next.findIndex((stop) => Math.abs(stop.offset - clamped) < 0.5));
  }

  function removeInteractiveFillStopAt(index) {
    if (!interactiveFillObjectId) return;
    const current = findObject(objects, interactiveFillObjectId);
    if (!current) return;
    const stops = interactiveFillStopsSorted(current);
    if (index <= 0 || index >= stops.length - 1) return;
    const next = stops.filter((_, i) => i !== index);
    updateInteractiveFillObject({ gradientStops: next });
    setInteractiveFillSelectedStop(Math.max(0, Math.min(next.length - 1, index - 1)));
  }

  function patchInteractiveFillStop(index, patch) {
    if (!interactiveFillObjectId) return;
    const current = findObject(objects, interactiveFillObjectId);
    if (!current) return;
    const stops = interactiveFillStopsSorted(current);
    if (index < 0 || index >= stops.length) return;
    const next = stops.map((stop, i) => (i === index ? { ...stop, ...patch } : stop));
    updateInteractiveFillObject({ gradientStops: next });
    setInteractiveFillSelectedStop(index);
  }

  function setInteractiveFillMidpoint(gapIndex, value, { history = true } = {}) {
    if (!interactiveFillObjectId) return;
    const current = findObject(objects, interactiveFillObjectId);
    if (!current) return;
    const stops = interactiveFillStopsSorted(current);
    const i = Math.max(0, Math.min(stops.length - 2, gapIndex));
    const a = stops[i];
    const b = stops[i + 1];
    const target = Math.max(0, Math.min(100, Number(value) || 0));
    const delta = target - (a.offset + b.offset) / 2;
    const newA = Math.min(a.offset + delta, b.offset - 0.5);
    const newB = Math.max(b.offset + delta, newA + 0.5);
    const next = stops.map((stop, idx) => {
      if (idx === i) return { ...stop, offset: Math.max(0, Math.min(100, newA)) };
      if (idx === i + 1) return { ...stop, offset: Math.max(0, Math.min(100, newB)) };
      return stop;
    }).sort((x, y) => x.offset - y.offset);
    updateInteractiveFillObject({ gradientStops: next }, { history });
  }

  function changeInteractiveFillType(type) {
    if (!interactiveFillObjectId) return;
    const current = findObject(objects, interactiveFillObjectId);
    if (!current) return;
    let patch = {};
    if (type === "none") {
      patch.fillEnabled = false;
    } else {
      patch.fillEnabled = true;
      patch.gradientType = type === "ellipse" ? "ellipse" : type === "radial" ? "radial" : type === "conic" ? "conic" : type === "rectangular" ? "rectangular" : "linear";
    }
    updateInteractiveFillObject(patch);
  }

  function setInteractiveFillAngle(value) {
    const current = interactiveFillObject();
    if (!current) return;
    const angle = ((Number(value) || 0) % 360 + 360) % 360;
    const handles = interactiveFillHandlesFor(current);
    const length = Math.max(1, Math.hypot(handles.end.x - handles.start.x, handles.end.y - handles.start.y));
    const center = { x: (handles.start.x + handles.end.x) / 2, y: (handles.start.y + handles.end.y) / 2 };
    const radians = angle * Math.PI / 180;
    const vector = { x: Math.cos(radians) * length / 2, y: Math.sin(radians) * length / 2 };
    updateInteractiveFillObject({ gradientAngle: angle, gradientStart: { x: center.x - vector.x, y: center.y - vector.y }, gradientEnd: { x: center.x + vector.x, y: center.y + vector.y } });
  }

  function reverseInteractiveFill() {
    const current = interactiveFillObject();
    if (!current) return;
    updateInteractiveFillObject({
      gradientReversed: !current.gradientReversed,
      gradientStops: interactiveFillStopsSorted(current).map((stop) => ({ ...stop, offset: 100 - stop.offset })).sort((a, b) => a.offset - b.offset),
    });
  }

  function setInteractiveFillLength(value) {
    const current = interactiveFillObject();
    if (!current) return;
    const handles = interactiveFillHandlesFor(current);
    const length = Math.max(1, Math.min(300, Number(value) || 1));
    const angle = (handles.angle * Math.PI) / 180;
    const center = { x: (handles.start.x + handles.end.x) / 2, y: (handles.start.y + handles.end.y) / 2 };
    const vector = { x: Math.cos(angle) * length / 2, y: Math.sin(angle) * length / 2 };
    updateInteractiveFillObject({ gradientStart: { x: center.x - vector.x, y: center.y - vector.y }, gradientEnd: { x: center.x + vector.x, y: center.y + vector.y } });
  }

  function addInteractiveFillStop() {
    const current = findObject(objects, interactiveFillObjectId);
    if (!current) return;
    const stops = interactiveFillStopsSorted(current);
    if (stops.length < 2) return;
    const gap = stops.length > 2 ? Math.floor(stops.length / 2) - 1 : 0;
    insertInteractiveFillStopAt((stops[gap].offset + stops[gap + 1].offset) / 2);
  }

  function interactiveFillObject() {
    return findFlattenedObject(objects, interactiveFillObjectId);
  }

  function interactiveFillTypeValue() {
    const obj = interactiveFillObject();
    if (!obj || obj.fillEnabled === false) return "none";
    const type = obj.gradientType ?? "linear";
    return ["linear", "ellipse", "radial", "conic", "rectangular"].includes(type) ? type : "linear";
  }

  function interactiveFillAxisEndpoints(handles) {
    if (!handles) return null;
    if (handles.type === "radial" || handles.type === "ellipse") {
      const rad = ((handles.angle ?? 0) * Math.PI) / 180;
      const r = handles.r ?? 70;
      const ry = handles.type === "ellipse" ? handles.radiusY ?? r : r;
      return { x1: handles.cx, y1: handles.cy, x2: handles.cx + Math.cos(rad) * r, y2: handles.cy + Math.sin(rad) * ry };
    }
    if (handles.type === "conic") {
      const rad = ((handles.angle ?? 0) * Math.PI) / 180;
      return { x1: 50, y1: 50, x2: 50 + Math.cos(rad) * 50, y2: 50 + Math.sin(rad) * 50 };
    }
    return { x1: handles.start.x, y1: handles.start.y, x2: handles.end.x, y2: handles.end.y };
  }

  function interactiveFillOffsetFromPoint(event, object, handles) {
    const point = interactiveFillPointFromEvent(event, object);
    if (!point || !handles) return null;
    if (handles.type === "radial" || handles.type === "ellipse") {
      const cx = Number.isFinite(object.gradientCx) ? object.gradientCx : 50;
      const cy = Number.isFinite(object.gradientCy) ? object.gradientCy : 50;
      const r = object.gradientRadius ?? 70;
      const ry = handles.type === "ellipse" ? object.gradientRadiusY ?? r : r;
      const normalizedDistance = Math.hypot((point.x - cx) / r, (point.y - cy) / ry);
      return Math.max(0, Math.min(100, normalizedDistance * 100));
    }
    if (handles.type === "conic") {
      const angle = Math.atan2(point.y - 50, point.x - 50) * 180 / Math.PI;
      const base = ((handles.angle ?? 0) % 360 + 360) % 360;
      let diff = angle - base;
      diff = ((diff % 360) + 360) % 360;
      return Math.max(0, Math.min(100, (diff / 360) * 100));
    }
    const dx = handles.end.x - handles.start.x;
    const dy = handles.end.y - handles.start.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return null;
    const t = ((point.x - handles.start.x) * dx + (point.y - handles.start.y) * dy) / len2;
    return Math.max(0, Math.min(100, t * 100));
  }

  function interactiveFillMidpoints(handles) {
    if (!handles) return [];
    const stops = handles.stops ?? [];
    const result = [];
    for (let i = 0; i < stops.length - 1; i += 1) {
      const offset = (stops[i].offset + stops[i + 1].offset) / 2;
      let x = 50;
      let y = 50;
      if (handles.type === "radial" || handles.type === "ellipse") {
        const rad = ((handles.angle ?? 0) * Math.PI) / 180;
        const r = handles.r ?? 70;
        x = handles.cx + Math.cos(rad) * r * offset / 100;
        const ry = handles.type === "ellipse" ? handles.radiusY ?? r : r;
        y = handles.cy + Math.sin(rad) * ry * offset / 100;
      } else if (handles.type === "conic") {
        const rad = ((handles.angle ?? 0) + offset * 3.6) * Math.PI / 180;
        x = 50 + Math.cos(rad) * 50;
        y = 50 + Math.sin(rad) * 50;
      } else {
        x = handles.start.x + (handles.end.x - handles.start.x) * offset / 100;
        y = handles.start.y + (handles.end.y - handles.start.y) * offset / 100;
      }
      result.push({ index: i, offset, x, y });
    }
    return result;
  }

  function activateInteractiveFillTool() {
    if (!selectedObject) {
      setInteractiveFillObjectId(null);
      setInteractiveFillHandles(null);
      setActiveTool("interactiveFill");
      setVectorMessage("Drag across a text or vector object to create an editable linear gradient.");
      return;
    }
    if (selectedObject.type === "image") {
      setVectorMessage("Interactive Fill works on text, shapes, and custom vectors. Select such an object first.");
      return;
    }
    const hasGradient = Array.isArray(selectedObject.gradientStops) && selectedObject.gradientStops.length >= 2;
    const patch = {};
    if (!hasGradient) {
      patch.fillMode = "gradient";
      patch.gradientType = selectedObject.gradientType ?? "linear";
      patch.gradientStops = getObjectGradientStops(selectedObject);
      if (selectedObject.fillEnabled === false) patch.fillEnabled = true;
    }
    if (Object.keys(patch).length) {
      saveHistory();
      const next = objects.map((object) => (object.id === selectedObject.id ? { ...object, ...patch } : object));
      setObjects(next);
    }
    setInteractiveFillObjectId(selectedObject.id);
    setInteractiveFillHandles(interactiveFillHandlesFor({ ...selectedObject, ...patch }));
    setActiveTool("interactiveFill");
  }

  function updateInteractiveFillObject(patch, { history = true } = {}) {
    if (!interactiveFillObjectId) return;
    const current = findFlattenedObject(objects, interactiveFillObjectId);
    if (!current) return;
    if (history) saveHistory();
    const next = updateObjectById(objects, interactiveFillObjectId, patch);
    setObjects(next);
    const updated = findFlattenedObject(next, interactiveFillObjectId);
    if (updated) setInteractiveFillHandles(interactiveFillHandlesFor(updated));
  }

  function beginEnvelopeHandle(event, object, index) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    saveHistory();
    envelopeDragRef.current = { id: object.id, index, sourcePaths: envelopeSourceRef.current?.id === object.id ? envelopeSourceRef.current.paths : object.paths };
    dragRef.current = { type: "envelope", pointerId: event.pointerId };
  }

  function interactiveFillPointFromEvent(event, object) {
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds?.height) return null;
    const pageX = (event.clientX - bounds.left) / bounds.width * dimensions.width;
    const pageY = (event.clientY - bounds.top) / bounds.height * dimensions.height;
    const centerX = (object.x ?? 50) * dimensions.width / 100;
    const centerY = (object.y ?? 50) * dimensions.height / 100;
    const width = (object.width ?? 38) * dimensions.width / 100;
    const height = (object.height ?? 38) * dimensions.height / 100;
    const pivotX = (object.pivotX ?? 50) / 100;
    const pivotY = (object.pivotY ?? 50) / 100;
    const pivotDocX = centerX + (pivotX - 0.5) * width;
    const pivotDocY = centerY + (pivotY - 0.5) * height;
    const radians = ((object.rotation ?? 0) * Math.PI) / 180;
    const dx = pageX - pivotDocX;
    const dy = pageY - pivotDocY;
    const localDocX = pivotDocX + dx * Math.cos(radians) + dy * Math.sin(radians) - centerX;
    const localDocY = pivotDocY - dx * Math.sin(radians) + dy * Math.cos(radians) - centerY;
    const unflippedX = localDocX * (object.flipHorizontal ? -1 : 1);
    const unflippedY = localDocY * (object.flipVertical ? -1 : 1);
    return {
      x: Math.max(-200, Math.min(300, (unflippedX / width + 0.5) * 100)),
      y: Math.max(-200, Math.min(300, (unflippedY / height + 0.5) * 100)),
    };
  }

  function objectElementBounds(object) {
    const element = canvasRef.current?.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(object.id))}"]`);
    if (element) {
      const canvasRect = canvasRef.current.getBoundingClientRect();
      const elRect = element.getBoundingClientRect();
      // Return the object's content box relative to the canvas in page percentages.
      return {
        left: elRect.left - canvasRect.left,
        top: elRect.top - canvasRect.top,
        width: elRect.width,
        height: elRect.height,
      };
    }
    return { left: 0, top: 0, width: canvasRef.current?.clientWidth ?? 1, height: canvasRef.current?.clientHeight ?? 1 };
  }

  function beginInteractiveFillHandleDrag(event, object, handle) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    interactiveFillDragRef.current = { id: object.id, handle, moved: false, startX: event.clientX, startY: event.clientY };
    dragRef.current = { type: "interactive-fill-handle", pointerId: event.pointerId, handle };
  }

  function beginInteractiveFillCreate(event, object) {
    if (!object || object.locked || (object.type !== "shape" && object.type !== "text")) return;
    const point = interactiveFillPointFromEvent(event, object);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const stops = object.fillMode === "gradient" ? getObjectGradientStops(object) : [
      { offset: 0, color: object.color ?? "#d5ad62", opacity: object.fillOpacity ?? 100 },
      { offset: 100, color: object.gradientColor2 ?? "#17352c", opacity: 100 },
    ];
    const patch = {
      fillEnabled: true,
      fillMode: "gradient",
      gradientType: "linear",
      gradientStops: stops,
      gradientStart: { ...point },
      gradientEnd: { ...point },
      gradientAngle: 0,
    };
    saveHistory(serializeObjectSnapshot(objects));
    setObjects((current) => updateObjectById(current, object.id, patch));
    setSelectedId(object.id);
    setSelectedIds([object.id]);
    setInteractiveFillObjectId(object.id);
    setInteractiveFillSelectedStop(0);
    setInteractiveFillHandles(interactiveFillHandlesFor({ ...object, ...patch }));
    interactiveFillDragRef.current = { id: object.id, kind: "create", moved: true };
    dragRef.current = { type: "interactive-fill-create", pointerId: event.pointerId };
  }

  function beginInteractiveFillStopDrag(event, object, index) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    interactiveFillDragRef.current = { id: object.id, kind: "stop", index, moved: false, startX: event.clientX, startY: event.clientY };
    dragRef.current = { type: "interactive-fill-stop", pointerId: event.pointerId, index };
    setInteractiveFillSelectedStop(index);
  }

  function beginInteractiveFillMidpointDrag(event, object, gapIndex) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    interactiveFillDragRef.current = { id: object.id, kind: "midpoint", index: gapIndex, moved: false, startX: event.clientX, startY: event.clientY };
    dragRef.current = { type: "interactive-fill-midpoint", pointerId: event.pointerId, index: gapIndex };
  }

  function startInteractiveFillHistoryOnMove(event, data) {
    if (data.moved) return true;
    if (Math.hypot(event.clientX - data.startX, event.clientY - data.startY) < 2) return false;
    saveHistory();
    data.moved = true;
    return true;
  }

  function addFlower(src) {
    if (!src) return;

    saveHistory();
    const id = nextObjectId("image");

    setObjects((current) => [...current, {
      id,
      type: "image",
      locked: false,
      src,
      x: lastWorkspacePointRef.current?.x ?? 50,
      y: lastWorkspacePointRef.current?.y ?? 50,
      width: 36,
    }]);

    selectObject(id);
    setFlowerPickerOpen(false);
  }
  function createCustomPath(points, closed) {
    const simplified = simplifyPolyline(points, 0.3);
    if (simplified.length < (closed ? 3 : 2)) {
      setVectorMessage("Draw a longer path before finishing.");
      return null;
    }
    const xs = simplified.flatMap((point) => [point.x, point.x + (point.in?.x ?? 0), point.x + (point.out?.x ?? 0)]);
    const ys = simplified.flatMap((point) => [point.y, point.y + (point.in?.y ?? 0), point.y + (point.out?.y ?? 0)]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const width = Math.max(maxX - minX, 0.2);
    const height = Math.max(maxY - minY, 0.2);
    const id = nextObjectId("vector");
    const paths = [{
      closed,
      nodes: simplified.map((point) => ({
        x: ((point.x - minX) / width) * 100,
        y: ((point.y - minY) / height) * 100,
        type: point.type ?? "corner",
        in: { x: ((point.in?.x ?? 0) / width) * 100, y: ((point.in?.y ?? 0) / height) * 100 },
        out: { x: ((point.out?.x ?? 0) / width) * 100, y: ((point.out?.y ?? 0) / height) * 100 },
      })),
    }];
    return {
      id,
      type: "shape",
      shape: "custom",
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      width,
      height,
      paths,
      fillRule: "evenodd",
      fillEnabled: closed && fillEnabled,
      fillOpacity: 100,
      strokeEnabled: strokeEnabled || !closed,
      color: vectorFill,
      strokeColor: vectorStroke,
      strokeWidth: vectorStrokeWidth,
      strokeOpacity: 100,
      opacity: vectorOpacity,
      locked: false,
    };
  }

  function finishDrawing(closeOverride = null) {
    const draft = pathDraftRef.current;
    if (!draft || draft.length < 2) {
      changePathDraft(null);
      setActiveTool("select");
      return;
    }
    const closed = closeOverride ?? (activeTool === "pen" ? draft.length > 2 && Math.hypot(draft[0].x - draft.at(-1).x, draft[0].y - draft.at(-1).y) < 3 : closedDrawing);
    const vector = createCustomPath(draft, closed);
    if (!vector) return;
    saveHistory();
    setObjects((current) => [...current, vector]);
    selectObject(vector.id);
    changePathDraft(null);
    setActiveTool("select");
  }

  function groupSelected() {
    const ids = new Set(selectedIds);
    if (ids.size < 2) return;
    const chosen = objects.filter((object) => ids.has(object.id) && object.type !== "group");
    if (chosen.length !== ids.size) {
      setVectorMessage("Nested groups are not enabled. Ungroup the selection before grouping it again.");
      return;
    }
    const canvasBounds = canvasRef.current?.getBoundingClientRect();
    const bounds = chosen.map((object) => {
      const element = canvasRef.current?.querySelector(`[data-object-id="${CSS.escape(String(object.id))}"]`);
      const rect = element?.getBoundingClientRect();
      if (!rect || !canvasBounds) return { left: object.x, right: object.x, top: object.y, bottom: object.y };
      return {
        left: (rect.left - canvasBounds.left) / canvasBounds.width * 100,
        right: (rect.right - canvasBounds.left) / canvasBounds.width * 100,
        top: (rect.top - canvasBounds.top) / canvasBounds.height * 100,
        bottom: (rect.bottom - canvasBounds.top) / canvasBounds.height * 100,
      };
    });
    const minX = Math.min(...bounds.map((bound) => bound.left));
    const maxX = Math.max(...bounds.map((bound) => bound.right));
    const minY = Math.min(...bounds.map((bound) => bound.top));
    const maxY = Math.max(...bounds.map((bound) => bound.bottom));
    const id = nextObjectId("group");
    saveHistory();
    setObjects((current) => [
      ...current.filter((object) => !ids.has(object.id)),
      {
        id,
        type: "group",
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        width: Math.max(maxX - minX, 0.2),
        height: Math.max(maxY - minY, 0.2),
        baseBounds: {
          x: (minX + maxX) / 2,
          y: (minY + maxY) / 2,
          width: Math.max(maxX - minX, 0.2),
          height: Math.max(maxY - minY, 0.2),
        },
  rotation: 0,
  pivotX: 50,
  pivotY: 50,
  skewX: 0,
  skewY: 0,
        flipHorizontal: false,
        flipVertical: false,
        children: chosen,
      },
    ]);
    selectObject(id);
  }

  function ungroupSelected() {
    if (selectedObject?.type !== "group") return;
    const ungrouped = selectedObject.children.map((child, childIndex) => {
      const transformed = transformGroupChild(child, selectedObject);
      delete transformed.groupId;
      if (childIndex === 0 && selectedObject.svgSource) transformed.svgSource = selectedObject.svgSource;
      return transformed;
    });
    const index = objects.findIndex((object) => object.id === selectedObject.id);
    const nextObjects = [...objects.slice(0, index), ...ungrouped, ...objects.slice(index + 1)];
    const snapshot = serializeObjectSnapshot(objects);
    historySelectionSnapshotsRef.current.set(snapshot, [selectedObject.id]);
    saveHistory(snapshot);
    setObjects(nextObjects);
    const ungroupedSelection = resolveSelectableIds(ungrouped.map((object) => object.id), nextObjects);
    setSelectedIds(ungroupedSelection);
    setSelectedId(ungroupedSelection[0] ?? null);
    setGroupEditMode(false);
    setGroupEditGroupId(null);
  }

  function deleteSelectedObjects() {
    if (!selectedIdsRef.current.length) return;
    saveHistory();
    setObjects((current) => sanitizePowerClipObjects(removeObjectsById(current, new Set(selectedIdsRef.current))));
    selectObject(null);
  }

  function addNodeToSelectedPath() {
    if (selectedObject?.shape !== "custom") return;
    const path = selectedObject.paths?.[0];
    if (!path || path.nodes.length < 2) return;
    const segmentIndex = path.closed
      ? selectedNodeIndex ?? 0
      : Math.min(selectedNodeIndex ?? 0, path.nodes.length - 2);
    const nextIndex = (segmentIndex + 1) % path.nodes.length;
    const first = path.nodes[segmentIndex];
    const second = path.nodes[nextIndex];
    const midpoint = {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
      type: "corner",
      in: { x: 0, y: 0 },
      out: { x: 0, y: 0 },
    };
    const nodes = [...path.nodes];
    if (first.out?.x || first.out?.y || second.in?.x || second.in?.y) {
      const start = { x: first.x, y: first.y };
      const control1 = { x: first.x + (first.out?.x ?? 0), y: first.y + (first.out?.y ?? 0) };
      const control2 = { x: second.x + (second.in?.x ?? 0), y: second.y + (second.in?.y ?? 0) };
      const end = { x: second.x, y: second.y };
      const p01 = { x: (start.x + control1.x) / 2, y: (start.y + control1.y) / 2 };
      const p12 = { x: (control1.x + control2.x) / 2, y: (control1.y + control2.y) / 2 };
      const p23 = { x: (control2.x + end.x) / 2, y: (control2.y + end.y) / 2 };
      const p012 = { x: (p01.x + p12.x) / 2, y: (p01.y + p12.y) / 2 };
      const p123 = { x: (p12.x + p23.x) / 2, y: (p12.y + p23.y) / 2 };
      midpoint.x = (p012.x + p123.x) / 2;
      midpoint.y = (p012.y + p123.y) / 2;
      midpoint.in = { x: p012.x - midpoint.x, y: p012.y - midpoint.y };
      midpoint.out = { x: p123.x - midpoint.x, y: p123.y - midpoint.y };
      nodes[segmentIndex] = { ...first, out: { x: p01.x - start.x, y: p01.y - start.y } };
      nodes[nextIndex] = { ...second, in: { x: p23.x - end.x, y: p23.y - end.y } };
    }
    nodes.splice(segmentIndex + 1, 0, midpoint);
    saveHistory();
    updateSelected({ paths: [{ ...path, nodes }] });
    setSelectedNodeIndex(segmentIndex + 1);
    setSelectedNodeIndices([segmentIndex + 1]);
  }

  function removeSelectedNode() {
    const path = selectedObject?.paths?.[0];
    const selected = new Set(selectedNodeIndices.length ? selectedNodeIndices : selectedNodeIndex == null ? [] : [selectedNodeIndex]);
    const minimum = path?.closed ? 3 : 2;
    if (!path || !selected.size || path.nodes.length - selected.size < minimum) return;
    saveHistory();
    updateSelected({ paths: [{ ...path, nodes: path.nodes.filter((_, index) => !selected.has(index)) }] });
    setSelectedNodeIndex(null);
    setSelectedNodeIndices([]);
  }

  function toggleSelectedNodeType() {
    const path = selectedObject?.paths?.[0];
    if (!path || selectedNodeIndex == null) return;
    saveHistory();
    updateSelected({ paths: [{ ...path, nodes: path.nodes.map((node, index) => index === selectedNodeIndex
      ? node.type === "smooth"
        ? { ...node, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } }
        : { ...node, type: "smooth", in: { x: -8, y: 0 }, out: { x: 8, y: 0 } }
      : node) }] });
  }

  function selectAllPathNodes() {
    const nodes = selectedObject?.paths?.[0]?.nodes ?? [];
    const indexes = nodes.map((_, index) => index);
    setSelectedNodeIndices(indexes);
    setSelectedNodeIndex(indexes.at(-1) ?? null);
  }

  function setSelectedNodeType(type) {
    const path = selectedObject?.paths?.[0];
    if (!path || selectedNodeIndex == null) return;
    const selected = new Set(selectedNodeIndices.length ? selectedNodeIndices : [selectedNodeIndex]);
    saveHistory();
    updateSelected({ paths: [{ ...path, nodes: path.nodes.map((node, index) => {
      if (!selected.has(index)) return node;
      if (type === "cusp") return { ...node, type: "corner" };
      const current = Math.hypot(node.out?.x ?? 0, node.out?.y ?? 0) || Math.hypot(node.in?.x ?? 0, node.in?.y ?? 0) || 8;
      const angle = Math.atan2(node.out?.y ?? -(node.in?.y ?? 0), node.out?.x ?? -(node.in?.x ?? 0));
      const out = { x: Math.cos(angle) * current, y: Math.sin(angle) * current };
      const inLength = type === "symmetrical" ? current : Math.hypot(node.in?.x ?? 0, node.in?.y ?? 0) || current;
      const incoming = { x: -Math.cos(angle) * inLength, y: -Math.sin(angle) * inLength };
      return { ...node, type, in: incoming, out };
    }) }] });
  }

  function toggleSelectedNodeCurve() {
    const path = selectedObject?.paths?.[0];
    if (!path || selectedNodeIndex == null) return;
    saveHistory();
    updateSelected({ paths: [{ ...path, nodes: path.nodes.map((node, index) => index === selectedNodeIndex
      ? (node.in?.x || node.in?.y || node.out?.x || node.out?.y)
        ? { ...node, in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, type: "corner" }
        : { ...node, in: { x: -8, y: 0 }, out: { x: 8, y: 0 }, type: "smooth" }
      : node) }] });
  }

  function downloadSelectedVectorSvg() {
    const blendRoot = findBlendRoot(objects, selectedObject?.id);
    const groupChildren = selectedObject?.type === "group"
      ? flattenGroups([selectedObject]).filter((object) => object.type === "shape" && object.shape === "custom")
      : [];
    const exportObjects = blendRoot
      ? blendGroupMembers(objects, blendRoot).map((object) => object.shape === "custom" ? object : convertPrimitiveToCurves(object))
      : selectedObject?.type === "shape" && selectedObject.shape === "custom" ? [selectedObject] : groupChildren;
    if (!exportObjects.length) return;
    const content = exportCustomVectorsSvg(exportObjects, dimensions);
    const url = URL.createObjectURL(new Blob([content], { type: "image/svg+xml;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${String(blendRoot?.id ?? selectedObject.id ?? "qadri-vector").replace(/[^a-zA-Z0-9_-]/g, "-")}.svg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function shapeMarkupRings(object, mapPoint, tolerance) {
    const definition = islamicShapes.find((shape) => shape.id === object.shape);
    const mapRing = (ring) => ring.map(mapPoint);
    const flattenEllipse = (cx, cy, rx, ry) => flattenVectorPath(
      ellipseVectorPath(cx, cy, rx, ry),
      { transformPoint: mapPoint, tolerance },
    );
    if (!definition) {
      if (object.shape === "rectangle") return [mapRing([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }])];
      if (object.shape === "ellipse") return flattenEllipse(50, 50, 49, 49);
      if (object.shape === "polygon") return [mapRing(regularPolygonPoints(object.sides))];
      if (["line", "divider", "circle-outline"].includes(object.shape)) return [];
      if (object.shape === "circle") return flattenEllipse(50, 50, 49, 49);
      return [mapRing([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }])];
    }
    const parsed = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${definition.svg}</svg>`, "image/svg+xml");
    if (parsed.querySelector("parsererror")) throw new Error("The selected preset shape contains invalid SVG markup.");
    const rings = [];
    parsed.querySelectorAll("path,polygon,circle,ellipse,rect").forEach((element) => {
      let ancestor = element;
      while (ancestor && ancestor.tagName.toLowerCase() !== "svg") {
        if (ancestor.getAttribute("fill")?.trim().toLowerCase() === "none") return;
        ancestor = ancestor.parentElement;
      }
      if (element.tagName.toLowerCase() === "path") {
        rings.push(...flattenSvgPath(element.getAttribute("d") ?? "", { transformPoint: mapPoint, tolerance }));
      } else if (element.tagName.toLowerCase() === "polygon") {
        const values = (element.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number);
        if (values.length >= 6 && values.length % 2 === 0 && values.every(Number.isFinite)) {
          rings.push(mapRing(Array.from({ length: values.length / 2 }, (_, index) => ({ x: values[index * 2], y: values[index * 2 + 1] }))));
        }
      } else if (element.tagName.toLowerCase() === "rect") {
        const x = Number(element.getAttribute("x") ?? 0);
        const y = Number(element.getAttribute("y") ?? 0);
        const width = Number(element.getAttribute("width") ?? 0);
        const height = Number(element.getAttribute("height") ?? 0);
        if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) {
          rings.push(mapRing([{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]));
        }
      } else {
        const cx = Number(element.getAttribute("cx") ?? 0);
        const cy = Number(element.getAttribute("cy") ?? 0);
        const rx = Number(element.getAttribute("r") ?? element.getAttribute("rx") ?? 0);
        const ry = Number(element.getAttribute("r") ?? element.getAttribute("ry") ?? rx);
        if ([cx, cy, rx, ry].every(Number.isFinite) && rx > 0 && ry > 0) rings.push(...flattenEllipse(cx, cy, rx, ry));
      }
    });
    return rings;
  }

  function objectLocalToDocumentMatrix(object) {
    const centerX = object.x * dimensions.width / 100;
    const centerY = object.y * dimensions.height / 100;
    const scaleX = (object.width ?? 38) * dimensions.width / 10000 * (object.flipHorizontal ? -1 : 1);
    const scaleY = (object.height ?? 38) * dimensions.height / 10000 * (object.flipVertical ? -1 : 1);
    const rotation = (object.rotation ?? 0) * Math.PI / 180;
    const a = scaleX * Math.cos(rotation);
    const b = scaleX * Math.sin(rotation);
    const c = -scaleY * Math.sin(rotation);
    const d = scaleY * Math.cos(rotation);
    return [a, b, c, d, centerX - 50 * a - 50 * c, centerY - 50 * b - 50 * d];
  }

  function multiplyAffineMatrices(left, right) {
    return [
      left[0] * right[0] + left[2] * right[1],
      left[1] * right[0] + left[3] * right[1],
      left[0] * right[2] + left[2] * right[3],
      left[1] * right[2] + left[3] * right[3],
      left[0] * right[4] + left[2] * right[5] + left[4],
      left[1] * right[4] + left[3] * right[5] + left[5],
    ];
  }

  function presetShapePathData(object) {
    const definition = islamicShapes.find((shape) => shape.id === object.shape);
    if (!definition) return "";
    const parsed = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${definition.svg}</svg>`, "image/svg+xml");
    if (parsed.querySelector("parsererror")) throw new Error("The selected preset shape contains invalid SVG markup.");
    const parts = [];
    parsed.querySelectorAll("path,polygon,circle,ellipse,rect").forEach((element) => {
      let ancestor = element;
      while (ancestor && ancestor.tagName.toLowerCase() !== "svg") {
        if (ancestor.getAttribute("fill")?.trim().toLowerCase() === "none") return;
        ancestor = ancestor.parentElement;
      }
      if (element.tagName.toLowerCase() === "path") {
        parts.push(element.getAttribute("d") ?? "");
      } else if (element.tagName.toLowerCase() === "polygon") {
        const values = (element.getAttribute("points") ?? "").trim().split(/[\s,]+/).map(Number);
        if (values.length >= 6 && values.length % 2 === 0 && values.every(Number.isFinite)) {
          parts.push(`M ${Array.from({ length: values.length / 2 }, (_, index) => `${values[index * 2]} ${values[index * 2 + 1]}`).join(" L ")} Z`);
        }
      } else if (element.tagName.toLowerCase() === "rect") {
        const x = Number(element.getAttribute("x") ?? 0);
        const y = Number(element.getAttribute("y") ?? 0);
        const width = Number(element.getAttribute("width") ?? 0);
        const height = Number(element.getAttribute("height") ?? 0);
        if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) {
          parts.push(`M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`);
        }
      } else {
        const cx = Number(element.getAttribute("cx") ?? 0);
        const cy = Number(element.getAttribute("cy") ?? 0);
        const rx = Number(element.getAttribute("r") ?? element.getAttribute("rx") ?? 0);
        const ry = Number(element.getAttribute("ry") ?? element.getAttribute("r") ?? rx);
        if ([cx, cy, rx, ry].every(Number.isFinite) && rx > 0 && ry > 0) {
          parts.push(pathToSvg(ellipseVectorPath(cx, cy, rx, ry)));
        }
      }
    });
    return parts.filter(Boolean).join(" ");
  }

  function objectSmartFillPaths(object) {
    const geometry = objectPolygonGeometry(object);
    if (!geometry || !geometry.length) return null;
    const paths = [];
    for (const polygon of geometry) {
      for (const ring of polygon) {
        if (!Array.isArray(ring) || ring.length < 3) continue;
        const path = ring.slice(0, -1).map(([x, y]) => ({
          x: (x / dimensions.width) * 100,
          y: (y / dimensions.height) * 100,
        }));
        if (path.length >= 3) paths.push(path);
      }
    }
    return paths.length ? paths : null;
  }

  function objectSmartFillGeometryInPagePercentages(object) {
    if (object.type === "image") return objectSmartFillPaths(object);
    if (object.type !== "shape") return null;
    return objectSmartFillPaths(object);
  }

  function smartFillSourcePaths() {
    const paths = [];
    for (const object of objects) {
      if (object.locked) continue;
      if (object.type === "image") {
        const imagePaths = objectSmartFillPaths(object);
        if (imagePaths) paths.push(...imagePaths);
        continue;
      }
      if (object.type !== "shape") continue;
      const objectPaths = objectSmartFillPaths(object);
      if (objectPaths) paths.push(...objectPaths);
    }
    return paths;
  }

  function pointInRing(point, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i].x;
      const yi = ring[i].y;
      const xj = ring[j].x;
      const yj = ring[j].y;
      const intersects = ((yi > point.y) !== (yj > point.y))
        && (point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi);
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function findSmartFillFace(faces, point) {
    return faces.find((ring) => pointInRing(point, ring)) ?? null;
  }

  function createSmartFillObject(face, options) {
    // `face` is in page percentages (0-100) with no closing duplicate (the
    // half-edge traversal breaks before re-pushing the start vertex). Close the
    // ring here so `geometryToCustomVector`'s `ring.slice(0, -1)` removes the
    // duplicate instead of dropping the last vertex (which would collapse a
    // four-corner face into a triangle with a diagonal closing edge).
    const closedFace = [...face, face[0]];
    const geometry = [[closedFace.map((point) => [
      (point.x / 100) * dimensions.width,
      (point.y / 100) * dimensions.height,
    ])]];
    const created = createVectorFromGeometry(geometry, {
      color: options.fillColor,
      fillEnabled: options.fillEnabled,
      strokeEnabled: options.outlineEnabled,
      strokeColor: options.outlineColor,
      strokeWidth: options.outlineWidth,
      fillOpacity: 100,
      strokeOpacity: 100,
      strokeLineJoin: "sharp",
      opacity: 100,
      canvasWidth: dimensions.width,
      canvasHeight: dimensions.height,
      fillRule: "evenodd",
    });
    created.id = nextObjectId("shape");
    created.smartFill = true;
    return created;
  }

  function computeSmartFillFaces(point) {
    return findSmartFillFace(smartFillFaces, point);
  }

  function performSmartFill(point) {
    const face = computeSmartFillFaces(point);
    if (!face) {
      setVectorMessage("Smart Fill found no enclosed region at that location.");
      return;
    }
    const options = smartFillOptions;
    const created = createSmartFillObject(face, options);
    const next = [...objects, created];
    commitVectorOperation(next, [], [created.id]);
    setVectorMessage("Smart Fill created a new editable vector from the enclosed region. Original objects were left unchanged.");
  }

  function objectCurveBooleanInput(object) {
    if (object.type !== "shape") return null;
    let pathData = "";
    let matrix = objectLocalToDocumentMatrix(object);
    if (object.shape === "custom" && object.svgPathData) {
      pathData = object.svgPathData;
      const [viewX, viewY, viewWidth, viewHeight] = object.svgViewBox ?? [0, 0, 100, 100];
      const svgMatrix = object.svgTransform ?? [1, 0, 0, 1, 0, 0];
      if (![viewX, viewY, viewWidth, viewHeight, ...svgMatrix].every(Number.isFinite)
        || !(viewWidth > 0) || !(viewHeight > 0) || svgMatrix.length !== 6) {
        throw new Error("The imported SVG path has invalid transform or viewBox data.");
      }
      const viewBoxMatrix = [100 / viewWidth, 0, 0, 100 / viewHeight, -100 * viewX / viewWidth, -100 * viewY / viewHeight];
      matrix = multiplyAffineMatrices(matrix, multiplyAffineMatrices(viewBoxMatrix, svgMatrix));
    } else if (object.shape === "custom") {
      pathData = pathToSvg((object.paths ?? []).filter((path) => path.closed && path.nodes.length >= 3));
    } else if (object.shape === "rectangle" || object.shape === "square") {
      pathData = "M 0 0 H 100 V 100 H 0 Z";
    } else if (object.shape === "ellipse" || object.shape === "circle") {
      pathData = pathToSvg(ellipseVectorPath(50, 50, 49, 49));
    } else if (object.shape === "polygon") {
      pathData = pathToSvg([{ closed: true, nodes: regularPolygonPoints(object.sides) }]);
    } else {
      pathData = presetShapePathData(object);
    }
    return pathData.trim()
      ? { pathData, matrix, fillRule: object.fillRule ?? "nonzero" }
      : null;
  }

  function objectPolygonGeometry(object) {
    const isPreset = islamicShapes.some((shape) => shape.id === object.shape);
    if (object.type === "image") {
      const image = canvasRef.current?.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(object.id))}"] .canvas-image`);
      const imageWidth = (object.width ?? 36) * dimensions.width / 100;
      const imageHeight = object.crop && object.naturalWidth && object.naturalHeight
        ? imageWidth / getCroppedImageAspectRatio(object.crop, object.naturalWidth, object.naturalHeight)
        : image?.naturalWidth
          ? imageWidth * image.naturalHeight / image.naturalWidth
        : (object.height ?? 36) * dimensions.height / 100;
      const radians = (object.rotation ?? 0) * Math.PI / 180;
      const centerX = object.x * dimensions.width / 100;
      const centerY = object.y * dimensions.height / 100;
      const points = [
        [-imageWidth / 2, -imageHeight / 2],
        [imageWidth / 2, -imageHeight / 2],
        [imageWidth / 2, imageHeight / 2],
        [-imageWidth / 2, imageHeight / 2],
      ].map(([x, y]) => [
        centerX + x * Math.cos(radians) - y * Math.sin(radians),
        centerY + x * Math.sin(radians) + y * Math.cos(radians),
      ]);
      return [[[...points, points[0]]]];
    }
    if (object.type !== "shape" || (!isPreset && object.shape !== "custom" && ![...primitiveVectorShapes, "circle", "square"].includes(object.shape))) return null;
    const objectMatrix = objectLocalToDocumentMatrix(object);
    const [a, b, c, d, e, f] = objectMatrix;
    const mapLocalToCanvas = (point) => ({ x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f });

    if (object.shape === "custom" && object.svgPathData) {
      const [viewX, viewY, viewWidth, viewHeight] = object.svgViewBox ?? [0, 0, 100, 100];
      const svgMatrix = object.svgTransform ?? [1, 0, 0, 1, 0, 0];
      if (![viewX, viewY, viewWidth, viewHeight, ...svgMatrix].every(Number.isFinite)
        || !(viewWidth > 0) || !(viewHeight > 0) || svgMatrix.length !== 6) {
        throw new Error("The imported SVG path has invalid transform or viewBox data.");
      }
      const viewBoxMatrix = [100 / viewWidth, 0, 0, 100 / viewHeight, -100 * viewX / viewWidth, -100 * viewY / viewHeight];
      const importedMatrix = multiplyAffineMatrices(objectMatrix, multiplyAffineMatrices(viewBoxMatrix, svgMatrix));
      const mapImportedPoint = (point) => ({
        x: importedMatrix[0] * point.x + importedMatrix[2] * point.y + importedMatrix[4],
        y: importedMatrix[1] * point.x + importedMatrix[3] * point.y + importedMatrix[5],
      });
      return ringsToMultiPolygon(flattenSvgPath(object.svgPathData, {
        closeOpen: object.fillEnabled !== false,
        transformPoint: mapImportedPoint,
        tolerance: BOOLEAN_CURVE_TOLERANCE,
      }), object.fillRule ?? "evenodd");
    }

    if (object.shape === "custom") {
      return vectorPathsToMultiPolygon(object.paths ?? [], {
        transformPoint: mapLocalToCanvas,
        tolerance: BOOLEAN_CURVE_TOLERANCE,
        fillRule: object.fillRule ?? "evenodd",
      });
    }

    return ringsToMultiPolygon(
      shapeMarkupRings(object, mapLocalToCanvas, BOOLEAN_CURVE_TOLERANCE),
      object.fillRule ?? "nonzero",
    );
  }

  function objectSupportsBoolean(object) {
    // Cheap structural check used only for render-time enablement. The full
    // polygon geometry is computed by the boolean/contour operations
    // themselves when invoked; deriving it here ran curve flattening plus
    // polygon clipping for every selected object on every render.
    if (!object || object.type !== "shape") return false;
    if (object.shape === "custom") {
      if (object.svgPathData != null) return object.svgPathData.trim().length > 0;
      return (object.paths ?? []).some((path) => path?.closed && Array.isArray(path.nodes) && path.nodes.length >= 3);
    }
    return true;
  }

  function imageMaskFromGeometry(imageObject, geometry) {
    const image = canvasRef.current?.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(imageObject.id))}"] .canvas-image`);
    const width = (imageObject.width ?? 36) * dimensions.width / 100;
    const height = image?.naturalWidth
      ? width * image.naturalHeight / image.naturalWidth
      : (imageObject.height ?? 36) * dimensions.height / 100;
    const radians = -((imageObject.rotation ?? 0) * Math.PI) / 180;
    const centerX = imageObject.x * dimensions.width / 100;
    const centerY = imageObject.y * dimensions.height / 100;
    const contours = geometry.flatMap((polygon) => polygon.map((ring) => ring.slice(0, -1)));
    return {
      paths: contours.map((ring) => ({
        closed: true,
        nodes: ring.map(([x, y]) => {
          const dx = x - centerX;
          const dy = y - centerY;
          const localX = (dx * Math.cos(radians) - dy * Math.sin(radians)) * (imageObject.flipHorizontal ? -1 : 1);
          const localY = (dx * Math.sin(radians) + dy * Math.cos(radians)) * (imageObject.flipVertical ? -1 : 1);
          return {
            x: (localX / width + 0.5) * 100,
            y: (localY / height + 0.5) * 100,
          };
        }),
      })),
    };
  }

  function existingImageMaskGeometry(imageObject) {
    if (!imageObject.alphaMask?.paths?.length) return null;
    const width = (imageObject.width ?? 36) * dimensions.width / 100;
    const image = canvasRef.current?.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(imageObject.id))}"] .canvas-image`);
    const height = image?.naturalWidth
      ? width * image.naturalHeight / image.naturalWidth
      : (imageObject.height ?? 36) * dimensions.height / 100;
    const radians = (imageObject.rotation ?? 0) * Math.PI / 180;
    const centerX = imageObject.x * dimensions.width / 100;
    const centerY = imageObject.y * dimensions.height / 100;
    return imageObject.alphaMask.paths.map((path) => path.nodes.map((node) => {
      const localX = (node.x / 100 - 0.5) * width * (imageObject.flipHorizontal ? -1 : 1);
      const localY = (node.y / 100 - 0.5) * height * (imageObject.flipVertical ? -1 : 1);
      return [
        centerX + localX * Math.cos(radians) - localY * Math.sin(radians),
        centerY + localX * Math.sin(radians) + localY * Math.cos(radians),
      ];
    }).concat(path.closed && path.nodes.length ? [[
      centerX + ((path.nodes[0].x / 100 - 0.5) * width * (imageObject.flipHorizontal ? -1 : 1)) * Math.cos(radians)
        - ((path.nodes[0].y / 100 - 0.5) * height * (imageObject.flipVertical ? -1 : 1)) * Math.sin(radians),
      centerY + ((path.nodes[0].x / 100 - 0.5) * width * (imageObject.flipHorizontal ? -1 : 1)) * Math.sin(radians)
        + ((path.nodes[0].y / 100 - 0.5) * height * (imageObject.flipVertical ? -1 : 1)) * Math.cos(radians),
    ]] : []));
  }

  function performImageBoolean(operation, chosen, keepCutter) {
    if (operation === "union") {
      if (chosen.some((object) => object.type !== "image")) {
        setVectorMessage("Image Weld supports images only. Select images without vector shapes.");
        return;
      }
      const loaded = chosen.map((object) => ({
        object,
        image: canvasRef.current?.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(object.id))}"] .canvas-image`),
      }));
      if (loaded.some(({ image }) => !image?.naturalWidth)) {
        setVectorMessage("Wait for all selected images to finish loading before using Image Weld.");
        return;
      }
      const records = loaded.map(({ object, image }) => {
        const width = (object.width ?? 36) * dimensions.width / 100;
        const height = width * image.naturalHeight / image.naturalWidth;
        const radians = (object.rotation ?? 0) * Math.PI / 180;
        const centerX = object.x * dimensions.width / 100;
        const centerY = object.y * dimensions.height / 100;
        const halfWidth = (Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))) / 2;
        const halfHeight = (Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians))) / 2;
        return { object, image, width, height, radians, centerX, centerY, left: centerX - halfWidth, right: centerX + halfWidth, top: centerY - halfHeight, bottom: centerY + halfHeight };
      });
      const minX = Math.min(...records.map((item) => item.left));
      const maxX = Math.max(...records.map((item) => item.right));
      const minY = Math.min(...records.map((item) => item.top));
      const maxY = Math.max(...records.map((item) => item.bottom));
      if (!(maxX > minX) || !(maxY > minY)) {
        setVectorMessage("The selected images do not overlap the canvas, so there is no visible Image Weld result.");
        return;
      }
      const combined = document.createElement("canvas");
      combined.width = Math.ceil(maxX - minX);
      combined.height = Math.ceil(maxY - minY);
      const combinedContext = combined.getContext("2d");
      try {
        records.forEach(({ object, image, width, height, radians, centerX, centerY }) => {
          const imageLayer = document.createElement("canvas");
          imageLayer.width = Math.max(1, Math.ceil(width));
          imageLayer.height = Math.max(1, Math.ceil(height));
          const imageContext = imageLayer.getContext("2d");
          imageContext.globalAlpha = (object.opacity ?? 100) / 100;
          imageContext.drawImage(image, 0, 0, imageLayer.width, imageLayer.height);
          if (object.alphaMask?.paths?.length) {
            imageContext.globalCompositeOperation = "destination-in";
            imageContext.scale(imageLayer.width / 100, imageLayer.height / 100);
            imageContext.fill(new Path2D(pathToSvg(object.alphaMask.paths)), "evenodd");
            imageContext.setTransform(1, 0, 0, 1, 0, 0);
          }
          const imageMasks = [...(object.transparencyMasks ?? []), ...(object.transparencyMask ? [object.transparencyMask] : [])];
          imageMasks.forEach((mask) => {
            const normalized = normalizeTransparencyMask(mask);
            const vectors = {
              "top-bottom": [0.5, 0, 0.5, 1],
              "bottom-top": [0.5, 1, 0.5, 0],
              "left-right": [0, 0.5, 1, 0.5],
              "right-left": [1, 0.5, 0, 0.5],
              "top-left-bottom-right": [0, 0, 1, 1],
              "bottom-right-top-left": [1, 1, 0, 0],
              "top-right-bottom-left": [1, 0, 0, 1],
              "bottom-left-top-right": [0, 1, 1, 0],
            };
            const [x1, y1, x2, y2] = vectors[normalized.direction] ?? vectors["left-right"];
            let gradient;
            if (normalized.type === "radial") {
              const centerX = imageLayer.width * normalized.centerX / 100;
              const centerY = imageLayer.height * normalized.centerY / 100;
              imageContext.save();
              imageContext.translate(centerX, centerY);
              imageContext.scale(1, imageLayer.height / imageLayer.width);
              gradient = imageContext.createRadialGradient(0, 0, 0, 0, 0, imageLayer.width * normalized.radius / 100);
              imageContext.restore();
            } else {
              gradient = imageContext.createLinearGradient(x1 * imageLayer.width, y1 * imageLayer.height, x2 * imageLayer.width, y2 * imageLayer.height);
            }
            normalized.stops.forEach((stop, index) => {
              if (normalized.hard && index > 0) gradient.addColorStop(Math.max(0, stop.offset - 0.1) / 100, `rgba(255,255,255,${normalized.stops[index - 1].opacity / 100})`);
              gradient.addColorStop(stop.offset / 100, `rgba(255,255,255,${stop.opacity / 100})`);
            });
            imageContext.globalCompositeOperation = "destination-in";
            imageContext.fillStyle = gradient;
            imageContext.fillRect(0, 0, imageLayer.width, imageLayer.height);
          });
          combinedContext.save();
          combinedContext.translate(centerX - minX, centerY - minY);
          combinedContext.rotate(radians);
          combinedContext.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
          combinedContext.drawImage(imageLayer, -width / 2, -height / 2, width, height);
          combinedContext.restore();
        });
        const id = nextObjectId("image-weld");
        const result = {
          ...records.at(-1).object,
          id,
          src: combined.toDataURL("image/png"),
          x: ((minX + maxX) / 2) / dimensions.width * 100,
          y: ((minY + maxY) / 2) / dimensions.height * 100,
          width: (combined.width / dimensions.width) * 100,
  rotation: 0,
  pivotX: 50,
  pivotY: 50,
  skewX: 0,
  skewY: 0,
          flipHorizontal: false,
          flipVertical: false,
          opacity: 100,
          alphaMask: undefined,
          transparencyMask: undefined,
        };
        const removeIds = new Set(chosen.map((object) => object.id));
        const firstIndex = Math.min(...objects.map((object, index) => removeIds.has(object.id) ? index : Infinity));
        saveHistory();
        const next = objects.filter((object) => !removeIds.has(object.id));
        next.splice(Math.min(firstIndex, next.length), 0, result);
        setObjects(next);
        selectObject(id);
        setVectorMessage("Image Weld created a combined PNG image with transparency.");
      } catch (error) {
        setVectorMessage(`Image Weld could not composite these images: ${error.message || "the image data is not accessible"}`);
      }
      return;
    }
    const ordered = [...chosen].sort((a, b) => objects.indexOf(a) - objects.indexOf(b));
    if (operation === "difference" && !trimTopIsCutter) ordered.reverse();
    const target = ordered[0];
    if (target.type !== "image") {
      setVectorMessage("Image Trim/Intersect needs the target image first. Select its layer with the cutter, then choose which layer is the target.");
      return;
    }
    const cutters = ordered.slice(1);
    if (!cutters.length || cutters.some((object) => !objectPolygonGeometry(object)?.length)) {
      setVectorMessage("Choose an image and at least one closed image or vector-shape cutter.");
      return;
    }
    const targetGeometry = objectPolygonGeometry(target);
    if (!targetGeometry) {
      setVectorMessage("The target image must finish loading before it can be masked.");
      return;
    }
    let baseGeometry = targetGeometry;
    if (target.alphaMask?.paths?.length) {
      try {
        baseGeometry = applyBooleanGeometry("intersection", [targetGeometry, ringsToMultiPolygon(
          existingImageMaskGeometry(target).map((ring) => ring.map(([x, y]) => ({ x, y }))),
        )]);
      } catch {
        setVectorMessage("The target image already has a mask that could not be read; its source was left unchanged.");
        return;
      }
    }
    let maskedGeometry;
    try {
      maskedGeometry = applyBooleanGeometry(operation, [baseGeometry, ...cutters.map((object) => objectPolygonGeometry(object))]);
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    const mask = imageMaskFromGeometry(target, maskedGeometry);
    const id = nextObjectId("image-mask");
    const maskedImage = { ...target, id, alphaMask: mask };
    const removeIds = new Set(keepCutter && operation === "difference"
      ? ordered.slice(0, -1).map((object) => object.id)
      : ordered.map((object) => object.id));
    const firstIndex = Math.min(...objects.map((object, index) => removeIds.has(object.id) ? index : Infinity));
    saveHistory();
    const next = objects.filter((object) => !removeIds.has(object.id));
    next.splice(Math.min(firstIndex, next.length), 0, maskedImage);
    setObjects(next);
    selectObject(id);
    setVectorMessage(operation === "difference"
      ? `Image Trim applied as an editable alpha mask${keepCutter ? "; the top cutter was kept." : "."}`
      : "Image Intersect applied as an editable alpha mask.");
  }

  async function performBoolean(operation, keepCutter = false, cutterOrder = null) {
    const chosen = objects.filter((object) => selectedIds.includes(object.id));
    if (chosen.length !== selectedIds.length || chosen.length < 2) {
      setVectorMessage("Select two or more closed vector shapes, or an image and closed shape/image cutters.");
      return;
    }
    if (chosen.some((object) => object.type === "image")) {
      if (operation === "combine") {
        setVectorMessage("Combine keeps separate vector contours. Choose closed vector shapes only; use Weld for raster images.");
        return;
      }
      performImageBoolean(operation, chosen, keepCutter);
      return;
    }
    if (chosen.some((object) => object.type !== "shape")) {
      setVectorMessage("Text and grouped objects are not Boolean inputs. Choose vector shapes or an image with cutters.");
      return;
    }
    let geometries;
    try {
      geometries = chosen.map((object) => objectPolygonGeometry(object));
    } catch (error) {
      setVectorMessage(`Vector path could not be read: ${error.message || "invalid SVG geometry"}`);
      return;
    }
    if (geometries.some((geometry) => !geometry?.length)) {
      setVectorMessage("This selection includes an open path or unsupported shape. Choose closed vector shapes only.");
      return;
    }
    const ordered = [...chosen].sort((a, b) => objects.indexOf(a) - objects.indexOf(b));
    if (operation === "difference" && (cutterOrder === "back" || (!cutterOrder && !trimTopIsCutter))) ordered.reverse();
    const geometryByObject = new Map(chosen.map((object, index) => [object, geometries[index]]));
    const orderedGeometries = operation === "difference"
      ? ordered.map((object) => geometryByObject.get(object))
      : geometries;
    const styleSource = operation === "difference" ? ordered[0] : ordered.at(-1);
    let result;
    try {
      const style = selectedShapeStyle(styleSource);
      result = operation === "combine"
        ? createCompoundVector(orderedGeometries, style)
        : operation === "union"
          ? await createCurveBooleanVector(ordered.map(objectCurveBooleanInput), style)
          : createBooleanVector(operation, orderedGeometries, style);
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    const id = nextObjectId("boolean");
    result.id = id;
    if (operation === "intersection") {
      commitVectorOperation([...objects, result], chosen.map((object) => object.id), [id]);
      setVectorMessage("Intersect created a separate editable vector; both source shapes were preserved.");
      return;
    }
    const trimTarget = ordered[0];
    const cutters = ordered.slice(1);
    const removeIds = new Set(keepCutter && operation === "difference"
      ? [trimTarget.id]
      : ordered.map((object) => object.id));
    const firstIndex = Math.min(...objects.map((object, index) => removeIds.has(object.id) ? index : Infinity));
    const next = objects.filter((object) => !removeIds.has(object.id));
    next.splice(Math.min(firstIndex, next.length), 0, result);
    commitVectorOperation(next, chosen.map((object) => object.id), [id]);
    setVectorMessage(operation === "difference" && keepCutter
      ? `Trim completed; ${cutters.length} cutter${cutters.length === 1 ? "" : "s"} kept.`
      : operation === "combine"
        ? "Combine completed; editable vector contours retained."
        : "Boolean vector operation completed.");
  }

  function commitVectorOperation(next, previousSelection, nextSelection) {
    const before = serializeObjectSnapshot(objects);
    saveHistory(before);
    historySelectionSnapshotsRef.current.set(before, previousSelection);
    historySelectionSnapshotsRef.current.set(serializeObjectSnapshot(next), nextSelection);
    while (historySelectionSnapshotsRef.current.size > 100) {
      historySelectionSnapshotsRef.current.delete(historySelectionSnapshotsRef.current.keys().next().value);
    }
    setRedoStack([]);
    setObjects(next);
    const resolvedNextSelection = resolveSelectableIds(nextSelection, next);
    setSelectedIds(resolvedNextSelection);
    setSelectedId(resolvedNextSelection.at(-1) ?? null); if (window.matchMedia(COMPACT_EDITOR_QUERY).matches) { if (resolvedNextSelection.length) { setMobilePropertiesOpen(true); const last = findObject(next, resolvedNextSelection.at(-1)); const lastType = last?.type === "image" ? "image" : last?.type === "text" ? "text" : "properties"; setDockerTab(lastType); window.setTimeout(() => { const targetName = lastType === "text" ? "Text" : lastType === "image" ? "Image" : "Shape"; const groups = [...document.querySelectorAll(".properties-panel > .text-section")]; const target = groups.find((group) => group.querySelector("summary")?.textContent.trim() === targetName); groups.forEach((group) => { group.open = group === target; }); }, 0); } else { setMobilePropertiesOpen(false); } }
  }

  function breakApartSelectedVector() {
    const selected = objects.filter((object) => selectedIds.includes(object.id));
    if (selected.length !== 1 || selected[0].type !== "shape" || selected[0].shape !== "custom") {
      setVectorMessage("Select one compound custom vector to Break Apart.");
      return;
    }
    const source = selected[0];
    let parts;
    try {
      parts = breakApartVector(objectPolygonGeometry(source), {
        color: source.color,
        strokeEnabled: source.strokeEnabled,
        strokeColor: source.strokeColor,
        strokeWidth: source.strokeWidth,
        strokeLineJoin: source.strokeLineJoin,
        opacity: source.opacity,
        canvasWidth: dimensions.width,
        canvasHeight: dimensions.height,
      });
    } catch (error) {
      setVectorMessage(error.message);
      return;
    }
    const sourceIndex = objects.findIndex((object) => object.id === source.id);
    const created = parts.map((part) => ({ ...source, ...part, id: nextObjectId("part"), flipHorizontal: false, flipVertical: false, rotation: 0 }));
    const next = [...objects];
    next.splice(sourceIndex, 1, ...created);
    commitVectorOperation(next, [source.id], created.map((part) => part.id));
    setVectorMessage(`Break Apart created ${created.length} editable vector components.`);
  }

  function breakApartSelectedOrBlend() {
    const hasBlendRoot = selectedIds.some((id) => Boolean(findBlendRoot(objects, id)));
    if (hasBlendRoot) {
      breakApartBlend();
      return;
    }
    breakApartSelectedVector();
  }

  function breakApartSelected() {
    const selected = objects.filter((object) => selectedIds.includes(object.id));
    if (selected.length === 1 && selected[0].type === "text" && !selected[0].locked) {
      void breakApartText(selected[0]);
      return;
    }
    if (selectedIds.some((id) => Boolean(findContourRoot(objects, id)))) {
      breakApartContour();
      return;
    }
    if (selectedIds.some((id) => Boolean(findBlendRoot(objects, id)))) {
      breakApartBlend();
      return;
    }
    breakApartSelectedVector();
  }

  function toggleSelectedLocked() {
    if (!selectedIds.length) return;
    const targets = selectedIds.map((id) => findObject(objects, id)).filter(Boolean);
    const nextLocked = targets.some((object) => !object.locked);
    saveHistory();
    const apply = (items) => items.map((object) => {
      if (selectedIds.includes(object.id)) return { ...object, locked: nextLocked };
      if (object.type === "group") return { ...object, children: apply(object.children ?? []) };
      return object;
    });
    setObjects((current) => apply(current));
  }

  function getCanvasPoint(event) {
    const bounds = canvasRef.current.getBoundingClientRect();
    const point = clientPointToPagePercent(event.clientX, event.clientY, bounds);
    if (point) lastWorkspacePointRef.current = point;
    return point;
  }

  function guidelinePositionAt(axis, clientX, clientY) {
    const bounds = canvasRef.current?.getBoundingClientRect();
    const point = clientPointToPagePercent(clientX, clientY, bounds);
    if (!point) return null;
    const coordinate = axis === "horizontal"
      ? point.y * dimensions.height / 100
      : point.x * dimensions.width / 100;
    return clampGuidelinePosition(coordinate, axis === "horizontal" ? dimensions.height : dimensions.width);
  }

  function setGuidelinePreview(axis, id, clientX, clientY) {
    const position = guidelinePositionAt(axis, clientX, clientY);
    if (position == null) return null;
    const next = { id, axis, position };
    setPreviewGuideline(next);
    return next;
  }

  function clearObjectSelectionForGuideline() {
    setSelectedId(null);
    setSelectedIds([]);
  }

  function commitNewGuideline(axis, position, id = nextObjectId("guide")) {
    const guideline = { id, axis, position };
    saveHistory(JSON.stringify(guidelines), "guidelines");
    setGuidelines((current) => [...current, guideline]);
    setSelectedGuidelineId(id);
    setGuidePlacementAxis(null);
    setPreviewGuideline(null);
    clearObjectSelectionForGuideline();
  }

  function addGuidelineAtPoint(axis, point) {
    const position = clampGuidelinePosition(
      (axis === "horizontal" ? point.y * dimensions.height : point.x * dimensions.width) / 100,
      axis === "horizontal" ? dimensions.height : dimensions.width,
    );
    if (position != null) commitNewGuideline(axis, position);
  }

  function placeGuidelineFromViewMenu(axis) {
    setActiveTool("select");
    setGuidePlacementAxis(axis);
    setPreviewGuideline(null);
  }

  function deleteSelectedGuideline() {
    if (!selectedGuidelineId) return;
    saveHistory(JSON.stringify(guidelines), "guidelines");
    setGuidelines((current) => current.filter((guide) => guide.id !== selectedGuidelineId));
    setSelectedGuidelineId(null);
  }

  function clearGuidelines() {
    if (!guidelines.length) return;
    saveHistory(JSON.stringify(guidelines), "guidelines");
    setGuidelines([]);
    setSelectedGuidelineId(null);
    setPreviewGuideline(null);
  }

  function centerSelectedGuideline() {
    const selectedGuide = guidelines.find((guide) => guide.id === selectedGuidelineId);
    if (!selectedGuide) return;
    const pageLength = selectedGuide.axis === "horizontal" ? dimensions.height : dimensions.width;
    const position = pageLength / 2;
    if (Math.abs(selectedGuide.position - position) < 0.01) return;
    saveHistory(JSON.stringify(guidelines), "guidelines");
    setGuidelines((current) => current.map((guide) => guide.id === selectedGuide.id
      ? { ...guide, position }
      : guide));
  }

  function beginGuidelineDrag(guide, event, source = "existing") {
    if (event.button !== 0 || guidelineDragRef.current) return;
    // Shape-drawing tools take precedence over guideline dragging so a draw
    // starting within the guideline hit area can snap its start edge to it.
    if (source === "existing" && ["rectangle", "ellipse", "polygon", "knife"].includes(activeTool)) return;
    event.preventDefault();
    event.stopPropagation();
    const id = guide?.id ?? nextObjectId("guide");
    const position = guidelinePositionAt(guide.axis, event.clientX, event.clientY);
    if (position == null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    guidelineDragRef.current = {
      pointerId: event.pointerId,
      axis: guide.axis,
      id,
      source,
      startPosition: guide?.position ?? position,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
    setSelectedGuidelineId(guide?.id ?? null);
    setSelectedIds([]);
    setSelectedId(null);
    setGuidelinePreview(guide.axis, id, event.clientX, event.clientY);
  }

  function moveGuidelineDrag(event) {
    const drag = guidelineDragRef.current;
    if (drag?.pointerId === event.pointerId) {
      setGuidelinePreview(drag.axis, drag.id, event.clientX, event.clientY);
      return;
    }
    if (!event.buttons && ["rectangle", "ellipse", "polygon"].includes(activeTool)) {
      const point = getCanvasPoint(event);
      if (point) runSnap([point], new Set(), { includeGrid: true });
    }
  }

  function endGuidelineDrag(event) {
    const drag = guidelineDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    guidelineDragRef.current = null;
    const movedDistance = drag.axis === "horizontal"
      ? Math.abs(event.clientY - drag.startClientY)
      : Math.abs(event.clientX - drag.startClientX);
    const nextPosition = guidelinePositionAt(drag.axis, event.clientX, event.clientY);
    setPreviewGuideline(null);
    if (movedDistance < 4 || nextPosition == null) return;
    if (drag.source === "ruler") {
      commitNewGuideline(drag.axis, nextPosition, drag.id);
      return;
    }
    if (Math.abs(nextPosition - drag.startPosition) < 0.01) return;
    saveHistory(JSON.stringify(guidelines), "guidelines");
    setGuidelines((current) => current.map((guide) => guide.id === drag.id
      ? { ...guide, position: nextPosition }
      : guide));
    setSelectedGuidelineId(drag.id);
  }

  function cancelGuidelineDrag(event) {
    if (guidelineDragRef.current?.pointerId !== event.pointerId) return;
    guidelineDragRef.current = null;
    setPreviewGuideline(null);
  }

  function beginRulerPointer(axis, event) {
    beginGuidelineDrag({ axis }, event, "ruler");
  }

  function performEyedropperSample(event) {
    const canvas = canvasRef.current;
    const bounds = canvas?.getBoundingClientRect();
    const workspaceBounds = canvasWrapRef.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height || !workspaceBounds
      || event.clientX < workspaceBounds.left || event.clientX >= workspaceBounds.right
      || event.clientY < workspaceBounds.top || event.clientY >= workspaceBounds.bottom) return;
    const mode = activeTool;
    const pointerX = event.clientX;
    const pointerY = event.clientY;
    const onPage = pointerX >= bounds.left && pointerX < bounds.right && pointerY >= bounds.top && pointerY < bounds.bottom;
    const isShiftSample = event.shiftKey && eyedropperMode === "apply";
    const pointerPage = clientPointToPagePercent(pointerX, pointerY, bounds);
    const sourceHit = pointerPage ? findEyedropperObjectAtPoint(pointerPage, pointerX, pointerY, bounds, "sample") : null;
    const source = sourceHit?.object ?? null;

    if (eyedropperMode === "sample" || isShiftSample) {
      if (mode === "gradientEyedropper" && source && (source.type === "text" || source.type === "shape") && source.fillMode === "gradient") {
        setEyedropperSampledGradient({
          gradientColor1: source.gradientColor1 ?? source.color ?? "#000000",
          gradientColor2: source.gradientColor2 ?? source.color ?? "#000000",
          gradientColor3: source.gradientColor3,
          gradientColor3Enabled: Boolean(source.gradientColor3Enabled),
          gradientAngle: source.gradientAngle ?? 0,
          gradientType: source.gradientType ?? "linear",
          gradientStops: source.gradientStops,
        });
        setEyedropperSampledColor(source.gradientColor1 ?? source.color ?? "#000000");
        setEyedropperMode("apply");
        return;
      }
      if (!onPage) {
        if (!source) return;
        const sampledPaint = sampleEyedropperObject(source, event);
        if (!sampledPaint) return;
        setEyedropperSampledColor(sampledPaint.color);
        setEyedropperSampledGradient(null);
        setEyedropperMode("apply");
        return;
      }
      downloadPoster("png", { mode: "poster", color: "#ffffff", scope: "page" }, (rendered) => {
        try {
          const pixel = rendered.getContext("2d", { willReadFrequently: true }).getImageData(
            Math.min(rendered.width - 1, Math.max(0, Math.floor((pointerX - bounds.left) / bounds.width * rendered.width))),
            Math.min(rendered.height - 1, Math.max(0, Math.floor((pointerY - bounds.top) / bounds.height * rendered.height))), 1, 1,
          ).data;
          if (pixel[3] === 0) return;
          const hex = `#${[pixel[0], pixel[1], pixel[2]].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
          setEyedropperSampledColor(hex);
          setEyedropperSampledGradient(null);
          setEyedropperMode("apply");
        } catch (error) {
          window.alert(`Color sampling failed: ${error.message || "The rendered page is not readable."}`);
        }
      }, (error) => window.alert(error.message), true);
      return;
    }

    if (eyedropperMode === "apply" && source) {
      // The apply target follows the click location (over the visible stroke ->
      // outline, inside -> fill) rather than the palette Fill/Outline toggle, so
      // a single sample can be applied to either region by clicking it directly.
      const target = sourceHit?.target ?? null;
      if (!target) return;
      if (mode === "gradientEyedropper" && eyedropperSampledGradient && target === "fill" && (source.type === "text" || source.type === "shape")) {
        applyGradientToObjectById(source.id, eyedropperSampledGradient);
      } else {
        const color = eyedropperSampledColor ?? "#000000";
        applyColorToObjectById(source.id, color, target);
      }
    }
  }

  function applyGradientToObjectById(id, gradient) {
    const current = objectsRef.current;
    const target = findFlattenedObject(current, id);
    if (!target) return;
    saveHistory(serializeObjectSnapshot(current));
    setObjects((latest) => updateObjectById(latest, id, { ...gradient, fillMode: "gradient", fillEnabled: true }));
  }

  function sampleEyedropperObject(object, event) {
    const requested = findEyedropperObjectAtPoint(
      clientPointToPagePercent(event.clientX, event.clientY, canvasRef.current?.getBoundingClientRect()),
      event.clientX,
      event.clientY,
      canvasRef.current?.getBoundingClientRect(),
      "sample",
    );
    if (!requested) return null;
    const { target } = requested;
    if (target === "outline") return { color: object.type === "image" ? object.imageOutlineColor : object.strokeColor };
    if (object.fillMode === "gradient") {
      const handles = interactiveFillHandlesFor(object);
      const offset = interactiveFillOffsetFromPoint(event, object, handles);
      if (offset != null) {
        const sampled = interpolateStopColor(getObjectGradientStops(object), offset);
        return { color: typeof sampled === "string" ? sampled : sampled.color };
      }
      return { color: object.gradientColor1 ?? object.color ?? "#000000" };
    }
    return { color: object.type === "image" ? "#ffffff" : object.color ?? "#000000" };
  }

  function findEyedropperObjectAtPoint(pagePoint, pointerX, pointerY, bounds, requestedTarget) {
    const point = { x: pagePoint.x * dimensions.width / 100, y: pagePoint.y * dimensions.height / 100 };
    const scaleX = bounds.width / dimensions.width;
    const scaleY = bounds.height / dimensions.height;
    const distanceToSegment = (a, b) => {
      const ax = bounds.left + a[0] * scaleX;
      const ay = bounds.top + a[1] * scaleY;
      const bx = bounds.left + b[0] * scaleX;
      const by = bounds.top + b[1] * scaleY;
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, ((pointerX - ax) * dx + (pointerY - ay) * dy) / lengthSquared)) : 0;
      return Math.hypot(pointerX - ax - t * dx, pointerY - ay - t * dy);
    };
    const pointInPolygon = (ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > point.y) !== (yj > point.y) && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    const candidates = renderableObjects;
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const object = candidates[index];
      if (object.locked || !["shape", "text", "image"].includes(object.type)) continue;
      let polygons = [];
      try { polygons = objectPolygonGeometry(object) ?? []; } catch { /* malformed or unavailable geometry is skipped */ }
      let inside = false;
      let edgeDistance = Infinity;
      for (const polygon of polygons) {
        let polygonInside = false;
        for (const ring of polygon) {
          if (ring.length < 2) continue;
          if (pointInPolygon(ring)) polygonInside = !polygonInside;
          for (let i = 1; i < ring.length; i += 1) edgeDistance = Math.min(edgeDistance, distanceToSegment(ring[i - 1], ring[i]));
          if (ring.length > 2) edgeDistance = Math.min(edgeDistance, distanceToSegment(ring.at(-1), ring[0]));
        }
        inside ||= polygonInside;
      }
      if (object.type === "text" && !polygons.length) {
        const left = (object.x - (object.width ?? 38) / 2) * dimensions.width / 100;
        const top = (object.y - (object.height ?? 12) / 2) * dimensions.height / 100;
        inside = point.x >= left && point.x <= left + (object.width ?? 38) * dimensions.width / 100
          && point.y >= top && point.y <= top + (object.height ?? 12) * dimensions.height / 100;
      }
      if (!inside && !Number.isFinite(edgeDistance)) continue;
      const strokeEnabled = object.type === "image" ? object.imageOutlineEnabled : object.strokeEnabled;
      const strokeWidth = Math.max(0, Number(object.type === "image" ? object.imageOutlineWidth ?? 2 : object.strokeWidth ?? 2));
      const nativeStrokeHit = strokeEnabled && thisPointHitsRenderedSvgStroke(object, pointerX, pointerY);
      const screenHalfWidth = object.type === "image"
        ? strokeWidth * Math.min(scaleX, scaleY) / 2
        : strokeWidth / 2;
      const geometricStrokeHit = strokeEnabled && strokeWidth > 0 && edgeDistance <= screenHalfWidth + 2;
      const missingOutlineEdgeHit = requestedTarget === "outline" && (!strokeEnabled || strokeWidth <= 0)
        && edgeDistance <= 4;
      const strokeHit = nativeStrokeHit || geometricStrokeHit || missingOutlineEdgeHit;
      const fillEnabled = object.type === "image" || object.type === "text" || object.fillEnabled !== false;
      if ((requestedTarget === "outline" || requestedTarget === "sample") && strokeHit) return { object, target: "outline" };
      if (requestedTarget === "fill" && inside && object.type !== "image" && !strokeHit) return { object, target: "fill" };
      if (requestedTarget === "sample" && inside && fillEnabled) return { object, target: "fill" };
      // The topmost visible object owns the pointer even when its clicked
      // region does not match the active Fill/Outline target.
      if (inside || strokeHit) return { object, target: null };
    }
    return null;
  }

  function thisPointHitsRenderedSvgStroke(object, clientX, clientY) {
    const wrapper = canvasRef.current?.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(object.id))}"]`);
    if (!wrapper) return false;
    const elements = wrapper.querySelectorAll(".canvas-vector-shape path, .canvas-vector-shape rect, .canvas-vector-shape ellipse, .canvas-vector-shape polygon, .canvas-vector-shape line, .canvas-vector-shape polyline");
    for (const element of elements) {
      const style = window.getComputedStyle(element);
      if (style.stroke === "none" || style.strokeOpacity === "0" || Number(style.strokeWidth) <= 0) continue;
      if (typeof element.isPointInStroke !== "function" || typeof element.getScreenCTM !== "function") continue;
      try {
        const matrix = element.getScreenCTM();
        if (!matrix) continue;
        const screenPoint = element.ownerSVGElement.createSVGPoint();
        screenPoint.x = clientX;
        screenPoint.y = clientY;
        if (element.isPointInStroke(screenPoint.matrixTransform(matrix.inverse()))) return true;
      } catch {
        // Fall back to flattened document-space distance when an SVG transform is unavailable.
      }
    }
    return false;
  }

  function applyColorToObjectById(id, color, target) {
    const current = objectsRef.current;
    const source = findFlattenedObject(current, id);
    if (!source) return;
    const updated = applyColorUpdate(source, color, target);
    if (updated === source) return;
    const updates = Object.fromEntries(Object.entries(updated).filter(([key, value]) => value !== source[key]));
    if (!Object.keys(updates).length) return;
    saveHistory(serializeObjectSnapshot(current));
    setObjects((latest) => updateObjectById(latest, id, updates));
  }

  function applyColorUpdate(item, color, target) {
    if (target === "fill" && item.type === "shape") {
      return { ...item, color, fillEnabled: true, fillMode: "solid" };
    } else if (target === "fill" && item.type === "text") {
      return { ...item, color, fillMode: "solid", fillOpacity: 100 };
    } else if (target === "outline" && item.type === "image") {
      return { ...item, imageOutlineColor: color, imageOutlineEnabled: true };
    } else if (target === "outline" && (item.type === "shape" || item.type === "text")) {
      return { ...item, strokeColor: color, strokeEnabled: true };
    }
    return item;
  }

  function handleWorkspacePointerDownCapture(event) {
    if (activeTool === "eyedropper" || activeTool === "gradientEyedropper") {
      if (event.button === 0 || event.pointerType === "touch") {
        event.preventDefault();
        event.stopPropagation();
        performEyedropperSample(event);
      }
      return;
    }
    if (guidePlacementAxis && !event.target.closest(".workspace-ruler")) {
      if (event.button !== 0 && event.pointerType !== "touch") return;
      event.preventDefault();
      event.stopPropagation();
      const point = getCanvasPoint(event);
      if (point) addGuidelineAtPoint(guidePlacementAxis, point);
      setGuidePlacementAxis(null);
      return;
    }
    if (["rectangle", "ellipse", "polygon"].includes(activeTool)
      && !event.target.closest(".poster-canvas")) {
      event.stopPropagation();
      beginCanvasPointer(event, true);
      return;
    }
    if (activeTool === "interactiveFill") {
      if (event.target.closest?.(".interactive-fill-overlay")) return;
      if (event.target.closest?.(".canvas-control-object")) {
        event.stopPropagation();
        beginCanvasPointer(event, true);
        return;
      }
    }
    beginCanvasPointer(event);
  }

  function beginCanvasPointer(event, fromPasteboard = false) {
    movedDuringDragRef.current = false;
    if (powerClipPlacementImageId && (event.button === 0 || event.pointerType === "touch")) {
      if (!event.target.closest?.(".canvas-control-object")) {
        cancelPowerClipPlacement();
        return;
      }
      return;
    }
    if (powerClipEditContainerId) {
      const editTargetId = event.target.closest?.(".canvas-control-object")?.dataset?.objectId;
      const editContainer = findFlattenedObject(objects, powerClipEditContainerId);
      if (editTargetId !== powerClipEditContainerId && editTargetId !== editContainer?.powerClipImageId) exitPowerClipEdit();
    }
    setObjectContextMenu(null);
    // Guideline hit areas normally yield to guideline dragging (handled at the
    // target), but shape-drawing tools may start a draw (and snap) from there.
    const shapeDrawTool = ["rectangle", "ellipse", "polygon", "knife"].includes(activeTool);
    if (event.target.closest(".workspace-ruler")) return;
    if (!shapeDrawTool && event.target.closest(".workspace-guideline-hit-area")) return;
    if (event.pointerType === "touch") {
      if (event.currentTarget === canvasRef.current) return;
      const points = canvasPointersRef.current;
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (points.size === 2 && activeTool === "select") {
        event.preventDefault();
        event.stopPropagation();
        dragRef.current = null;
        const [first, second] = [...points.values()];
        const bounds = canvasWrapRef.current?.getBoundingClientRect();
        pinchRef.current = {
          distance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
          zoom: canvasZoom,
          offset: canvasViewOffset,
          center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
          bounds,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
    } else if (event.currentTarget === canvasWrapRef.current && !fromPasteboard) {
      return;
    }
    if (event.button !== 0 || (activeTool !== "smartFill" && event.target.closest(".resize-handle, .vector-node-overlay, .group-selection-outline"))) return;
    if (activeTool === "zoom") return;
    event.preventDefault();
    if (activeTool === "pan") {
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = { type: "view-pan", pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, offset: canvasViewOffset };
      return;
    }
    const point = getCanvasPoint(event);
    if (!point) return;
    // Track empty-space pointerdown for Smart Pick behavior.
    // If the user clicks empty space without starting a gesture, switch to Pick tool on release.
    if (!event.target.closest(".canvas-object") && activeTool !== "select" && activeTool !== "pan" && activeTool !== "zoom" && activeTool !== "smartFill") {
      emptyClickRef.current = { clientX: event.clientX, clientY: event.clientY, pointerId: event.pointerId };
    } else {
      emptyClickRef.current = null;
    }
    if (activeTool === "text") {
      const targetId = event.target.closest(".canvas-control-object")?.dataset.objectId;
      const targetObject = targetId ? findObject(objects, targetId) : null;
      if (targetObject?.type === "text" && !targetObject.locked) {
        selectObject(targetObject.id);
        beginCanvasTextEditing(targetObject);
      } else {
        createCanvasTextDraft(point);
      }
      return;
    }
    if (activeTool === "interactiveFill") {
      const targetId = event.target.closest?.(".canvas-control-object")?.dataset?.objectId;
      const targetObject = targetId ? findFlattenedObject(objects, targetId) : null;
      if (targetObject) beginInteractiveFillCreate(event, targetObject);
      return;
    }
    if (["rectangle", "ellipse", "polygon", "knife"].includes(activeTool)) {
      event.currentTarget.setPointerCapture(event.pointerId);
      const startSnap = activeTool === "knife" ? { dx: 0, dy: 0 } : runSnap([point], new Set(), { includeGrid: true });
      const startPoint = { x: point.x + startSnap.dx, y: point.y + startSnap.dy };
      setShapeDraftState({ tool: activeTool, start: startPoint, point: startPoint, keepSquare: event.shiftKey || event.ctrlKey || event.metaKey });
      dragRef.current = { type: "shape-draw", pointerId: event.pointerId };
      return;
    }
    if (activeTool === "smartFill") {
      event.currentTarget.setPointerCapture(event.pointerId);
      const startSnap = runSnap([point], new Set(), { includeGrid: true });
      const startPoint = { x: point.x + startSnap.dx, y: point.y + startSnap.dy };
      setShapeDraftState({ tool: "smartFill", start: startPoint, point: startPoint });
      dragRef.current = { type: "smart-fill", pointerId: event.pointerId };
      return;
    }
    if (activeTool === "freehand") {
      event.currentTarget.setPointerCapture(event.pointerId);
      changePathDraft([point]);
      return;
    }
    if (activeTool === "pen" || activeTool === "bezier") {
      event.currentTarget.setPointerCapture(event.pointerId);
      const currentDraft = pathDraftRef.current;
      if (currentDraft?.length >= 3 && Math.hypot(currentDraft[0].x - point.x, currentDraft[0].y - point.y) < 1.8) {
        finishDrawing(true);
      } else if (activeTool === "bezier" && currentDraft?.length) {
        const previous = currentDraft.at(-1);
        const dx = point.x - previous.x;
        const dy = point.y - previous.y;
        const handle = { x: dx / 3, y: dy / 3 };
        changePathDraft((current) => {
          const nodes = [...current];
          nodes[nodes.length - 1] = { ...nodes.at(-1), type: "smooth", out: handle };
          nodes.push({ ...point, type: "smooth", in: { x: -handle.x, y: -handle.y }, out: handle });
          return nodes;
        });
      } else {
        changePathDraft((current) => [...(current ?? []), { ...point, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } }]);
        dragRef.current = { type: "pen-handle", pointerId: event.pointerId, start: point };
      }
      return;
    }
    if (activeTool === "multi") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setSelectionMarquee({ startX: point.x, startY: point.y, x: point.x, y: point.y, pointerId: event.pointerId, additive: event.shiftKey });
      return;
    }
    if (activeTool === "node" && !event.target.closest(".canvas-object") && !event.target.closest(".vector-node-overlay") && !event.target.closest(".image-node")) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setNodeMarquee({ active: true, startX: point.x, startY: point.y, currentX: point.x, currentY: point.y, additive: event.shiftKey, initialImageNodeIds: selectedImageNodeIds, initialVectorNodeIds: selectedVectorNodeIds });
      if (!event.shiftKey) {
        clearImageNodeSelection();
        setSelectedVectorNodeIds([]);
        setNodeEditIndex(null);
      }
      return;
    }
    if (activeTool === "select" && !event.target.closest(".canvas-object")) {
      if (event.pointerType !== "touch") {
        event.currentTarget.setPointerCapture(event.pointerId);
        setSelectionMarquee({ startX: point.x, startY: point.y, x: point.x, y: point.y, pointerId: event.pointerId, additive: event.shiftKey });
      } else {
        selectObject(null);
      }
    }
    if (activeTool === "blend") {
      const targetElement = event.target.closest(".canvas-control-object");
      if (!targetElement) return;
      const targetId = targetElement.dataset.objectId;
      const targetObject = findObject(objects, targetId);
      if (!targetObject || !isBlendCompatible(targetObject)) return;
      if (findBlendRoot(objects, targetId)) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const sourceCenterX = (targetObject.x ?? 50) + ((targetObject.width ?? 50) / 2);
      const sourceCenterY = (targetObject.y ?? 50) + ((targetObject.height ?? 50) / 2);
      dragRef.current = { type: "blend-drag", pointerId: event.pointerId, sourceId: targetObject.id, startPoint: point };
      blendPreviewRef.current = { sourceId: targetObject.id, sourceX: sourceCenterX, sourceY: sourceCenterY, targetPoint: { x: point.x, y: point.y } };
    }
  }

  function zoomCanvasClick(event) {
    if (activeTool !== "zoom") return;
    const bounds = canvasWrapRef.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds?.height) return;
    changeCanvasZoom(event.shiftKey ? 1 / 1.2 : 1.2, { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  }

  function beginPasteboardPointer(event) {
    if (event.target !== event.currentTarget) return;
    if (event.pointerType === "touch" || (event.button !== 0 && event.pointerType !== "touch")) return;
    beginCanvasPointer(event, true);
  }

  function updatePasteboardInteraction(event) {
    if (event.target === event.currentTarget) updateCanvasInteraction(event);
  }

  function endPasteboardInteraction(event) {
    if (event.target === event.currentTarget) endCanvasInteraction(event);
  }

  function updateCanvasInteraction(event) {
    const drag = dragRef.current;
    if (!pinchRef.current && drag && drag.pointerId === event.pointerId && drag.type !== "pen-handle") {
      pendingDragMoveRef.current = {
        clientX: event.clientX, clientY: event.clientY, pointerId: event.pointerId,
        buttons: event.buttons, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey,
        preventDefault() {}, stopPropagation() {},
      };
      if (dragMoveFrameRef.current == null) {
        dragMoveFrameRef.current = requestAnimationFrame(() => {
          dragMoveFrameRef.current = null;
          const pending = pendingDragMoveRef.current;
          pendingDragMoveRef.current = null;
          if (pending) handleCanvasMove(pending);
        });
      }
      return;
    }
    handleCanvasMove(event);
  }

  function flushPendingDragMove(pointerId) {
    if (pendingDragMoveRef.current && pendingDragMoveRef.current.pointerId !== pointerId) return;
    if (dragMoveFrameRef.current != null) {
      cancelAnimationFrame(dragMoveFrameRef.current);
      dragMoveFrameRef.current = null;
    }
    const pending = pendingDragMoveRef.current;
    pendingDragMoveRef.current = null;
    if (pending) handleCanvasMove(pending);
  }

  function handleCanvasMove(event) {
    const drag = dragRef.current;
    if (pinchRef.current && canvasPointersRef.current.has(event.pointerId)) {
      canvasPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const points = [...canvasPointersRef.current.values()];
      if (points.length >= 2) {
        const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
        const nextZoom = clampCanvasZoom(pinchRef.current.zoom * distance / pinchRef.current.distance, fittedCanvas.scale);
        applyCanvasZoom(nextZoom);
        const center = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
        const { bounds, center: startCenter } = pinchRef.current;
        const anchored = bounds && startCenter
          ? zoomOffsetAtPoint(pinchRef.current.offset, pinchRef.current.zoom, nextZoom,
            startCenter.x - bounds.left, startCenter.y - bounds.top, bounds.width, bounds.height, fittedCanvas.width, fittedCanvas.height, true, workspaceCanvas.width, workspaceCanvas.height)
          : pinchRef.current.offset;
        setCanvasViewOffset(clampCanvasViewOffset({ x: anchored.x + center.x - startCenter.x, y: anchored.y + center.y - startCenter.y }, nextZoom, true));
      }
      return;
    }
    if (drag?.type === "view-pan" && drag.pointerId === event.pointerId) {
      setCanvasViewOffset(clampCanvasViewOffset({ x: drag.offset.x + event.clientX - drag.startX, y: drag.offset.y + event.clientY - drag.startY }));
      return;
    }
    if (drag?.type === "smart-fill" && shapeDraftRef.current?.tool === "smartFill") {
      const point = getCanvasPoint(event);
      if (point) {
        const draft = shapeDraftRef.current;
        const nextPoint = { x: point.x, y: point.y };
        setShapeDraftState({ ...draft, point: nextPoint });
        const face = computeSmartFillFaces(nextPoint);
        setSmartFillPreview(face ? { ring: face } : null);
      }
      return;
    }
    if (drag?.type === "shape-draw" && shapeDraftRef.current && event.buttons) {
      const point = getCanvasPoint(event);
      if (point) {
        const draft = shapeDraftRef.current;
        let nextPoint = point;
        if (draft.tool !== "knife") {
          const center = { x: (draft.start.x + point.x) / 2, y: (draft.start.y + point.y) / 2 };
          const snap = runSnap([point, center], new Set(), { includeGrid: true });
          nextPoint = {
            x: point.x + snap.dx * (snap.xSnap?.pointIndex === 1 ? 2 : 1),
            y: point.y + snap.dy * (snap.ySnap?.pointIndex === 1 ? 2 : 1),
          };
        } else {
          clearSnapFeedback();
        }
        setShapeDraftState({ ...draft, point: nextPoint, keepSquare: event.shiftKey || event.ctrlKey || event.metaKey });
      }
      return;
    }
    if (drag?.type === "blend-drag" && drag.pointerId === event.pointerId) {
      const point = getCanvasPoint(event);
      if (point && blendPreviewRef.current) {
        blendPreviewRef.current.targetPoint = { x: point.x, y: point.y };
      }
      return;
    }
    if (drag?.type === "envelope" && event.buttons && envelopeDragRef.current) {
      const data = envelopeDragRef.current;
      const object = findFlattenedObject(objects, data.id);
      if (!object) return;
      const canvasBounds = canvasRef.current.getBoundingClientRect();
      const centerX = canvasBounds.left + object.x / 100 * canvasBounds.width;
      const centerY = canvasBounds.top + object.y / 100 * canvasBounds.height;
      const dx = event.clientX - centerX;
      const dy = event.clientY - centerY;
      const radians = -((object.rotation ?? 0) * Math.PI) / 180;
      const rotatedX = dx * Math.cos(radians) - dy * Math.sin(radians);
      const rotatedY = dx * Math.sin(radians) + dy * Math.cos(radians);
      const localPoint = {
        x: (rotatedX * (object.flipHorizontal ? -1 : 1) / ((object.width ?? 38) / 100 * canvasBounds.width) + 0.5) * 100,
        y: (rotatedY * (object.flipVertical ? -1 : 1) / ((object.height ?? 38) / 100 * canvasBounds.height) + 0.5) * 100,
      };
      const nextEnvelope = envelopePoints.map((point, index) => index === data.index ? localPoint : point);
      setEnvelopePoints(nextEnvelope);
      setObjects((current) => updateObjectById(current, data.id, { paths: deformVectorPaths(data.sourcePaths, nextEnvelope) }));
      return;
    }
    if (drag?.type === "interactive-fill-handle" && event.buttons && interactiveFillDragRef.current) {
      const data = interactiveFillDragRef.current;
      if (!startInteractiveFillHistoryOnMove(event, data)) return;
      const object = findFlattenedObject(objects, data.id);
      if (!object) return;
      const point = interactiveFillPointFromEvent(event, object);
      if (!point) return;
      const handles = interactiveFillHandlesFor(object);
      let patch = {};
      if (data.handle === "start" || data.handle === "end") {
        const start = data.handle === "start" ? point : handles.start;
        const end = data.handle === "end" ? point : handles.end;
        patch.gradientStart = { ...start };
        patch.gradientEnd = { ...end };
        patch.gradientAngle = Math.round((((Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI) + 360) % 360) * 10) / 10;
      } else if (data.handle === "center") {
        patch.gradientCx = point.x;
        patch.gradientCy = point.y;
      }
      if (Object.keys(patch).length) updateInteractiveFillObject(patch, { history: false });
      return;
    }
    if (drag?.type === "interactive-fill-create" && event.buttons && interactiveFillDragRef.current) {
      const data = interactiveFillDragRef.current;
      const object = findFlattenedObject(objects, data.id);
      if (!object) return;
      const point = interactiveFillPointFromEvent(event, object);
      if (!point) return;
      const start = object.gradientStart ?? point;
      const angle = (Math.atan2(point.y - start.y, point.x - start.x) * 180 / Math.PI + 360) % 360;
      updateInteractiveFillObject({ gradientEnd: { ...point }, gradientAngle: angle }, { history: false });
      return;
    }
    if (drag?.type === "interactive-fill-stop" && event.buttons && interactiveFillDragRef.current) {
      const data = interactiveFillDragRef.current;
      if (!startInteractiveFillHistoryOnMove(event, data)) return;
      const object = findFlattenedObject(objects, data.id);
      if (!object) return;
      const handles = interactiveFillHandlesFor(object);
      const offset = interactiveFillOffsetFromPoint(event, object, handles);
      if (offset == null) return;
      const stops = [...(object.gradientStops ?? getObjectGradientStops(object))];
      if (stops[data.index]) {
        stops[data.index] = { ...stops[data.index], offset: Math.round(offset * 10) / 10 };
      } else {
        stops[data.index] = { offset: Math.round(offset * 10) / 10, color: object.gradientColor1 ?? "#e7c36f", opacity: 100 };
      }
      updateInteractiveFillObject({ gradientStops: stops }, { history: false });
      setInteractiveFillSelectedStop(data.index);
      return;
    }
    if (drag?.type === "interactive-fill-midpoint" && event.buttons && interactiveFillDragRef.current) {
      const data = interactiveFillDragRef.current;
      if (!startInteractiveFillHistoryOnMove(event, data)) return;
      const object = findObject(objects, data.id);
      if (!object) return;
      const handles = interactiveFillHandlesFor(object);
      const offset = interactiveFillOffsetFromPoint(event, object, handles);
      if (offset == null) return;
      setInteractiveFillMidpoint(data.index, offset, { history: false });
      return;
    }
    if (drag?.type === "image-node" && drag.pointerId === event.pointerId && event.buttons && imagePolygonDraft) {
      const object = findObject(objects, drag.id);
      if (!object) return;
      const canvasBounds = canvasRef.current.getBoundingClientRect();
      const objectElement = canvasRef.current.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(drag.id))}"]`);
      if (!objectElement) return;
      const centerX = canvasBounds.left + (object.x / 100) * canvasBounds.width;
      const centerY = canvasBounds.top + (object.y / 100) * canvasBounds.height;
      const dx = event.clientX - centerX;
      const dy = event.clientY - centerY;
      const radians = -((object.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      const rotatedX = dx * cos - dy * sin;
      const rotatedY = dx * sin + dy * cos;
      const width = objectElement.offsetWidth * canvasZoom;
      const height = objectElement.offsetHeight * canvasZoom;
      const currentLocalX = (rotatedX * (object.flipHorizontal ? -1 : 1) / width + 0.5) * 100 - 50;
      const currentLocalY = (rotatedY * (object.flipVertical ? -1 : 1) / height + 0.5) * 100 - 50;
      const startSx = drag.startPointerX != null ? drag.startPointerX - centerX : 0;
      const startSy = drag.startPointerY != null ? drag.startPointerY - centerY : 0;
      const startRotatedX = startSx * cos - startSy * sin;
      const startRotatedY = startSx * sin + startSy * cos;
      const startLocalX = (startRotatedX * (object.flipHorizontal ? -1 : 1) / width + 0.5) * 100 - 50;
      const startLocalY = (startRotatedY * (object.flipVertical ? -1 : 1) / height + 0.5) * 100 - 50;
      const startPoint = drag.startPolygon[drag.index];
      const deltaX = currentLocalX - startLocalX;
      const deltaY = currentLocalY - startLocalY;
      if (!drag.historySaved && Math.hypot(deltaX, deltaY) > 0.01) {
        saveHistory();
        drag.historySaved = true;
      }
      if (drag.nodeSnapshot && Object.keys(drag.nodeSnapshot).length > 1) {
        setImagePolygonDraft((prev) => prev.map((point, i) => {
          const key = String(i);
          if (drag.nodeSnapshot && key in drag.nodeSnapshot) {
            const snap = drag.nodeSnapshot[key];
            return { x: snap.x + deltaX, y: snap.y + deltaY };
          }
          return point;
        }));
      } else {
        setImagePolygonDraft(imagePolygonDraft.map((point, i) => i === drag.index
          ? { x: startPoint.x + deltaX, y: startPoint.y + deltaY }
          : point));
      }
      return;
    }
    if (activeTool === "freehand" && pathDraftRef.current && event.buttons) {
      const point = getCanvasPoint(event);
      const last = pathDraftRef.current.at(-1);
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 0.25) changePathDraft((current) => [...current, point]);
      return;
    }
    if ((activeTool === "pen" || activeTool === "bezier") && drag?.type === "pen-handle" && drag.pointerId === event.pointerId && event.buttons) {
      const point = getCanvasPoint(event);
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      if (Math.hypot(dx, dy) > 0.2) {
        changePathDraft((current) => current.map((node, index) => index === current.length - 1
          ? { ...node, type: "smooth", in: { x: -dx, y: -dy }, out: { x: dx, y: dy } }
          : node));
      }
      return;
    }
    if (selectionMarquee?.pointerId === event.pointerId) {
      const point = getCanvasPoint(event);
      setSelectionMarquee((current) => ({ ...current, x: point.x, y: point.y }));
      return;
    }
    if (nodeMarquee?.active && nodeMarquee.startX != null) {
      const point = getCanvasPoint(event);
      const current = { ...nodeMarquee, currentX: point.x, currentY: point.y };
      setNodeMarquee(current);
      const selected = getNodeMarqueeSelection(current);
      const imageSelection = current.additive ? [...new Set([...current.initialImageNodeIds, ...selected.image])] : selected.image;
      const vectorSelection = current.additive ? [...new Set([...current.initialVectorNodeIds, ...selected.vector])] : selected.vector;
      setSelectedImageNodeIds(imageSelection);
      setImageNodeIndex(imageSelection.length === 1 ? imageSelection[0] : null);
      setSelectedVectorNodeIds(vectorSelection);
      setNodeEditIndex(vectorSelection.length === 1 ? vectorSelection[0] : null);
      return;
    }
    if (drag?.type === "node") {
      const object = findObject(renderableObjects, drag.id) ?? findObject(objects, drag.id);
      const element = canvasRef.current.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(drag.id))}"]`);
      if (!object || !element) return;
      const canvasBounds = canvasRef.current.getBoundingClientRect();
      const centerX = canvasBounds.left + (object.x / 100) * canvasBounds.width;
      const centerY = canvasBounds.top + (object.y / 100) * canvasBounds.height;
      const width = (object.width ?? 38) / 100 * canvasBounds.width;
      const height = (object.height ?? 38) / 100 * canvasBounds.height;
      let dx = event.clientX - centerX;
      let dy = event.clientY - centerY;
      const radians = -((object.rotation ?? 0) * Math.PI) / 180;
      const rotatedX = dx * Math.cos(radians) - dy * Math.sin(radians);
      const rotatedY = dx * Math.sin(radians) + dy * Math.cos(radians);
      const localX = (rotatedX * (object.flipHorizontal ? -1 : 1) / width + 0.5) * 100;
      const localY = (rotatedY * (object.flipVertical ? -1 : 1) / height + 0.5) * 100;
      setObjects((current) => {
        const target = findObject(current, drag.id);
        const path = target?.paths?.[drag.pathIndex ?? 0];
        if (!path) return current;
        const anchor = path.nodes[drag.nodeIndex];
        const nodeOffset = { x: localX - anchor.x, y: localY - anchor.y };
        const movingNodes = new Set(drag.nodeIndices ?? [drag.nodeIndex]);
        const nodes = path.nodes.map((node, index) => {
          if (index !== drag.nodeIndex) return node;
          if (drag.handle) {
            const handle = { x: localX - node.x, y: localY - node.y };
            const other = drag.handle === "in" ? "out" : "in";
            return { ...node, [drag.handle]: handle, ...(node.type === "smooth" ? { [other]: { x: -handle.x, y: -handle.y } } : {}) };
          }
          const offset = nodeOffset;
          return {
            ...node,
            x: localX,
            y: localY,
            in: { x: (node.in?.x ?? 0) + offset.x, y: (node.in?.y ?? 0) + offset.y },
            out: { x: (node.out?.x ?? 0) + offset.x, y: (node.out?.y ?? 0) + offset.y },
          };
        });
        const adjustedNodes = nodes.map((node, index) => movingNodes.has(index) && index !== drag.nodeIndex ? {
          ...node,
          x: node.x + nodeOffset.x,
          y: node.y + nodeOffset.y,
          in: { x: (node.in?.x ?? 0) + nodeOffset.x, y: (node.in?.y ?? 0) + nodeOffset.y },
          out: { x: (node.out?.x ?? 0) + nodeOffset.x, y: (node.out?.y ?? 0) + nodeOffset.y },
        } : node);
        return updateObjectById(current, drag.id, { paths: target.paths.map((item, index) => index === (drag.pathIndex ?? 0) ? { ...item, nodes: adjustedNodes } : item) });
      });
      return;
    }
    if (drag?.type === "rotate" || drag?.type === "pivot" || drag?.type === "skew") return;
    if (!drag && !event.buttons && ["rectangle", "ellipse", "polygon"].includes(activeTool)) {
      const point = getCanvasPoint(event);
      if (point) runSnap([point], new Set(), { includeGrid: true });
      return;
    }
    dragObject(event);
  }

  function endCanvasInteraction(event) {
    flushPendingDragMove(event.pointerId);
    canvasPointersRef.current.delete(event.pointerId);
    if (canvasPointersRef.current.size < 2) pinchRef.current = null;
    if (dragRef.current?.pointerId != null && dragRef.current.pointerId !== event.pointerId) return;
    clearSnapFeedback();
    // Smart Pick: empty-space click without gesture → clear selection and activate Pick tool.
    if (emptyClickRef.current && emptyClickRef.current.pointerId === event.pointerId) {
      const dx = Math.abs(event.clientX - emptyClickRef.current.clientX);
      const dy = Math.abs(event.clientY - emptyClickRef.current.clientY);
      emptyClickRef.current = null;
      if (dx < 4 && dy < 4) {
        selectObject(null);
        setActiveTool("select");
        setShapeDraftState(null);
        dragRef.current = null;
        return;
      }
    }
    if (dragRef.current?.type === "smart-fill") {
      const draft = shapeDraftRef.current;
      dragRef.current = null;
      setShapeDraftState(null);
      setSmartFillPreview(null);
      if (draft?.start && draft?.point) {
        performSmartFill({ x: draft.point.x, y: draft.point.y });
      }
      return;
    }
    if (dragRef.current?.type === "shape-draw") {
      finishShapeGesture();
      dragRef.current = null;
      return;
    }
    if (dragRef.current?.type === "move") {
      const ids = dragRef.current.ids ?? [];
      if (ids.length > 1) {
        const resolvedIds = resolveSelectableIds(ids);
        setSelectedIds(resolvedIds);
        setSelectedId(resolvedIds.at(-1) ?? null);
      }
      dragRef.current = null;
      return;
    }
    if (dragRef.current?.type === "blend-drag") {
      dragRef.current = null;
      const preview = blendPreviewRef.current;
      blendPreviewRef.current = null;
      if (!preview) return;
      const targetElement = event.target.closest(".canvas-control-object");
      const targetId = targetElement?.dataset.objectId;
      if (!targetId || targetId === preview.sourceId) return;
      const targetObject = findObject(objects, targetId);
      const sourceObject = findObject(objects, preview.sourceId);
      if (!targetObject || !isBlendCompatible(targetObject) || !sourceObject || !isBlendCompatible(sourceObject)) return;
      createBlend(blendSteps, sourceObject, targetObject);
      return;
    }
    if (activeTool === "freehand" && pathDraftRef.current) {
      finishDrawing();
      return;
    }
    if (selectionMarquee?.pointerId === event.pointerId) {
      const leftToRight = selectionMarquee.x >= selectionMarquee.startX;
      const startX = Math.min(selectionMarquee.startX, selectionMarquee.x);
      const endX = Math.max(selectionMarquee.startX, selectionMarquee.x);
      const startY = Math.min(selectionMarquee.startY, selectionMarquee.y);
      const endY = Math.max(selectionMarquee.startY, selectionMarquee.y);
      const rect = canvasRef.current.getBoundingClientRect();
      const hits = objects.filter((object) => {
        if (object.type === "group") return false;
        const element = canvasRef.current.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(object.id))}"]`);
        const bounds = element?.getBoundingClientRect();
        if (!bounds) return false;
        const left = (bounds.left - rect.left) / rect.width * 100;
        const right = (bounds.right - rect.left) / rect.width * 100;
        const top = (bounds.top - rect.top) / rect.height * 100;
        const bottom = (bounds.bottom - rect.top) / rect.height * 100;
        const enclosed = left >= startX && right <= endX && top >= startY && bottom <= endY;
        const intersects = right >= startX && left <= endX && bottom >= startY && top <= endY;
        return leftToRight ? enclosed : intersects;
      }).map((object) => object.id);
      const nextHits = resolveSelectableIds(selectionMarquee.additive ? [...new Set([...selectedIds, ...hits])] : hits);
      setSelectedIds(nextHits);
      setSelectedId(nextHits.at(-1) ?? null);
      setSelectionMarquee(null);
    }
    if (nodeMarquee?.active) {
      const selected = getNodeMarqueeSelection(nodeMarquee);
      const imageSelection = nodeMarquee.additive ? [...new Set([...nodeMarquee.initialImageNodeIds, ...selected.image])] : selected.image;
      const vectorSelection = nodeMarquee.additive ? [...new Set([...nodeMarquee.initialVectorNodeIds, ...selected.vector])] : selected.vector;
      setSelectedImageNodeIds(imageSelection);
      setImageNodeIndex(imageSelection.length === 1 ? imageSelection[0] : null);
      setSelectedVectorNodeIds(vectorSelection);
      setNodeEditIndex(vectorSelection.length === 1 ? vectorSelection[0] : null);
      setNodeMarquee(null);
    }
    if (dragRef.current?.type === "image-node") {
      applyImageNodeEdit();
      dragRef.current = null;
      return;
    }
    if (dragRef.current?.type === "interactive-fill-handle" || dragRef.current?.type === "interactive-fill-stop" || dragRef.current?.type === "interactive-fill-midpoint" || dragRef.current?.type === "interactive-fill-create") {
      interactiveFillDragRef.current = null;
      dragRef.current = null;
      // One history transaction per drag gesture: history was saved when the
      // drag began, and live updates used history:false.
      return;
    }
    if (dragRef.current?.type === "pen-handle") dragRef.current = null;
    else dragRef.current = null;
  }

  useEffect(() => {
    function onKeyDown(event) {
      if (isEditableKeyboardTarget(event.target)) return;
      if (event.key === "Escape" && powerClipPlacementImageId) {
        cancelPowerClipPlacement();
        event.preventDefault();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "o") {
        event.preventDefault();
        openProjectFile();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "h") {
        event.preventDefault();
        openHelp("shortcuts");
        return;
      }
      if (event.key === "Escape" && objectContextMenu) {
        setObjectContextMenu(null);
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && powerClipEditContainerId) {
        exitPowerClipEdit();
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && openEditorMenuId) {
        setOpenEditorMenuId(null);
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && curveFlyoutOpen) {
        setCurveFlyoutOpen(false);
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && guidePlacementAxis) {
        setGuidePlacementAxis(null);
        setPreviewGuideline(null);
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && pathDraft) {
        event.preventDefault();
        changePathDraft(null);
        dragRef.current = null;
        setActiveTool("select");
        return;
      }
      if (event.key === "Escape" && dragRef.current?.type === "blend-drag") {
        event.preventDefault();
        dragRef.current = null;
        blendPreviewRef.current = null;
        setActiveTool("select");
        return;
      }
      if ((event.key === "Enter" || event.key === " ") && pathDraft && ["pen", "bezier"].includes(activeTool)) {
        event.preventDefault();
        finishDrawing();
        return;
      }
      const typingTarget = typeof event.target?.closest === "function" ? event.target.closest("input, textarea, select, [contenteditable='true']") : null;
      if (editor && !typingTarget && (event.ctrlKey || event.metaKey)) {
        if (["+", "="].includes(event.key)) { event.preventDefault(); changeCanvasZoom(1.2); return; }
        if (event.key === "-") { event.preventDefault(); changeCanvasZoom(1 / 1.2); return; }
        if (event.key === "0") { event.preventDefault(); resetCanvasView(); return; }
        if (event.key === "1") { event.preventDefault(); zoomCanvasToActualSize(); return; }
        if (event.shiftKey && event.key.toLowerCase() === "f") { event.preventDefault(); fitSelectionInView(); return; }
        if (event.shiftKey && event.key.toLowerCase() === "a") { event.preventDefault(); fitDrawingInView(); return; }
        if (event.shiftKey && event.key.toLowerCase() === "d") { event.preventDefault(); setDesktopDockerVisible((prev) => !prev); setDesktopPropertiesCollapsed(false); return; }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "e") {
        event.preventDefault();
        if (activeTool === "eyedropper") { setActiveTool("select"); setEyedropperMode("sample"); setEyedropperSampledColor(null); }
        else { setActiveTool("eyedropper"); setEyedropperMode("sample"); setEyedropperSampledColor(null); }
        return;
      }
      if (event.key === "Escape" && (activeTool === "eyedropper" || activeTool === "gradientEyedropper")) {
        event.preventDefault();
        setActiveTool("select");
        setEyedropperMode("sample");
        setEyedropperSampledColor(null);
        return;
      }
      }
      if (event.key === "Escape" && activeTool === "interactiveFill") {
        event.preventDefault();
        setActiveTool("select");
        setInteractiveFillObjectId(null);
        setInteractiveFillHandles(null);
        return;
      }
      if (pathDraft && (event.key === "Backspace" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z"))) {
        event.preventDefault();
        changePathDraft((current) => current?.slice(0, -1) ?? null);
        return;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === "p" && !event.repeat) {
          const guidelineSelected = selectedGuidelineId && guidelines.some((guide) => guide.id === selectedGuidelineId);
          if (guidelineSelected && !resolveSelectableIds(selectedIds).length) {
            event.preventDefault();
            centerSelectedGuideline();
            return;
          }
          if (centerSelectionOnPage()) {
            event.preventDefault();
            return;
          }
        }
        if (key === "f10" && selectedObject && (selectedObject.type === "image" || (selectedObject.shape === "custom" && !selectedObject.svgPathData))) { activateNodeTool(); return; }
        if (key === "f5") { setActiveTool("freehand"); changePathDraft(null); return; }
        if (key === "f7") { setActiveTool("smartFill"); return; }
        if (key === "g" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) { activateInteractiveFillTool(); return; }
        if (key === "h") { setActiveTool((current) => current === "pan" ? "select" : "pan"); return; }
        if (key === "t") {
          if (!event.repeat && alignSelectionOnShortcut("top")) { event.preventDefault(); return; }
          setActiveTool("text");
          return;
        }
        if (!event.repeat && ["c", "e", "l", "r", "b"].includes(key)) {
          const alignmentKind = { c: "vcenter", e: "hcenter", l: "left", r: "right", b: "bottom" }[key];
          if (alignSelectionOnShortcut(alignmentKind)) { event.preventDefault(); return; }
        }
      }
      if (event.key === "Delete" && selectedGuidelineId) {
        event.preventDefault();
        deleteSelectedGuideline();
      } else if (event.key === "Delete" && selectedIdsRef.current.length) {
        event.preventDefault();
        deleteSelectedObjects();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "g") {
        event.preventDefault();
        if (event.shiftKey) ungroupSelected();
        else groupSelected();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        breakApartSelected();
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "q") {
        event.preventDefault();
        void convertSelectedToCurves();
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "u") {
        event.preventDefault();
        ungroupSelected();
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        duplicateSelected();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        breakApartBlend();
      } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        splitBlend();
      } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        compoundBlend();
      } else if ((event.ctrlKey || event.metaKey) && event.altKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        copyBlendAttributes();
      } else if ((event.ctrlKey || event.metaKey) && event.altKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        const shortcutObject = findObject(objects, selectedId);
        if (shortcutObject?.type === "image" && !shortcutObject.powerClipContainerId) startPowerClipPlacement(shortcutObject);
        else if (shortcutObject?.powerClipContainerId) {
          const shortcutContainer = findObject(objects, shortcutObject.powerClipContainerId);
          if (shortcutContainer) enterPowerClipEdit(shortcutContainer);
        } else if (isPowerClipContainer(shortcutObject) && shortcutObject.powerClipImageId) enterPowerClipEdit(shortcutObject);
        else setProjectFileMessage("Select an image to place inside a PowerClip container, or a PowerClip image or container to edit it.");
      } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setBackgroundPanelOpen(true);
        setDocumentSizeOpen(true);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      } else if ((event.ctrlKey || event.metaKey) && ["c", "x", "v", "a"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        const key = event.key.toLowerCase();
        if (key === "c") copySelected();
        if (key === "x") cutSelected();
        if (key === "v") pasteObjects();
        if (key === "a") selectAllObjects();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function duplicateSelected() {
    const selected = getSelectedObjectCopies();
    if (!selected.length) return;
    saveHistory();
    const idMap = buildCloneIdMap(selected, "copy");
    const duplicates = remapPowerClipFields(selected.map((object) => cloneObjectWithNewIds(object, "copy", 0, idMap)), idMap);
    setObjects((current) => [...current, ...duplicates]);
    const duplicateSelection = resolveSelectableIds(duplicates.map((object) => object.id), [...objectsRef.current, ...duplicates]);
    setSelectedIds(duplicateSelection);
    setSelectedId(duplicateSelection.at(-1) ?? null);
  }

  function moveSelectedLayer(direction) {
    const currentIndex = objects.findIndex((object) => object.id === selectedId);
    const nextIndex = direction === "front" ? objects.length - 1 : direction === "back" ? 0 : Math.max(0, Math.min(objects.length - 1, currentIndex + direction));
    if (currentIndex < 0 || nextIndex === currentIndex) return;
    saveHistory();
    setObjects((current) => {
      const index = current.findIndex((object) => object.id === selectedId);
      const nextIndex = direction === "front"
        ? current.length - 1
        : direction === "back"
          ? 0
          : Math.max(0, Math.min(current.length - 1, index + direction));
      if (index < 0 || nextIndex === index) return current;
      const reordered = [...current];
      [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
      return reordered;
    });
  }

  function insertImageFile(file, point, replaceId = null) {
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!file.type.startsWith("image/") && !["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(extension)) {
      setProjectFileMessage("Choose an image file.");
      return;
    }
    let asset;
    try {
      asset = registerImageBlob(file, { name: file.name });
    } catch {
      setProjectFileMessage("The selected image could not be read.");
      return;
    }
    const id = replaceId ?? nextObjectId("image");
    const targetId = replaceId ?? id;
    void probeImageAssetDimensions(asset.ref).then((dimensions) => {
      if (!dimensions) return;
      setObjects((current) => {
        const existing = findObject(current, targetId);
        if (!existing || existing.src !== asset.ref) return current;
        return updateObjectById(current, targetId, { naturalWidth: dimensions.width, naturalHeight: dimensions.height });
      });
    });
    saveHistory();
    if (replaceId) {
      setObjects((current) => updateObjectById(current, replaceId, { src: asset.ref }));
      return;
    }
    setObjects((current) => [...current, {
      id,
      type: "image",
      locked: false,
      src: asset.ref,
      x: point?.x ?? 50,
      y: point?.y ?? 50,
      width: 36,
    }]);
    selectObject(id);
  }

  function uploadImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const replaceId = selectedObject?.type === "image" ? selectedObject.id : null;
    insertImageFile(file, lastWorkspacePointRef.current, replaceId);
  }

  async function importArtworkFiles(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    const point = lastWorkspacePointRef.current ?? { x: 50, y: 50 };
    for (const file of files) {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (extension === "svg" || file.type === "image/svg+xml") {
        await importSvgFile(file, point);
      } else if (extension === "eps" || extension === "ps") {
        setProjectFileMessage(`EPS import is not available in this browser build. “${file.name}” was not imported because EPS needs a PostScript conversion engine.`);
      } else if (["png", "jpg", "jpeg"].includes(extension) || ["image/png", "image/jpeg"].includes(file.type)) {
        insertImageFile(file, point);
      } else {
        setProjectFileMessage(`Unsupported import format: ${file.name}`);
      }
    }
  }

  function openImageTrace(imageObject) {
    if (!imageObject || imageObject.type !== "image") return;
    if (findParentGroup(objects, imageObject.id)) {
      setProjectFileMessage("Ungroup this image before tracing it.");
      return;
    }
    const asset = getImageAsset(imageObject.src);
    const sourceUrl = resolveImageSource(imageObject.src);
    if (!asset?.blob && !sourceUrl) {
      setProjectFileMessage("The source image is unavailable for tracing.");
      return;
    }
    setImageTraceSource({
      object: imageObject,
      source: asset?.blob ?? sourceUrl,
      sourceUrl,
      sourceName: asset?.name ?? "Selected image",
      sourceType: asset?.type ?? (String(imageObject.src ?? "").toLowerCase().startsWith("data:image/svg+xml") ? "image/svg+xml" : ""),
      sourceWidth: imageObject.naturalWidth ?? asset?.width ?? 0,
      sourceHeight: imageObject.naturalHeight ?? asset?.height ?? 0,
    });
    setObjectContextMenu(null);
  }

  function applyImageTrace(result, options) {
    const source = imageTraceSource;
    if (!source) return false;
    const imageObject = source.object;
    const width = Number(result.width) || Number(source.sourceWidth) || 1;
    const height = Number(result.height) || Number(source.sourceHeight) || 1;
    const imageWidth = Number(imageObject.width) || 36;
    const aspect = imageObject.crop && imageObject.naturalWidth && imageObject.naturalHeight
      ? getCroppedImageAspectRatio(imageObject.crop, imageObject.naturalWidth, imageObject.naturalHeight)
      : width / height;
    const imageHeight = imageWidth * dimensions.width / dimensions.height / aspect;
    const makePath = (path) => ({
      ...path,
      nodes: path.nodes.map((node) => ({
        ...node,
        x: node.x / width * 100,
        y: node.y / height * 100,
        in: { x: (node.in?.x ?? 0) / width * 100, y: (node.in?.y ?? 0) / height * 100 },
        out: { x: (node.out?.x ?? 0) / width * 100, y: (node.out?.y ?? 0) / height * 100 },
      })),
    });
    const children = result.regions.filter((region) => region.paths?.length).map((region) => ({
      id: nextObjectId("trace-path"),
      type: "shape", shape: "custom", paths: region.paths.map(makePath), fillRule: "evenodd",
      fillEnabled: result.method === "outline", color: region.color, fillOpacity: 100,
      strokeEnabled: result.method === "centerline", strokeColor: region.color,
      strokeWidth: result.method === "centerline" ? Math.max(0.35, (result.stats.averageStrokeWidth ?? 1) * imageWidth / 100 * dimensions.width / width) : 1,
      x: imageObject.x, y: imageObject.y, width: imageWidth, height: imageHeight,
      rotation: imageObject.rotation ?? 0, opacity: 100,
    }));
    if (!children.length) { setProjectFileMessage("The trace did not produce editable paths."); return false; }
    const groupId = nextObjectId("trace");
    const group = {
      id: groupId, type: "group", x: imageObject.x, y: imageObject.y, width: imageWidth, height: imageHeight,
      baseBounds: { x: imageObject.x, y: imageObject.y, width: imageWidth, height: imageHeight },
      rotation: imageObject.rotation ?? 0, pivotX: 50, pivotY: 50, skewX: 0, skewY: 0,
      flipHorizontal: Boolean(imageObject.flipHorizontal), flipVertical: Boolean(imageObject.flipVertical), children,
    };
    saveHistory();
    setObjects((current) => [...current.filter((object) => options.keepOriginal || object.id !== imageObject.id), group]);
    selectObject(groupId);
    setImageTraceSource(null);
    setProjectFileMessage(`Trace applied as ${children.length} editable vector region${children.length === 1 ? "" : "s"}.`);
    return true;
  }

  async function importSvgFile(file, point) {
    if (!file.name.toLowerCase().endsWith(".svg") && file.type !== "image/svg+xml") {
      setSvgImportNotice("Choose an SVG file.");
      return;
    }
    setSvgImportBusy(true);
    setSvgImportNotice("");
    try {
      const source = await file.text();
      const imported = importSvgDocument(source, { width: dimensions.width, height: dimensions.height, createId: () => nextObjectId("svg") });
      const sourceObject = imported.objects[0];
      const target = point ?? { x: sourceObject.x, y: sourceObject.y };
      const offsetX = target.x - sourceObject.x;
      const offsetY = target.y - sourceObject.y;
      const positionedObjects = materializeProjectDataUrls({ objects: imported.objects.map((object) => ({ ...object, x: object.x + offsetX, y: object.y + offsetY })) }).objects;
      saveHistory();
      setObjects((current) => [...current, ...positionedObjects]);
      selectObject(positionedObjects[0].id);
      setSvgImportNotice(imported.warnings.length ? imported.warnings.join(" ") : `Imported ${imported.objects.length} editable SVG object${imported.objects.length === 1 ? "" : "s"}.`);
    } catch (error) {
      setSvgImportNotice(error.message || "The SVG could not be imported.");
    } finally {
      setSvgImportBusy(false);
    }
  }

  async function uploadSvg(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await importSvgFile(file, lastWorkspacePointRef.current ?? { x: 50, y: 50 });
  }

  function handleWorkspaceDragOver(event) {
    if (Array.from(event.dataTransfer?.types ?? []).includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  }

  function handleWorkspaceDrop(event) {
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return;
    event.preventDefault();
    const point = getCanvasPoint(event);
    if (!point) {
      setProjectFileMessage("The drop position could not be mapped to the workspace.");
      return;
    }
    for (const file of files) {
      if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
        void importSvgFile(file, point);
      } else {
        insertImageFile(file, point);
      }
    }
  }

  function applyImageEdit(source) {
    saveHistory();
    const ref = source instanceof Blob
      ? registerImageBlob(source).ref
      : source;
    setObjects((current) => updateObjectById(current, editingImageId, { src: ref }));
    setEditingImageId(null);
  }

  function uploadBackgroundImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setBackgroundImage(registerImageBlob(file, { name: file.name }).ref);
      setBackgroundMode("upload");
    } catch {
      setProjectFileMessage("The background image could not be read.");
    }
  }

  function uploadTextFillImage(event) {
    const file = event.target.files?.[0];
    if (!file || selectedObject?.type !== "text") return;
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!allowedTypes.includes(file.type) && !["jpg", "jpeg", "png", "webp"].includes(extension)) return;
    const targetId = selectedId;
    try {
      const ref = registerImageBlob(file, { name: file.name }).ref;
      setObjects((current) => updateObjectById(current, targetId, { imageFillSrc: ref }));
    } catch {
      setProjectFileMessage("The text fill image could not be read.");
    }
    event.target.value = "";
  }

  function moveObject(event, object) {
    setObjectContextMenu(null);
    if (powerClipPlacementImageId && event.button === 0) {
      event.preventDefault();
      event.stopPropagation();
      const target = findFlattenedObject(objectsRef.current, object.id) ?? object;
      completePowerClipPlacement(target);
      return;
    }
    if (powerClipEditContainerId && event.button === 0) {
      const editContainer = findFlattenedObject(objectsRef.current, powerClipEditContainerId);
      const editContentId = editContainer?.powerClipImageId;
      if (object.id !== powerClipEditContainerId && object.id !== editContentId) exitPowerClipEdit();
    }
    const isTouch = event.pointerType === "touch";
    if (isTouch && canvasPointersRef.current.size > 1) return;
    const target = object.groupId && !groupEditMode ? findObject(objects, object.groupId) : object;
    if (!target || target.locked) return;
    if (event.button !== 0) return;

    if (activeTool === "blend" && isBlendCompatible(target) && !findBlendRoot(objects, target.id)) {
      event.preventDefault();
      if (!isTouch) event.stopPropagation();
      const point = getCanvasPoint(event);
      if (!point) return;
      const sourceCenterX = (target.x ?? 50) + ((target.width ?? 50) / 2);
      const sourceCenterY = (target.y ?? 50) + ((target.height ?? 50) / 2);
      dragRef.current = { type: "blend-drag", pointerId: event.pointerId, sourceId: target.id, startPoint: point };
      blendPreviewRef.current = { sourceId: target.id, sourceX: sourceCenterX, sourceY: sourceCenterY, targetPoint: { x: point.x, y: point.y } };
      return;
    }

    if (activeTool !== "select" && activeTool !== "multi") return;
    event.preventDefault();
    if (!isTouch) event.stopPropagation();
    if (event.shiftKey || event.ctrlKey || event.metaKey || activeTool === "multi") {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    saveHistory();
    const canvasBounds = canvasRef.current.getBoundingClientRect();
    const objectBounds = target.type === "group"
      ? canvasRef.current.querySelector(`[data-group-id="${CSS.escape(String(target.id))}"]`)?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect()
      : event.currentTarget.getBoundingClientRect();
    const contourRoot = findContourRoot(objects, target.id);
    const contourMembers = contourRoot ? contourGroupMembers(objects, contourRoot) : [];
    const blendRoot = findBlendRoot(objects, target.id);
    const blendMembers = blendRoot ? blendGroupMembers(objects, blendRoot) : [];
    const liveRoot = blendRoot ?? contourRoot;
    const liveMembers = liveRoot === blendRoot ? blendMembers : contourMembers;
    const ids = liveRoot ? [liveRoot.id, ...liveMembers.map((m) => m.id)] : (selectedIds.includes(target.id) && selectedIds.length > 1 ? selectedIds : [target.id]);
    const pointerOffsetX = target.type === "group"
      ? event.clientX - (canvasBounds.left + target.x / 100 * canvasBounds.width)
      : event.clientX - (objectBounds.left + objectBounds.width / 2);
    const pointerOffsetY = target.type === "group"
      ? event.clientY - (canvasBounds.top + target.y / 100 * canvasBounds.height)
      : event.clientY - (objectBounds.top + objectBounds.height / 2);
    dragRef.current = {
      type: "move",
      pointerId: event.pointerId,
      ids,
      powerClipFollows: ids.flatMap((movedId) => {
        const container = findObject(objects, movedId);
        if (!container?.powerClipImageId || ids.includes(container.powerClipImageId)) return [];
        if (!isTopLevelObject(objects, container.id) || !isTopLevelObject(objects, container.powerClipImageId)) return [];
        const content = findObject(objects, container.powerClipImageId);
        if (!content) return [];
        return [{ containerId: container.id, contentId: container.powerClipImageId, startX: content.x, startY: content.y }];
      }),
      startPositions: ids.map((id) => {
        const selected = findObject(objects, id);
        return selected ? { id, x: selected.x, y: selected.y } : null;
      }).filter(Boolean),
      pointerOffsetX,
      pointerOffsetY,
      startX: target.x,
      startY: target.y,
      groupEdit: groupEditMode,
      halfWidth: (objectBounds.width / 2 + 6) / canvasBounds.width * 100,
      halfHeight: (objectBounds.height / 2 + 6) / canvasBounds.height * 100,
    };
    const selectionId = liveRoot ? liveRoot.id : target.id;
    if (!ids.includes(selectionId) || selectedId !== selectionId) selectObject(selectionId);
  }

  function beginRotation(event, object) {
    event.preventDefault();
    event.stopPropagation();
    if (!object || object.locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pivotElement = event.currentTarget.parentElement?.querySelector(".pivot-handle");
    const pivotBounds = pivotElement?.getBoundingClientRect();
    if (!pivotBounds) return;
    const centerX = pivotBounds.left + pivotBounds.width / 2;
    const centerY = pivotBounds.top + pivotBounds.height / 2;
    const startAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI;
    const startRotation = object.rotation ?? 0;
    saveHistory();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: "rotate", pointerId: event.pointerId, objectId: object.id, startAngle, startRotation, centerX, centerY, powerClipStartContainer: object.powerClipImageId && !object.groupId ? { ...object } : null, powerClipStartContent: object.powerClipImageId && !object.groupId ? (() => { const content = findFlattenedObject(objectsRef.current, object.powerClipImageId); return content && !content.groupId ? { ...content } : null; })() : null };
    const onPointerMove = (e) => {
      const drag = dragRef.current;
      if (!drag || drag.type !== "rotate") return;
      const currentAngle = Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX) * 180 / Math.PI;
      let delta = currentAngle - drag.startAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      const newRotation = drag.startRotation + delta;
      setRotationAngle(Math.round(newRotation));
      setObjects((current) => {
        let next = current.map((o) => o.id === drag.objectId ? { ...o, rotation: newRotation } : o);
        if (drag.powerClipStartContainer && drag.powerClipStartContent) {
          const nextContainer = findObject(next, drag.objectId);
          if (nextContainer) next = updateObjectById(next, drag.powerClipStartContent.id, mapPowerClipContentWithContainer(drag.powerClipStartContainer, nextContainer, drag.powerClipStartContent));
        }
        return next;
      });
    };
    const onPointerUp = (e) => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      setRotationAngle(null);
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }


  function beginPivotDrag(event, object) {
    event.preventDefault();
    event.stopPropagation();
    if (!object || object.locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const objectElement = event.currentTarget.parentElement;
    if (!objectElement) return;
    const untransformedWidth = objectElement.offsetWidth;
    const untransformedHeight = objectElement.offsetHeight;
    saveHistory();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: "pivot", pointerId: event.pointerId, objectId: object.id, startX: event.clientX, startY: event.clientY, startPivotX: object.pivotX ?? 50, startPivotY: object.pivotY ?? 50, width: untransformedWidth, height: untransformedHeight, rotation: object.rotation ?? 0 };
    const onPointerMove = (e) => {
      const drag = dragRef.current;
      if (!drag || drag.type !== "pivot") return;
      const radians = -drag.rotation * Math.PI / 180;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
      const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
      const pivotX = drag.startPivotX + localX / (drag.width * canvasZoom) * 100;
      const pivotY = drag.startPivotY + localY / (drag.height * canvasZoom) * 100;
      setObjects((current) => current.map((o) => o.id === drag.objectId ? { ...o, pivotX, pivotY } : o));
    };
    const onPointerUp = (e) => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }


  function beginSkew(event, object, axis) {
    event.preventDefault();
    event.stopPropagation();
    if (!object || object.locked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const objectBounds = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!objectBounds) return;
    const startSkew = axis === "horizontal" ? (object.skewX ?? 0) : (object.skewY ?? 0);
    saveHistory();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { type: "skew", pointerId: event.pointerId, objectId: object.id, axis, startSkew, objectBounds, startX: event.clientX, startY: event.clientY };
    const onPointerMove = (e) => {
      const drag = dragRef.current;
      if (!drag || drag.type !== "skew") return;
      const bounds = drag.objectBounds;
      const deltaX = e.clientX - drag.startX;
      const deltaY = e.clientY - drag.startY;
      const skewDelta = axis === "horizontal" ? (deltaX / bounds.width) * 45 : (deltaY / bounds.height) * 45;
      let newSkew = drag.startSkew + skewDelta;
      newSkew = Math.max(-45, Math.min(45, newSkew));
      setObjects((current) => current.map((o) => {
        if (o.id !== drag.objectId) return o;
        return axis === "horizontal" ? { ...o, skewX: newSkew } : { ...o, skewY: newSkew };
      }));
    };
    const onPointerUp = (e) => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }


  function resizeObject(event, object, corner) {
    if (activeTool === "smartFill") return;
    event.preventDefault();
    event.stopPropagation();
    if (object.locked || event.button !== 0) return;

    const objectElement = event.currentTarget.closest(".canvas-object");
    const oppositeHandle = objectElement?.querySelector(`[data-resize-corner="${corner.opposite}"]`);
    const canvas = canvasRef.current;
    if (!objectElement || !oppositeHandle || !canvas) return;

    const canvasBounds = canvas.getBoundingClientRect();
    const startPointer = clientPointToCanvas(event.clientX, event.clientY, canvasBounds, canvasZoom);
    if (!startPointer) return;
    const isVectorShape = object.type === "shape" && (object.shape === "custom" || primitiveVectorShapes.includes(object.shape) || islamicShapes.some((shape) => shape.id === object.shape));
    const isShape = object.type === "shape";
    const shapeWidth = objectElement.offsetWidth;
    const shapeHeight = objectElement.offsetHeight;
    const oppositeBounds = oppositeHandle.getBoundingClientRect();
    const anchor = clientPointToCanvas(oppositeBounds.left + oppositeBounds.width / 2, oppositeBounds.top + oppositeBounds.height / 2, canvasBounds, canvasZoom);
    if (!anchor) return;

    if (isShape || object.type === "image") {
      saveHistory();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        type: "resize-shape",
        id: object.id,
        powerClipStartContainer: object.powerClipImageId && !object.groupId ? { ...object } : null,
        powerClipStartContent: object.powerClipImageId && !object.groupId
          ? (() => { const content = findFlattenedObject(objectsRef.current, object.powerClipImageId); return content && !content.groupId ? { ...content } : null; })()
          : null,
        pointerId: event.pointerId,
        coordinateZoom: canvasZoom,
        corner: corner.id,
        rotation: object.rotation ?? 0,
        anchorX: anchor.x,
        anchorY: anchor.y,
        startPointerX: startPointer.x,
        startPointerY: startPointer.y,
        startWidth: shapeWidth,
        startHeight: shapeHeight,
        propertyWidth: object.width ?? (isVectorShape ? 38 : 140),
        propertyHeight: object.height ?? (isVectorShape || object.type === "image" ? shapeHeight / canvas.clientHeight * 100 : 16),
        widthUnit: isVectorShape || object.type === "image" ? canvas.clientWidth / 100 : 1,
        heightUnit: isVectorShape || object.type === "image" ? canvas.clientHeight / 100 : 1,
        positionWidthUnit: canvas.clientWidth / 100,
        positionHeightUnit: canvas.clientHeight / 100,
        lockAspectRatio: object.type === "image"
          ? ["top-left", "top-right", "bottom-left", "bottom-right"].includes(corner.id)
          : object.keepAspectRatio ?? proportionalShapeIds.has(object.shape),
      };
      selectObject(object.id);
      return;
    }

    const pointerVectorX = startPointer.x - anchor.x;
    const pointerVectorY = startPointer.y - anchor.y;

    event.currentTarget.setPointerCapture(event.pointerId);
    saveHistory();
    dragRef.current = {
      type: "resize",
      id: object.id,
      objectType: object.type,
      pointerId: event.pointerId,
      coordinateZoom: canvasZoom,
      canvasWidth: canvas.clientWidth,
      canvasHeight: canvas.clientHeight,
      anchorX: anchor.x,
      anchorY: anchor.y,
      startVectorX: pointerVectorX,
      startVectorY: pointerVectorY,
      startVectorLengthSquared: pointerVectorX ** 2 + pointerVectorY ** 2,
      startFontSize: object.type === "text" ? Number(object.fontSize) || 24 : undefined,
      startWidth: object.type === "image" ? Math.max(3, Number(object.width) || 36) : undefined,
    };
    selectObject(object.id);
  }

  function resizeGroup(event, group, corner) {
    event.preventDefault();
    event.stopPropagation();
    if (group.locked || event.button !== 0) return;
    const element = event.currentTarget.closest(".canvas-object");
    const opposite = event.currentTarget.closest(".group-selection-outline")?.querySelector(`[data-resize-corner="${corner.opposite}"]`);
    const canvas = canvasRef.current;
    const canvasBounds = canvas?.getBoundingClientRect();
    if (!element || !opposite || !canvasBounds || !canvas) return;
    const oppositeBounds = opposite.getBoundingClientRect();
    const oppositeCenter = clientPointToCanvas(oppositeBounds.left + oppositeBounds.width / 2, oppositeBounds.top + oppositeBounds.height / 2, canvasBounds, canvasZoom);
    const startPointer = clientPointToCanvas(event.clientX, event.clientY, canvasBounds, canvasZoom);
    if (!oppositeCenter || !startPointer) return;
    saveHistory();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      type: "resize-shape",
      id: group.id,
      pointerId: event.pointerId,
      coordinateZoom: canvasZoom,
      corner: corner.id,
      rotation: group.rotation ?? 0,
      anchorX: oppositeCenter.x,
      anchorY: oppositeCenter.y,
      startPointerX: startPointer.x,
      startPointerY: startPointer.y,
      startWidth: element.offsetWidth,
      startHeight: element.offsetHeight,
      propertyWidth: group.width,
      propertyHeight: group.height,
      widthUnit: canvas.clientWidth / 100,
      heightUnit: canvas.clientHeight / 100,
      positionWidthUnit: canvas.clientWidth / 100,
      positionHeightUnit: canvas.clientHeight / 100,
      lockAspectRatio: false,
    };
  }

  function beginNodeDrag(event, object, pathIndex, nodeIndex, handle = null) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    saveHistory();
    selectObject(object.id);
    setSelectedNodeIndex(nodeIndex);
    const selectedOnPath = selectedVectorNodeIds
      .filter((id) => id.startsWith(pathIndex + ":"))
      .map((id) => Number(id.split(":")[1]));
    const nodeIndices = !handle && selectedOnPath.includes(nodeIndex)
      ? selectedOnPath
      : !handle && event.shiftKey ? [...new Set([...selectedOnPath, nodeIndex])] : [nodeIndex];
    setSelectedNodeIndices(nodeIndices);
    const vectorIds = nodeIndices.map(function(i) { return pathIndex + ":" + i; });
    setSelectedVectorNodeIds(vectorIds);
    setNodeEditIndex(vectorIds.length === 1 ? vectorIds[0] : null);
    dragRef.current = { type: "node", id: object.id, pointerId: event.pointerId, pathIndex, nodeIndex, nodeIndices, handle };
  }

  function dragObject(event) {
    if (!dragRef.current || !canvasRef.current) return;
    const drag = dragRef.current;
    if (drag.pointerId != null && drag.pointerId !== event.pointerId) return;
    const bounds = canvasRef.current.getBoundingClientRect();
    const point = clientPointToCanvas(event.clientX, event.clientY, bounds, drag.coordinateZoom ?? canvasZoom);
    if (!point) return;
    movedDuringDragRef.current = true;
      if (drag.type === "resize-shape") {
        let pointerXPx = point.x;
        let pointerYPx = point.y;
        if (fittedCanvas.width > 0 && fittedCanvas.height > 0) {
          const pointerPct = { x: point.x / fittedCanvas.width * 100, y: point.y / fittedCanvas.height * 100 };
          const anchorPct = { x: drag.anchorX / fittedCanvas.width * 100, y: drag.anchorY / fittedCanvas.height * 100 };
          const centerPct = { x: (pointerPct.x + anchorPct.x) / 2, y: (pointerPct.y + anchorPct.y) / 2 };
          const resizedObject = findObject(objects, drag.id);
          const excludeIds = new Set(resizedObject ? collectObjectIds([resizedObject]) : []);
          const snap = runSnap([pointerPct, centerPct], excludeIds, { includeGrid: true });
          pointerXPx += snap.dx * (snap.xSnap?.pointIndex === 1 ? 2 : 1) / 100 * fittedCanvas.width;
          pointerYPx += snap.dy * (snap.ySnap?.pointIndex === 1 ? 2 : 1) / 100 * fittedCanvas.height;
        }
        const resized = resizeObjectFromCorner({
          ...drag,
          pointerX: pointerXPx,
          pointerY: pointerYPx,
        });
        if (!resized) return;
        setObjects((current) => {
          let next = updateObjectById(current, drag.id, {
            x: resized.x,
            y: resized.y,
            width: resized.width,
            height: resized.height,
          });
          if (drag.powerClipStartContainer && drag.powerClipStartContent) {
            const nextContainer = findObject(next, drag.id);
            if (nextContainer) {
              next = updateObjectById(next, drag.powerClipStartContent.id, mapPowerClipContentWithContainer(drag.powerClipStartContainer, nextContainer, drag.powerClipStartContent));
            }
          }
          return next;
        });
      return;
    }
    if (drag.type === "resize") {
      if (!drag.startVectorLengthSquared) return;
      const pointerVectorX = point.x - drag.anchorX;
      const pointerVectorY = point.y - drag.anchorY;
      const requestedScale = Math.max(0.05, (
        pointerVectorX * drag.startVectorX + pointerVectorY * drag.startVectorY
      ) / drag.startVectorLengthSquared);
      const fontSize = drag.objectType === "text"
        ? Math.min(200, Math.max(8, Math.round(drag.startFontSize * requestedScale)))
        : null;
      const imageWidth = drag.objectType === "image"
        ? Math.max(3, drag.startWidth * requestedScale)
        : null;
      const scale = drag.objectType === "text"
        ? fontSize / drag.startFontSize
        : drag.objectType === "image"
          ? imageWidth / drag.startWidth
          : requestedScale;
      const centerX = drag.anchorX + drag.startVectorX * scale / 2;
      const centerY = drag.anchorY + drag.startVectorY * scale / 2;
      setObjects((current) => current.map((object) => {
        if (object.id !== drag.id) return object;
        const x = (centerX / drag.canvasWidth) * 100;
        const y = (centerY / drag.canvasHeight) * 100;
        if (object.type === "text") {
          return { ...object, x, y, fontSize };
        }
        if (object.type === "image") {
          return { ...object, x, y, width: imageWidth };
        }
        return object;
      }));
      return;
    }
    if (drag.type === "resize-group") {
      const pointerX = (point.x / canvasRef.current.clientWidth) * 100;
      const pointerY = (point.y / canvasRef.current.clientHeight) * 100;
      const x = drag.corner.includes("left") ? Math.min(pointerX, drag.anchorX - 0.1) : Math.max(pointerX, drag.anchorX + 0.1);
      const y = drag.corner.includes("top") ? Math.min(pointerY, drag.anchorY - 0.1) : Math.max(pointerY, drag.anchorY + 0.1);
      const width = Math.max(0.2, Math.abs(x - drag.anchorX));
      const height = Math.max(0.2, Math.abs(y - drag.anchorY));
      setObjects((current) => updateObjectById(current, drag.id, {
        x: (x + drag.anchorX) / 2,
        y: (y + drag.anchorY) / 2,
        width,
        height,
      }));
      return;
    }
    const rawX = ((event.clientX - bounds.left - drag.pointerOffsetX) / bounds.width) * 100;
    const rawY = ((event.clientY - bounds.top - drag.pointerOffsetY) / bounds.height) * 100;
    const gridSize = 2;

    const pointerDeltaX = rawX - drag.startX;
    const pointerDeltaY = rawY - drag.startY;
    const gridSnappingActive = snapGridEnabled && !snapSettings.off;
    let deltaX = gridSnappingActive ? Math.round(pointerDeltaX / gridSize) * gridSize : pointerDeltaX;
    let deltaY = gridSnappingActive ? Math.round(pointerDeltaY / gridSize) * gridSize : pointerDeltaY;
    if (!drag.groupEdit) {
      const candidates = [];
      const excludeIds = new Set();
      for (const id of drag.ids ?? []) {
        const dragged = findObject(objects, id);
        if (dragged) collectObjectIds([dragged]).forEach((childId) => excludeIds.add(childId));
        const start = drag.startPositions?.find((position) => position.id === id);
        if (!dragged || !start) continue;
        for (const snapPoint of getObjectSnapPoints({ ...dragged, x: start.x, y: start.y }, dimensions.width, dimensions.height)) {
          candidates.push({ x: snapPoint.x + deltaX, y: snapPoint.y + deltaY });
        }
      }
      if (candidates.length) {
        const snap = runSnap(candidates, excludeIds);
        deltaX += snap.dx;
        deltaY += snap.dy;
      } else {
        clearSnapFeedback();
      }
    } else {
      clearSnapFeedback();
    }
    setObjects((current) => {
      let next = current;
      for (const id of drag.ids) {
        const object = findObject(next, id);
        const start = drag.startPositions.find((position) => position.id === id);
        if (!object || !start) continue;
        const initialObject = { ...object, x: start.x, y: start.y };
        const parentGroup = drag.groupEdit ? findParentGroup(next, id) : null;
        next = updateObjectById(next, id, positionAfterCanvasDelta(initialObject, deltaX, deltaY, parentGroup));
      }
      for (const follow of drag.powerClipFollows ?? []) {
        const content = findObject(next, follow.contentId);
        if (!content) continue;
        next = updateObjectById(next, follow.contentId, { x: follow.startX + deltaX, y: follow.startY + deltaY });
      }
      return next;
    });
  }

  function captureProject() {
    const savedPages = pages.map((page) => (
      page.id === currentPageId ? { ...page, objects } : page
    ));
    return {
      ...projectExtrasRef.current,
      version: 2,
      canvasSize,
      customWidth,
      customHeight,
      colorSettings,
      colorData: ensureColorDataMetadata(projectExtrasRef.current.colorData),
      documentMeta: {
        sizeUnit,
        printDpi,
        widthCssPx: dimensions.width,
        heightCssPx: dimensions.height,
        widthIn: physicalSize.widthIn,
        heightIn: physicalSize.heightIn,
      },
      background,
      backgroundMode,
      backgroundImage,
      backgroundGradientColors,
      backgroundGradientThirdEnabled,
      backgroundGradientAngle,
      selectedIslamicBackgroundId,
      backgroundOverlayEnabled,
      backgroundOverlayOpacity,
      objects,
      guidelines,
      pages: savedPages,
      currentPageId,
      templateName,
      snapGridEnabled,
    };
  }

  async function projectForStorage(project = captureProject()) {
    const converted = await convertProjectRefsToDataUrls(project);
    return dedupeCurrentPageInProject(converted);
  }

  function projectForPersistence(project = captureProject()) {
    return dedupeCurrentPageInProject(project);
  }

  async function persistProjectAssetsForSave(project) {
    await persistProjectImageAssets(project);
    void requestPersistentImageStorage();
  }

  async function ensureProjectAssetsOrThrow(project) {
    const missing = await ensureProjectAssetsLoaded(project);
    if (missing.length > 0) {
      throw new Error(`This poster references ${missing.length} image asset${missing.length === 1 ? "" : "s"} that ${missing.length === 1 ? "is" : "are"} not stored on this device. Open the project file or reimport the image${missing.length === 1 ? "" : "s"} to continue.`);
    }
  }

  async function migrateLegacySavedProjects(projects) {
    const migratedById = new Map();
    for (const record of projects ?? []) {
      if (!record?.project || !projectHasEmbeddedImages(record.project)) continue;
      try {
        const deduped = dedupeCurrentPageInProject(materializeProjectDataUrls(record.project));
        await persistProjectImageAssets(deduped);
        migratedById.set(record.id, deduped);
      } catch {
      }
    }
    if (migratedById.size === 0) return;
    try {
      const fresh = readProjects().map((record) => (
        migratedById.has(record.id) ? { ...record, project: migratedById.get(record.id) } : record
      ));
      writeProjects(fresh);
      setSavedProjects(fresh);
    } catch {
    }
  }

  async function migrateLegacyLocalTemplates(templates) {
    const migratedById = new Map();
    for (const template of templates ?? []) {
      if (!template?.project || !projectHasEmbeddedImages(template.project)) continue;
      try {
        const deduped = dedupeCurrentPageInProject(materializeProjectDataUrls(template.project));
        await persistProjectImageAssets(deduped);
        const updated = createTemplateRecord(
          template.name,
          template.category,
          deduped,
          template.preview,
          template.id,
          template.order ?? 0,
          template.updatedAt ?? Date.now(),
        );
        updated.createdAt = template.createdAt ?? updated.createdAt;
        await writeTemplate(updated);
        migratedById.set(template.id, deduped);
      } catch {
      }
    }
    if (migratedById.size === 0) return;
    setSavedTemplates((current) => current.map((template) => (
      migratedById.has(template.id) ? { ...template, project: migratedById.get(template.id) } : template
    )));
  }

  async function writeRecoveryForCurrentProject(fileHandleKey) {
    try {
      const result = await writeProjectRecovery(captureProject(), { fileHandleKey });
      if (result.saved) void requestPersistentImageStorage();
      return result;
    } catch {
      return { saved: false, error: "Automatic local recovery is unavailable in this browser." };
    }
  }

  async function persistProject(name, overwriteId = null) {
    const projects = readProjects();
    const existing = overwriteId ? projects.find((project) => project.id === overwriteId) : null;
    if (overwriteId && !existing) throw new Error("That saved project no longer exists. Refresh the project list and try again.");
    const project = projectForPersistence();
    await persistProjectAssetsForSave(project);
    const record = createProjectRecord(name, project, existing?.id ?? null);
    const nextProjects = existing
      ? projects.map((item) => item.id === existing.id ? record : item)
      : [...projects, record];
    writeProjects(nextProjects);
    setSavedProjects(nextProjects);
    setActiveProjectId(record.id);
    setActiveProjectName(record.name);
  }

  async function refreshTemplateList() {
    setOnlineTemplatesLoading(true);
    try {
      const templates = await readTemplates();
      const online = await listOnlineTemplates(canEditTemplates);
      setSavedTemplates([...templates, ...online]);
      setTemplateStorageError("");
      void migrateLegacyLocalTemplates(templates);
      return templates;
    } finally { setOnlineTemplatesLoading(false); }
  }

  function createTemplatePreview() {
    return new Promise((resolve, reject) => {
      downloadPoster("png", { mode: "poster", color: "#ffffff" }, resolve, reject);
    });
  }

  function verifyTemplateAssets(project) {
    const sources = new Set();
    if (project.backgroundImage) sources.add(project.backgroundImage);
    const visit = (list) => {
      if (!Array.isArray(list)) return;
      for (const object of list) {
        if (object.type === "image" && object.src) sources.add(object.src);
        if (object.type === "text" && object.fillMode === "image" && object.imageFillSrc) sources.add(object.imageFillSrc);
        if (object.type === "group") visit(object.children);
      }
    };
    visit(project.objects);
    (project.pages ?? []).forEach((page) => visit(page.objects));
    return Promise.all([...sources].map((source) => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => image.naturalWidth > 0
        ? resolve()
        : reject(new Error("A template image asset has no valid image dimensions."));
      image.onerror = () => reject(new Error("A template image asset could not be decoded. The template data was left unchanged."));
      image.src = resolveImageSource(source);
    })));
  }

  async function openSaveTemplateDialog(target = "online") {
    if (!canEditTemplates || target !== "online") return;
    setTemplateStorageError("");
    try {
      await verifyTemplateAssets(await projectForStorage());
      setTemplatePreview(await createTemplatePreview());
      setTemplateSaveTarget(target);
      setTemplateSaveOpen(true);
    } catch (previewError) {
      setTemplateStorageError(previewError.message || "The poster preview could not be created.");
    }
  }

  async function persistTemplate(name, category) {
    if (!canEditTemplates || templateSaveTarget !== "online") throw new Error("Only a verified administrator can create shared templates.");
    const project = await projectForStorage();
    await verifyTemplateAssets(project);
    if (!canEditTemplates) throw new Error("Sign in as an administrator to manage shared templates.");
    try {
      await saveOnlineTemplate({ name, category, project, preview: templatePreview, published: false }, null, setTemplateUploadProgress);
    } finally { setTemplateUploadProgress(null); }
    await refreshTemplateList();
  }

  async function updateTemplateMetadata(template, values) {
    const name = values.name.trim();
    const category = values.category.trim();
    if (!name || !category) throw new Error("Template name and category are required.");
    if (template.source === "online") {
      if (!canEditTemplates) throw new Error("Sign in as an administrator to manage shared templates.");
      await updateOnlineTemplate(template, values);
      await refreshTemplateList();
      return;
    }
    const templates = await readTemplates();
    const existing = templates.find((item) => item.id === template.id);
    if (!existing) throw new Error("That template no longer exists. Refresh the template list and try again.");
    await writeTemplate({ ...existing, name, category, updatedAt: Date.now() });
    await refreshTemplateList();
  }

  async function moveTemplate(templateId, direction) {
    const selectedTemplate = savedTemplates.find((template) => template.id === templateId);
    if (selectedTemplate?.source === "online") {
      if (!canEditTemplates) throw new Error("Sign in as an administrator to manage shared templates.");
      return;
    }
    const templates = await readTemplates();
    const index = templates.findIndex((template) => template.id === templateId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= templates.length) return;
    const first = templates[index];
    const second = templates[nextIndex];
    await writeTemplate({ ...first, order: second.order, updatedAt: Date.now() });
    await writeTemplate({ ...second, order: first.order, updatedAt: Date.now() });
    await refreshTemplateList();
  }

  async function replaceTemplate(template) {
    if (template.source === "online") {
      if (!canEditTemplates) throw new Error("Sign in as an administrator to manage shared templates.");
      const project = await projectForStorage();
      await verifyTemplateAssets(project);
      await saveOnlineTemplate({ ...template, project, preview: await createTemplatePreview() }, template.id);
      await refreshTemplateList();
      return;
    }
    const templates = await readTemplates();
    const existing = templates.find((item) => item.id === template.id);
    if (!existing) throw new Error("That template no longer exists. Refresh the template list and try again.");
    await ensureProjectAssetsOrThrow(existing.project);
    await verifyTemplateAssets(existing.project);
    const preview = await createTemplatePreview();
    const project = projectForPersistence();
    await persistProjectAssetsForSave(project);
    await verifyTemplateAssets(project);
    const updated = createTemplateRecord(
      existing.name,
      existing.category,
      project,
      preview,
      existing.id,
      existing.order,
      Date.now(),
    );
    updated.createdAt = existing.createdAt;
    await writeTemplate(updated);
    await refreshTemplateList();
  }

  async function removeTemplate(template) {
    if (template.source === "online") {
      if (!canEditTemplates) throw new Error("Sign in as an administrator to manage shared templates.");
      await deleteOnlineTemplate({ ...template, project: template.asset_project });
      await refreshTemplateList();
      return;
    }
    const templates = await readTemplates();
    const existing = templates.find((item) => item.id === template.id);
    if (!existing) throw new Error("That template no longer exists. Refresh the template list and try again.");
    await verifyTemplateAssets(existing.project);
    await deleteTemplate(template.id);
    await refreshTemplateList();
  }

  async function cleanupSharedAssets() {
    if (!canEditTemplates) throw new Error("Sign in as an administrator to clean shared assets.");
    const result = await cleanupOnlineAssets();
    return result.cleaned;
  }

  async function openSavedTemplate(template) {
    if (template.source === "online") {
      const project = await getOnlineTemplate(template.id);
      await verifyTemplateAssets(project);
      const workingCopy = JSON.parse(JSON.stringify(project));
      workingCopy.templateName = template.name;
      await applyProject(workingCopy, null, "");
    setProjectFileHandle(null);
    setProjectFileMessage("");
    setProjectFileMessage("");
    setProjectFileBaseline(undefined);
    baselinePendingRef.current = true;
      return;
    }
    const storedTemplates = await readTemplates();
    const storedTemplate = storedTemplates.find((item) => item.id === template.id);
    if (!storedTemplate) throw new Error("That template no longer exists. Refresh the gallery and try again.");
    await ensureProjectAssetsOrThrow(storedTemplate.project);
    await verifyTemplateAssets(storedTemplate.project);
    const workingCopy = JSON.parse(JSON.stringify(storedTemplate.project));
    workingCopy.templateName = storedTemplate.name;
    await applyProject(workingCopy, null, "");
    setProjectFileHandle(null);
    setProjectFileMessage("");
    setProjectFileMessage("");
    setProjectFileBaseline(undefined);
    baselinePendingRef.current = true;
  }

  async function selectTemplate(template) {
    if (!confirmProjectReplacement(hasUnsavedProjectChanges)) return;
    if (template.source === "saved" || template.source === "online") {
      setOpeningTemplateId(template.id);
      try {
        await openSavedTemplate(template);
      } catch (loadError) {
        setTemplateStorageError(loadError.message || "This template could not be opened.");
      } finally { setOpeningTemplateId(null); }
      return;
    }
    openTemplate(template);
  }

  async function handleAdminLogin(event) {
    event.preventDefault(); setAdminLoginError(""); setAdminLoginBusy(true);
    try {
      await adminSignIn(adminEmail, adminPassword);
      setIsTemplateAdmin(true); setAdminLoginOpen(false); setAdminLoginEntryVisible(false); setAdminPassword("");
      const online = await listOnlineTemplates(true);
      setSavedTemplates((current) => [...current.filter((item) => item.source !== "online"), ...online]);
    } catch (error) { setAdminLoginError(error.message || "Admin login failed."); }
    finally { setAdminLoginBusy(false); }
  }

  async function updateProject(projectId) {
    const projects = readProjects();
    const existing = projects.find((project) => project.id === projectId);
    if (!existing) throw new Error("That saved project no longer exists. Refresh the project list and try again.");
    const project = projectForPersistence();
    await persistProjectAssetsForSave(project);
    const updated = createProjectRecord(existing.name, project, existing.id);
    const nextProjects = projects.map((item) => item.id === projectId ? updated : item);
    writeProjects(nextProjects);
    setSavedProjects(nextProjects);
    setActiveProjectId(updated.id);
    setActiveProjectName(updated.name);
  }

  function renameProject(projectId, name) {
    const projects = readProjects();
    const existing = projects.find((project) => project.id === projectId);
    if (!existing) throw new Error("That saved project no longer exists. Refresh the project list and try again.");
    const updated = { ...existing, name, updatedAt: Date.now() };
    const nextProjects = projects.map((project) => project.id === projectId ? updated : project);
    writeProjects(nextProjects);
    setSavedProjects(nextProjects);
    if (activeProjectId === projectId) setActiveProjectName(name);
  }

  function deleteProject(projectId) {
    const nextProjects = readProjects().filter((project) => project.id !== projectId);
    writeProjects(nextProjects);
    setSavedProjects(nextProjects);
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
      setActiveProjectName("");
    }
  }

  function openProjectsDialog() {
    let projects = [];
    let error = "";
    try {
      projects = readProjects();
    } catch (loadError) {
      error = loadError.message || "Saved projects could not be loaded.";
    }
    setSavedProjects(projects);
    setProjectStorageError(error);
    setProjectDialogOpen(true);
    if (!error) void migrateLegacySavedProjects(projects);
  }

  function saveProject() {
    openProjectsDialog();
  }

  async function saveProjectAs() {
    const snapshot = projectSnapshot;
    try {
      const project = projectForPersistence();
      const handle = await chooseProjectSaveHandle(window, suggestedProjectFileName(activeProjectName || templateName));
      if (handle) {
        const existing = await handle.getFile();
        if (existing.size > 0 && !window.confirm(`Replace the existing file "${existing.name}"?`)) return;
        await writeProjectFileWithAssetsToHandle(handle, project);
        setProjectFileHandle(handle);
        setActiveProjectName(handle.name.replace(/\.[^.]+$/, ""));
        setProjectFileBaseline(snapshot);
        const recovery = await writeRecoveryForCurrentProject("current");
        setProjectRecoveryStatus(recovery.saved ? "Recovery saved locally" : recovery.error);
        try { await storeProjectFileHandle(handle); }
        catch { setProjectFileMessage("Saved to the selected file. This browser could not remember its file connection for later."); return; }
        setProjectFileMessage("Saved to the selected project file.");
        return;
      }
      const blob = await collectProjectFileBlob(project);
      const name = downloadProjectBlob(blob, suggestedProjectFileName(activeProjectName || templateName), window);
      setActiveProjectName(name.replace(/\.[^.]+$/, ""));
      setProjectFileHandle(null);
      setProjectFileBaseline(snapshot);
      const recovery = await writeRecoveryForCurrentProject(null);
      setProjectRecoveryStatus(recovery.saved ? "Recovery saved locally" : recovery.error);
      setProjectFileMessage(`Downloaded ${name}. This browser cannot reconnect to the downloaded file; use Save As for future saves.`);
    } catch (error) {
      if (error?.name !== "AbortError") setProjectFileMessage(error.message || "The project file could not be saved.");
    }
  }

  async function saveProjectFile() {
    if (!projectFileHandle) { await saveProjectAs(); return; }
    const snapshot = projectSnapshot;
    try {
      await writeProjectFileWithAssetsToHandle(projectFileHandle, projectForPersistence());
      setProjectFileBaseline(snapshot);
      const recovery = await writeRecoveryForCurrentProject("current");
      setProjectRecoveryStatus(recovery.saved ? "Recovery saved locally" : recovery.error);
      setProjectFileMessage("Saved to the selected project file.");
    } catch (error) { setProjectFileMessage(error.message || "The project file could not be saved. Use Save As to choose it again."); }
  }
  async function openProjectSelection(file, handle = null) {
    try {
      const parsedProject = await readProjectFile(file);
      if (!confirmProjectReplacement(hasUnsavedProjectChanges)) return;
      const project = materializeProjectDataUrls(parsedProject);
      await applyProject(project);
      setProjectFileHandle(handle);
      baselinePendingRef.current = true;
      setProjectFileBaseline(undefined);
      const recovery = await writeProjectRecovery(project, { fileHandleKey: handle ? "current" : null });
      setProjectRecoveryStatus(recovery.saved ? "Recovery saved locally" : recovery.error);
      setProjectFileMessage(handle ? `Opened ${file.name}.` : `Opened ${file.name}; use Save As to save changes to a file.`);
      try { await storeProjectFileHandle(handle); } catch { /* Current session can still use the selected handle. */ }
    } catch (error) { setProjectFileMessage(error.message || "This project file could not be opened."); }
  }

  async function openProjectFile() {
    try {
      const selected = await chooseProjectOpenFile(window);
      if (selected) { await openProjectSelection(selected.file, selected.handle); return; }
      projectFileInputRef.current?.click();
    } catch (error) {
      if (error?.name !== "AbortError") setProjectFileMessage(error.message || "A project file could not be opened.");
    }
  }

  function handleProjectFileInput(event) {
    const file = event.target.files?.[0];
    if (file) void openProjectSelection(file);
    event.target.value = "";
  }

  function handleLogoClick() {
    const next = advanceLogoClickSequence(logoClickSequenceRef.current, Date.now());
    logoClickSequenceRef.current = next;
    if (next.revealed) setAdminLoginEntryVisible(true);
  }

  async function handleAdminSessionExpired() {
    void adminSignOut();
    setIsTemplateAdmin(false);
    setAdminLoginEntryVisible(false);
    setAdminLoginOpen(false);
    setTemplateManagerOpen(false);
    setTemplateSaveOpen(false);
    try {
      const online = await listOnlineTemplates(false);
      setSavedTemplates((current) => [...current.filter((item) => item.source !== "online"), ...online]);
    } catch { /* The backend remains the authority if the public refresh is offline. */ }
  }
  async function handleAdminSignOut() {
    void adminSignOut();
    setIsTemplateAdmin(false);
    setAdminLoginEntryVisible(false);
    setAdminLoginOpen(false);
    setTemplateManagerOpen(false);
    setTemplateSaveOpen(false);
    try {
      const online = await listOnlineTemplates(false);
      setSavedTemplates((current) => [...current.filter((item) => item.source !== "online"), ...online]);
    } catch (error) { setTemplateStorageError(error.message || "Public templates could not be refreshed."); }
  }
  useEffect(() => {
    if (!isTemplateAdmin) return undefined;
    let checking = false;
    const validateSession = async () => {
      if (checking) return;
      checking = true;
      if (adminSessionRemainingMs(readAdminSessionToken()) <= 0) {
        await handleAdminSessionExpired();
        checking = false;
        return;
      }
      const valid = await checkAdminSession();
      if (!valid) await handleAdminSessionExpired();
      checking = false;
    };
    const timer = window.setInterval(validateSession, 60000);
    window.addEventListener("focus", validateSession);
    document.addEventListener("visibilitychange", validateSession);
    void validateSession();
    return () => { window.clearInterval(timer); window.clearTimeout(expiryTimer); window.removeEventListener("focus", validateSession); document.removeEventListener("visibilitychange", validateSession); };
  }, [isTemplateAdmin]);
  function toggleEditorMenu(event) {
    event.preventDefault();
    const menuId = event.currentTarget.parentElement.id;
    setOpenEditorMenuId((current) => current === menuId ? null : menuId);
  }

  function closeEditorMenuAfterAction(event) {
    if (!event.target.closest("button")) return;
    if (event.target.closest(".interactive-fill-property-bar")) return;
    setOpenEditorMenuId(null);
  }

  function togglePropertyAccordion(event) {
    const summary = event.target.closest(".text-section > summary");
    if (!summary) return;
    if (window.matchMedia(COMPACT_EDITOR_QUERY).matches) {
      const activeSection = summary.parentElement;
      setMobilePropertiesOpen(true);
      window.setTimeout(() => {
        if (!activeSection.open) return;
        activeSection.parentElement.querySelectorAll(".text-section[open]").forEach((section) => {
          if (section === activeSection) return;
          if (section.classList.contains("background-properties")) setBackgroundPanelOpen(false);
          else section.open = false;
        });
      }, 0);
      return;
    }
    event.preventDefault();
  }

  async function applyProject(project, projectId = null, projectName = "") {
    if (!project || typeof project !== "object") throw new Error("This project file does not contain a valid poster.");
    project = materializeProjectDataUrls(project);
    await ensureProjectAssetsOrThrow(project);
    const projectFields = new Set(["version", "canvasSize", "customWidth", "customHeight", "documentMeta", "colorSettings", "background", "backgroundMode", "backgroundImage", "backgroundGradientColors", "backgroundGradientThirdEnabled", "backgroundGradientAngle", "selectedIslamicBackgroundId", "backgroundOverlayEnabled", "backgroundOverlayOpacity", "objects", "guidelines", "pages", "currentPageId", "templateName", "snapGridEnabled"]);
    projectExtrasRef.current = Object.fromEntries(Object.entries(project).filter(([key]) => !projectFields.has(key)));
    if (Array.isArray(project.customFonts)) {
      project.customFonts.forEach((font) => {
        try {
          if (typeof font.src !== "string" || !font.src.startsWith("data:")) return;
          const [metadata, encoded] = font.src.split(",", 2);
          const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
          const blob = new Blob([bytes], { type: metadata.slice(5).split(";")[0] });
          const face = new FontFace(font.family, blob, { weight: String(font.weight || 400) });
          face.load().then((loaded) => document.fonts.add(loaded));
          savePersonalFont({ id: font.id || crypto.randomUUID(), family: font.family, weight: font.weight || 400, fileName: font.fileName || `${font.family}.ttf`, blob, addedAt: Date.now() }).then(() => listPersonalFonts().then(setPersonalFonts)).catch(() => {});
        } catch { /* Keep the editable template even when a custom font cannot be loaded. */ }
      });
    }
    setCanvasViewOffset({ x: 0, y: 0 });
    setCanvasSize(project.canvasSize || "Square 1080x1080");
    setCustomWidth(project.customWidth || 1080);
    setCustomHeight(project.customHeight || 1080);
    const documentMeta = readProjectDocumentMeta(project);
    setSizeUnit(documentMeta.sizeUnit);
    setPrintDpi(documentMeta.printDpi);
    setColorSettings(ensureDocumentColorSettings(project.colorSettings));
    setDimensionError("");
    setBackground(project.background || "#ffffff");
    setBackgroundMode(project.backgroundMode || "solid");
    setBackgroundImage(project.backgroundImage || null);
    const savedGradientColors = project.backgroundGradientColors;
    setBackgroundGradientColors(
      Array.isArray(savedGradientColors) && savedGradientColors.length >= 3 && savedGradientColors.slice(0, 3).every((color) => typeof color === "string")
        ? savedGradientColors.slice(0, 3)
        : ["#10261f", "#31704b", "#ddbf72"],
    );
    setBackgroundGradientThirdEnabled(Boolean(project.backgroundGradientThirdEnabled));
    setBackgroundGradientAngle(Number.isFinite(project.backgroundGradientAngle) ? project.backgroundGradientAngle : 35);
    setSelectedIslamicBackgroundId(project.selectedIslamicBackgroundId || null);
    setBackgroundOverlayEnabled(Boolean(project.backgroundOverlayEnabled));
    setBackgroundOverlayOpacity(Number.isFinite(project.backgroundOverlayOpacity) ? project.backgroundOverlayOpacity : 25);
    setGuidelines(normalizeGuidelines(project.guidelines));
    setSelectedGuidelineId(null);
    setGuidePlacementAxis(null);
    setPreviewGuideline(null);
    setCanvasTextEdit(null);
    canvasTextEditRef.current = null;

    const importedObjects = Array.isArray(project.objects) ? project.objects : [];
    const importedPages = Array.isArray(project.pages) && project.pages.length
      ? project.pages.map((page, index) => ({
          ...page,
          id: page.id ?? index + 1,
          name: page.name || `Page ${index + 1}`,
          objects: Array.isArray(page.objects) ? page.objects : [],
        }))
      : [{ id: 1, name: "Page 1", objects: importedObjects }];
    const pageId = importedPages.some((page) => String(page.id) === String(project.currentPageId))
      ? importedPages.find((page) => String(page.id) === String(project.currentPageId)).id
      : importedPages[0].id;
    const activePage = importedPages.find((page) => page.id === pageId);
    const activeObjects = Array.isArray(project.pages) && project.pages.length
      ? (activePage.objects.length || !importedObjects.length ? activePage.objects : importedObjects)
      : importedObjects;
    setPages(importedPages.map((page) => (page === activePage ? { ...page, objects: activeObjects } : page)));
    setCurrentPageId(pageId);
    setObjects(activeObjects);
    setSelectedId(null);
    setSelectedIds([]);
    changePathDraft(null);
    setActiveTool("select");
    setGroupEditMode(false);
    setGroupEditGroupId(null);
    setGroupEditMode(false);
    setGroupEditGroupId(null);
    setHistory([]);
    setRedoStack([]);
    pageHistoryRef.current.clear();
    pageRedoHistoryRef.current.clear();
    setTemplateName(project.templateName || "Create New Poster");
    setSnapGridEnabled(project.snapGridEnabled ?? true);
    setActiveProjectId(projectId);
    setActiveProjectName(projectName);
    setEditor(true);
    setProjectDialogOpen(false);
    const keepRefs = collectImageRefsFromProject(project);
    for (const ref of collectImageRefsFromObjects(objectClipboardRef.current)) keepRefs.add(ref);
    pruneImageAssets(keepRefs);
  }

  useEffect(() => {
    const generation = recoveryCheckGenerationRef.current + 1;
    recoveryCheckGenerationRef.current = generation;
    const isCurrent = () => recoveryCheckGenerationRef.current === generation;
    const checkRecovery = async () => {
      let record = null;
      let recoveryReadFailed = false;
      try { record = await readProjectRecovery(); }
      catch (error) {
        if (!isCurrent()) return;
        recoveryReadFailed = true;
        setProjectRecoveryStatus(error.message || "Local recovery could not be read.");
        skipRecoveryWriteRef.current = true;
      }
      if (!isCurrent()) return;
      if (record) {
        let recoveryProject;
        try { recoveryProject = parseProjectFile(JSON.stringify(record.project)); }
        catch (error) {
          setProjectRecoveryStatus(error.message || "The local recovery copy is invalid.");
          skipRecoveryWriteRef.current = true;
          setProjectRecoveryReady(true);
          return;
        }
        if (recoveryPromptHandledRef.current) {
          setProjectRecoveryReady(true);
          return;
        }
        recoveryPromptHandledRef.current = true;
        const recover = window.confirm("A locally recovered poster is available. Restore it now?");
        if (recover) {
          try {
            await applyProject(recoveryProject, null, "Recovered poster");
          } catch (error) {
            if (!isCurrent()) return;
            setProjectRecoveryStatus(error.message || "The local recovery copy could not be restored.");
            skipRecoveryWriteRef.current = true;
            setProjectRecoveryReady(true);
            return;
          }
          if (!isCurrent()) return;
          baselinePendingRef.current = false;
          setProjectFileBaseline("");
          setProjectFileHandle(null);
          if (record.fileHandleKey === "current") {
            try { setProjectFileHandle(await restoreProjectFileHandle()); }
            catch { if (isCurrent()) setProjectFileMessage("The saved file connection could not be restored. Use Save As to choose the file again."); }
          }
          setProjectRecoveryStatus("Recovered locally; save to a project file when ready.");
        } else {
          skipRecoveryWriteRef.current = true;
          setProjectRecoveryStatus("Previous recovery copy retained until this poster changes.");
        }
      } else if (!recoveryReadFailed) {
        setProjectRecoveryStatus("Recovery will save on this device.");
      }
      if (isCurrent()) {
        setProjectRecoveryReady(true);
      }
    };
    void checkRecovery();
    return () => {
      if (recoveryCheckGenerationRef.current === generation) recoveryCheckGenerationRef.current = generation + 1;
    };
  }, []);
  useEffect(() => {
    if (!projectRecoveryReady || !baselinePendingRef.current) return;
    baselinePendingRef.current = false;
    setProjectFileBaseline(projectSnapshot);
  }, [projectSnapshot, projectRecoveryReady]);
  useEffect(() => {
    if (!projectRecoveryReady || !editor) return undefined;
    const timer = window.setTimeout(() => {
      if (skipRecoveryWriteRef.current) {
        skipRecoveryWriteRef.current = false;
        return;
      }
      void writeRecoveryForCurrentProject(projectFileHandle ? "current" : null)
        .then((result) => setProjectRecoveryStatus(result.saved ? "Recovery saved locally" : result.error));
    }, 850);
    return () => window.clearTimeout(timer);
  }, [projectSnapshot, projectFileHandle, editor, projectRecoveryReady]);

  async function downloadProjectBackup() {
    try {
      const blob = await collectProjectJsonBlob(captureProject());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const safeName = Array.from(activeProjectName || templateName || "islamic-poster", (character) => (
        /[<>:"/\\|?*]/.test(character) || character.charCodeAt(0) < 32 ? "-" : character
      )).join("");
      link.download = `${safeName}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setProjectFileMessage(error.message || "The project backup could not be created.");
    }
  }


  function openExport(format) {
    setExportInitialFormat(format);
    setExportDialogOpen(true);
  }

  function intersectRectPolygon(rect, polygon) {
    if (!rect || !Array.isArray(polygon) || polygon.length < 3) return null;
    const rectRight = rect.x + rect.width;
    const rectBottom = rect.y + rect.height;
    const inside = (point, edge) => {
      if (edge === "left") return point.x >= rect.x;
      if (edge === "right") return point.x <= rectRight;
      if (edge === "top") return point.y >= rect.y;
      return point.y <= rectBottom;
    };
    const crossing = (p1, p2, edge) => {
      if (edge === "left" || edge === "right") {
        const x = edge === "left" ? rect.x : rectRight;
        const t = (x - p1.x) / (p2.x - p1.x);
        return { x, y: p1.y + t * (p2.y - p1.y) };
      }
      const y = edge === "top" ? rect.y : rectBottom;
      const t = (y - p1.y) / (p2.y - p1.y);
      return { x: p1.x + t * (p2.x - p1.x), y };
    };
    let output = polygon.map((point) => ({ x: point.x, y: point.y }));
    for (const edge of ["left", "right", "top", "bottom"]) {
      const input = output;
      output = [];
      if (!input.length) break;
      for (let i = 0; i < input.length; i += 1) {
        const current = input[i];
        const previous = input[i - 1] ?? input[input.length - 1];
        const currentIn = inside(current, edge);
        const previousIn = inside(previous, edge);
        if (currentIn) {
          if (!previousIn) output.push(crossing(previous, current, edge));
          output.push(current);
        } else if (previousIn) {
          output.push(crossing(previous, current, edge));
        }
      }
    }
    return output.length >= 3 ? output : null;
  }

  function applyExportClip(context, object, width, height) {
    if (object.clip) {
      const rect = normalizeCropRect(object.clip);
      context.beginPath();
      context.rect(rect.x * width, rect.y * height, rect.width * width, rect.height * height);
      context.clip();
    }
    if (object.type === "image" && object.imageClipPolygon && object.imageClipPolygon.length >= 3) {
      context.beginPath();
      const first = object.imageClipPolygon[0];
      context.moveTo((first.x / 100) * width, (first.y / 100) * height);
      for (let i = 1; i < object.imageClipPolygon.length; i += 1) {
        const pt = object.imageClipPolygon[i];
        context.lineTo((pt.x / 100) * width, (pt.y / 100) * height);
      }
      context.closePath();
      context.clip();
    }
  }

  async function getCmykRasterClient() {
    if (!cmykRasterClientRef.current) {
      const client = createCmykRasterClient();
      cmykRasterClientRef.current = client;
      cmykRasterInitRef.current = client.request("init").catch((error) => {
        client.terminate();
        cmykRasterClientRef.current = null;
        cmykRasterInitRef.current = null;
        throw error;
      });
    }
    await cmykRasterInitRef.current;
    return cmykRasterClientRef.current;
  }

  async function encodeCmykPreview(canvas, profileId, renderingIntent, blackPointCompensation, quality, dpi) {
    const record = await readIccProfile(profileId);
    if (!record?.bytes) throw new Error("The selected CMYK ICC profile is unavailable. Import it again in Page Setup.");
    const pixels = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
    const result = await (await getCmykRasterClient()).request("encode-cmyk-jpeg", {
      bytes: record.bytes,
      pixels,
      width: canvas.width,
      height: canvas.height,
      renderingIntent,
      blackPointCompensation,
      quality: quality * 100,
    }, [pixels.buffer]);
    const jpeg = addJpegIccProfile(
      addJpegResolutionMetadata(new Uint8Array(result.jpeg), dpi),
      record.bytes,
    );
    return new Blob([jpeg], { type: "image/jpeg" });
  }

  function downloadPoster(format, exportBackground, onRendered = null, onError = null, returnRenderedCanvas = false) {
    const outputObjects = flattenGroups(objects);
    const printSize = getPrintExportDimensions(dimensions.width, dimensions.height, printDpi);
    const requestedRasterWidth = Number(exportBackground.pixelWidth);
    const requestedRasterHeight = Number(exportBackground.pixelHeight);
    const hasRequestedRasterSize = Number.isFinite(requestedRasterWidth) && Number.isFinite(requestedRasterHeight);
    if (hasRequestedRasterSize && (requestedRasterWidth < 1 || requestedRasterHeight < 1
      || !Number.isInteger(requestedRasterWidth) || !Number.isInteger(requestedRasterHeight)
      || requestedRasterWidth > MAX_RASTER_EXPORT_DIMENSION || requestedRasterHeight > MAX_RASTER_EXPORT_DIMENSION
      || requestedRasterWidth * requestedRasterHeight > MAX_RASTER_EXPORT_PIXELS)) {
      const error = new Error("Requested raster dimensions exceed this browser's supported export limits.");
      if (onError) onError(error); else window.alert(error.message);
      return;
    }
    const workspaceExport = exportBackground.scope === "workspace" && ["png", "jpg"].includes(format);
    const workspaceSize = workspaceExport ? getWorkspaceExportDimensions(printSize.width, printSize.height) : null;
    const pageOutputWidth = workspaceSize?.pageWidth ?? (hasRequestedRasterSize ? requestedRasterWidth : printSize.width);
    const pageOutputHeight = workspaceSize?.pageHeight ?? (hasRequestedRasterSize ? requestedRasterHeight : printSize.height);
    const pageOffsetX = workspaceSize?.pageOffsetX ?? 0;
    const pageOffsetY = workspaceSize?.pageOffsetY ?? 0;
    const exportBackgroundMode = getExportBackgroundMode(format, exportBackground.mode);
    // Production high-DPI routing: when the full-page canvas would exceed a safe
    // threshold, route through the verified tile/streaming renderers instead of
    // allocating one enormous full-page canvas.
    const PRODUCTION_STREAMING_PIXEL_THRESHOLD = 16_000_000;
    const productionStreaming = ["png", "jpg"].includes(format) && pageOutputWidth * pageOutputHeight > PRODUCTION_STREAMING_PIXEL_THRESHOLD;
    if (productionStreaming && !exportBackground.tileW) exportBackground.tileW = 1024;
    if (productionStreaming && !exportBackground.tileH) exportBackground.tileH = 1024;
    const streamingJpegTestMode = Boolean(exportBackground.__streamingJpegTestMode) || productionStreaming;
    let output = null;
    let context = null;
      if (!streamingJpegTestMode) {
        output = document.createElement("canvas");
        output.width = workspaceSize?.width ?? (hasRequestedRasterSize ? requestedRasterWidth : printSize.width);
        output.height = workspaceSize?.height ?? (hasRequestedRasterSize ? requestedRasterHeight : printSize.height);
        context = output.getContext("2d");
      if (workspaceExport) {
        if (exportBackgroundMode === "poster") {
          context.fillStyle = "#747c77";
          context.fillRect(0, 0, output.width, output.height);
          context.save();
          context.shadowColor = "rgba(0, 0, 0, 0.3)";
          context.shadowBlur = Math.max(4, pageOutputWidth * 0.006);
          context.fillStyle = "#ffffff";
          context.fillRect(pageOffsetX, pageOffsetY, pageOutputWidth, pageOutputHeight);
          context.restore();
          if (backgroundMode === "gradient") {
            const angle = (backgroundGradientAngle * Math.PI) / 180;
            const radius = Math.hypot(pageOutputWidth, pageOutputHeight) / 2;
            const gradient = context.createLinearGradient(
              pageOffsetX + pageOutputWidth / 2 - Math.cos(angle) * radius,
              pageOffsetY + pageOutputHeight / 2 - Math.sin(angle) * radius,
              pageOffsetX + pageOutputWidth / 2 + Math.cos(angle) * radius,
              pageOffsetY + pageOutputHeight / 2 + Math.sin(angle) * radius,
            );
            activeGradientColors.forEach((color, index) => gradient.addColorStop(index / (activeGradientColors.length - 1), color));
            context.fillStyle = gradient;
          } else {
            context.fillStyle = background;
          }
          context.fillRect(pageOffsetX, pageOffsetY, pageOutputWidth, pageOutputHeight);
        } else if (exportBackgroundMode === "white" || exportBackgroundMode === "custom") {
          context.fillStyle = exportBackgroundMode === "custom" ? exportBackground.color : "#ffffff";
          context.fillRect(0, 0, output.width, output.height);
        }
      } else if (exportBackgroundMode === "poster") {
        if (backgroundMode === "gradient") {
          const angle = (backgroundGradientAngle * Math.PI) / 180;
          const radius = Math.hypot(pageOutputWidth, pageOutputHeight) / 2;
          const gradient = context.createLinearGradient(
            pageOffsetX + pageOutputWidth / 2 - Math.cos(angle) * radius,
            pageOffsetY + pageOutputHeight / 2 - Math.sin(angle) * radius,
            pageOffsetX + pageOutputWidth / 2 + Math.cos(angle) * radius,
            pageOffsetY + pageOutputHeight / 2 + Math.sin(angle) * radius,
          );
          activeGradientColors.forEach((color, index) => gradient.addColorStop(index / (activeGradientColors.length - 1), color));
          context.fillStyle = gradient;
        } else {
          context.fillStyle = background;
        }
        context.fillRect(pageOffsetX, pageOffsetY, pageOutputWidth, pageOutputHeight);
      } else if (exportBackgroundMode === "white" || exportBackgroundMode === "custom") {
        context.fillStyle = exportBackgroundMode === "custom" ? exportBackground.color : "#ffffff";
        context.fillRect(0, 0, output.width, output.height);
      }
    }
    const scaleX = pageOutputWidth / canvasRef.current.clientWidth;
    const scaleY = pageOutputHeight / canvasRef.current.clientHeight;
    const minimumTileBleed = exportBackground.bleed == null ? (productionStreaming ? 8 : 0) : exportBackground.bleed;
    const tileBleed = calculateRasterTileBleed(outputObjects, scaleX, scaleY, minimumTileBleed, pageOutputWidth, pageOutputHeight, workspaceExport);
    const pendingBackground = exportBackgroundMode === "poster" && activeBackgroundImage
      ? new Promise((resolve) => {
          const image = new Image();
          image.crossOrigin = "anonymous";
          image.onload = () => resolve(image);
          image.onerror = () => resolve(null);
          image.src = activeBackgroundImage;
        })
      : Promise.resolve(null);
    const pendingImages = outputObjects.filter((object) => object.type === "image" || (object.type === "shape" && islamicShapes.some((shape) => shape.id === object.shape)));
    const images = pendingImages.map((object) => new Promise((resolve) => {
      const image = new Image();

      image.onload = () => resolve({ object, image });
      image.onerror = () => resolve(null);
      image.src = object.type === "shape"
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(getShapeSvgMarkup(object.shape, object.color))}`
        : resolveImageSource(object.src);
    }));
    const pendingTextFillImages = outputObjects.filter((object) => object.type === "text" && object.fillMode === "image" && object.imageFillSrc);
    const textFillImages = pendingTextFillImages.map((object) => new Promise((resolve) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve({ object, image });
      image.onerror = () => resolve(null);
      image.src = resolveImageSource(object.imageFillSrc);
    }));
    const fontLoads = outputObjects.filter((object) => object.type === "text").map((object) => {
      const font = `${object.italic ? "italic " : ""}${object.fontWeight ?? (object.bold ? 700 : 400)} ${object.fontSize * scaleX}px ${resolveTextFontFamily(object.fontFamily)}`;
      return document.fonts.load(font, object.text).catch(() => []);
    });
    let pngChunks = null;
    Promise.all([pendingBackground, ...images, ...textFillImages, ...fontLoads]).then(async ([loadedBackground, ...loadedAssets]) => {
      const groupClipMap = new Map();
      for (const obj of objects) {
        if (obj.type === "group" && obj.clip && obj.children) groupClipMap.set(obj.id, obj);
      }
      if ((exportBackground.__streamingPngTestMode || productionStreaming) && format === "png") {
        await renderExportTilesStreamingPng({
          outputObjects,
          loadedImages: loadedAssets.slice(0, images.length),
          loadedTextFillImages: loadedAssets.slice(images.length, images.length + textFillImages.length),
          groupClipMap,
          pageOffsetX,
          pageOutputWidth,
          pageOutputHeight,
          scaleX,
          scaleY,
          canvasRef,
          outputWidth: pageOutputWidth,
          outputHeight: pageOutputHeight,
          tileW: exportBackground.tileW,
          tileH: exportBackground.tileH,
          bleed: tileBleed,
          dpi: Number(exportBackground.dpi) || printDpi,
          exportBackground,
          backgroundMode,
          backgroundGradientAngle,
          activeBackgroundImage,
          activeGradientColors,
          backgroundOverlayEnabled,
          backgroundOverlayOpacity,
          workspaceExport,
          loadedBackground,
          onChunk: (chunk) => {
            if (!pngChunks) pngChunks = [];
            pngChunks.push(chunk);
          },
        });
        const blob = new Blob(pngChunks, { type: "image/png" });
        const safeName = (templateName || "qadri-poster").trim().replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "qadri-poster";
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.download = `${safeName}.png`;
        link.href = url;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (typeof exportBackground.onComplete === "function") exportBackground.onComplete({ size: blob.size, format: "png", colorMode: "rgb" });
        return;
      }
      if ((exportBackground.__streamingJpegTestMode || productionStreaming) && format === "jpg") {
        const jpegColorMode = exportBackground.colorMode === "cmyk" ? "cmyk" : "rgb";
        const jpegQuality = Math.round((Number.isFinite(Number(exportBackground.quality)) ? Number(exportBackground.quality) : getJpegQuality(exportBackground.qualityKey)) * 100);
        const profileRecord = jpegColorMode === "cmyk" ? await readIccProfile(exportBackground.profileId) : null;
        if (jpegColorMode === "cmyk" && !profileRecord?.bytes) throw new Error("The selected CMYK ICC profile is unavailable. Import it again in Page Setup.");
        const jpegGroupClipMap = new Map();
        for (const obj of objects) {
          if (obj.type === "group" && obj.clip && obj.children) jpegGroupClipMap.set(obj.id, obj);
        }
        const jpegBytes = await renderExportTilesStreamingJpeg({
          outputObjects,
          loadedImages: loadedAssets.slice(0, images.length),
          loadedTextFillImages: loadedAssets.slice(images.length, images.length + textFillImages.length),
          groupClipMap: jpegGroupClipMap,
          pageOffsetX,
          pageOutputWidth,
          pageOutputHeight,
          scaleX,
          scaleY,
          canvasRef,
          outputWidth: pageOutputWidth,
          outputHeight: pageOutputHeight,
          tileW: exportBackground.tileW,
          tileH: exportBackground.tileH,
          bleed: tileBleed,
          exportBackground,
          backgroundMode,
          backgroundGradientAngle,
          activeBackgroundImage,
          activeGradientColors,
          backgroundOverlayEnabled,
          backgroundOverlayOpacity,
          workspaceExport,
          loadedBackground,
          colorMode: jpegColorMode,
          quality: jpegQuality,
          renderingIntent: exportBackground.renderingIntent,
          blackPointCompensation: exportBackground.blackPointCompensation !== false,
          cmykClient: jpegColorMode === "cmyk" ? await getCmykRasterClient() : null,
          profileBytes: profileRecord?.bytes ?? null,
        });
        let finalBytes = addJpegResolutionMetadata(jpegBytes, Number(exportBackground.dpi) || printDpi);
        if (jpegColorMode === "cmyk") finalBytes = addJpegIccProfile(finalBytes, profileRecord.bytes);
        const blob = new Blob([finalBytes], { type: "image/jpeg" });
        const safeName = (templateName || "qadri-poster").trim().replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "qadri-poster";
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.download = `${safeName}.jpg`;
        link.href = url;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (typeof exportBackground.onComplete === "function") exportBackground.onComplete({ size: blob.size, format: "jpg", colorMode: jpegColorMode });
        return;
      }
      const loadedImages = loadedAssets.slice(0, images.length);
      const loadedTextFillImages = loadedAssets.slice(images.length, images.length + textFillImages.length);
      if (loadedBackground) {
        const coverScale = Math.max(pageOutputWidth / loadedBackground.width, pageOutputHeight / loadedBackground.height);
        const width = loadedBackground.width * coverScale;
        const height = loadedBackground.height * coverScale;
        context.save();
        context.beginPath();
        context.rect(pageOffsetX, pageOffsetY, pageOutputWidth, pageOutputHeight);
        context.clip();
        context.drawImage(loadedBackground, pageOffsetX + (pageOutputWidth - width) / 2, pageOffsetY + (pageOutputHeight - height) / 2, width, height);
        context.restore();
      }
      if (exportBackgroundMode === "poster" && backgroundOverlayEnabled) {
        context.fillStyle = `rgba(0, 0, 0, ${backgroundOverlayOpacity / 100})`;
        context.fillRect(pageOffsetX, pageOffsetY, pageOutputWidth, pageOutputHeight);
      }
      const posterContext = context;
      context.save();
      context.beginPath();
      context.rect(workspaceExport ? 0 : pageOffsetX, workspaceExport ? 0 : pageOffsetY, workspaceExport ? output.width : pageOutputWidth, workspaceExport ? output.height : pageOutputHeight);
      context.clip();
      function renderExportObject(object, {
        posterContext,
        outputObjects,
        loadedImages,
        loadedTextFillImages,
        groupClipMap,
        pageOffsetX,
        pageOutputWidth,
        pageOutputHeight,
        scaleX,
        scaleY,
        canvasRef,
        output,
        tileOriginX = 0,
        tileOriginY = 0,
        tileWidth = output.width,
        tileHeight = output.height,
        bleed = 0,
      }) {
        if (object.type === "image" && object.powerClipContainerId) {
          const clipContainer = outputObjects.find((item) => item.id === object.powerClipContainerId);
          if (clipContainer?.powerClipImageId === object.id) return;
        }
        const masks = [...(object.transparencyMasks ?? []), ...(object.transparencyMask ? [object.transparencyMask] : [])];
        const hasImageEffects = object.type === "image" && (object.imageOutlineEnabled || object.imageShadowEnabled || object.imageInnerShadowEnabled);
        const needsLayer = (object.opacity ?? 100) < 100 || masks.length > 0 || (object.type === "image" && object.alphaMask?.paths?.length) || hasImageEffects;
        const objectLayer = needsLayer ? document.createElement("canvas") : null;
        if (objectLayer) {
          const layerW = bleed ? Math.ceil(tileWidth) + 2 * bleed : Math.ceil(output.width);
          const layerH = bleed ? Math.ceil(tileHeight) + 2 * bleed : Math.ceil(output.height);
          objectLayer.width = layerW;
          objectLayer.height = layerH;
        }
        const context = objectLayer ? objectLayer.getContext("2d") : posterContext;
        const x = pageOffsetX + (object.x / 100) * pageOutputWidth - tileOriginX + bleed;
        const y = pageOffsetY + (object.y / 100) * pageOutputHeight - tileOriginY + bleed;
        if (object.type === "text") {
          const previewText = [...canvasRef.current.querySelectorAll(".canvas-text")]
            .find((element) => element.dataset.objectId === String(object.id));
          const previewWidth = previewText
            ? Number.parseFloat(window.getComputedStyle(previewText).width)
            : canvasRef.current.clientWidth * 0.9;
          const textFillImage = loadedTextFillImages.find((item) => item?.object.id === object.id)?.image ?? null;
          const textClipWidth = ((object.width ?? 140) / 100) * pageOutputWidth;
          const textClipHeight = ((object.height ?? 16) / 100) * pageOutputHeight;
          drawTextObject(context, object, x, y, scaleX, scaleY, previewWidth * scaleX, textFillImage, textClipWidth, textClipHeight, groupClipMap, pageOutputWidth, pageOutputHeight);
        } else if (object.type === "shape") {
          context.save();
          context.translate(x, y);
          context.rotate(((object.rotation ?? 0) * Math.PI) / 180);
          context.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
          const vectorShape = islamicShapes.some((shape) => shape.id === object.shape);
          if (object.shape === "custom") {
            const width = ((object.width ?? 38) / 100) * pageOutputWidth;
            const height = ((object.height ?? 38) / 100) * pageOutputHeight;
            applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight);
            let path;
            if (object.svgPathData) {
              const [viewX, viewY, viewWidth, viewHeight] = object.svgViewBox;
              context.translate(-width / 2, -height / 2);
              context.scale(width / viewWidth, height / viewHeight);
              context.translate(-viewX, -viewY);
              context.transform(...object.svgTransform);
              path = new Path2D(object.svgPathData);
            } else {
              context.translate(-width / 2, -height / 2);
              context.scale(width / 100, height / 100);
              path = new Path2D(pathToSvg(object.paths ?? []));
            }
            applyExportClip(context, object, width, height);
            if (object.fillEnabled !== false) {
              context.fillStyle = object.fillMode === "gradient" ? createObjectCanvasGradient(context, object) : object.color ?? "#d5ad62";
              context.globalAlpha = (object.opacity ?? 100) / 100 * (object.svgImported ? object.fillOpacity ?? 1 : (object.fillOpacity ?? 100) / 100);
              context.fill(path, object.fillRule ?? "evenodd");
            }
            if (object.effectStrokeEnabled) {
              context.strokeStyle = object.effectStrokeColor ?? "#17352c";
              context.globalAlpha = (object.opacity ?? 100) / 100 * (object.effectStrokeOpacity ?? 100) / 100;
              context.lineWidth = object.effectStrokeWidth ?? 2;
              context.lineCap = object.strokeLineCap ?? "butt";
              context.lineJoin = object.strokeLineJoin ?? "miter";
              context.stroke(path);
            }
            if (object.strokeEnabled) {
              context.strokeStyle = object.strokeColor ?? object.color ?? "#17352c";
              context.globalAlpha = (object.opacity ?? 100) / 100 * (object.svgImported ? object.strokeOpacity ?? 1 : (object.strokeOpacity ?? 100) / 100);
              context.lineWidth = object.strokeWidth ?? 1;
              context.lineCap = object.strokeLineCap ?? "butt";
              context.lineJoin = object.strokeLineJoin ?? "miter";
              context.stroke(path);
            }
          } else if (primitiveVectorShapes.includes(object.shape)) {
            const width = ((object.width ?? 38) / 100) * pageOutputWidth;
            const height = ((object.height ?? 38) / 100) * pageOutputHeight;
            applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight);
            context.translate(-width / 2, -height / 2);
            context.scale(width / 100, height / 100);
            let path;
            if (object.shape === "rectangle") path = new Path2D("M0 0 H100 V100 H0 Z");
            else if (object.shape === "ellipse") path = new Path2D("M50 1 A49 49 0 1 1 49.999 1 Z");
            else path = new Path2D(`M ${regularPolygonPoints(object.sides).map((point) => `${point.x} ${point.y}`).join(" L ")} Z`);
            applyExportClip(context, object, width, height);
            if (object.fillEnabled !== false) {
              context.fillStyle = object.fillMode === "gradient" ? createObjectCanvasGradient(context, object) : object.color ?? "#d5ad62";
              context.globalAlpha = (object.opacity ?? 100) / 100 * (object.fillOpacity ?? 100) / 100;
              context.fill(path);
            }
            if (object.effectStrokeEnabled) {
              context.strokeStyle = object.effectStrokeColor ?? "#17352c";
              context.globalAlpha = (object.opacity ?? 100) / 100 * (object.effectStrokeOpacity ?? 100) / 100;
              context.lineWidth = object.effectStrokeWidth ?? 2;
              context.stroke(path);
            }
            if (object.strokeEnabled) {
              context.strokeStyle = object.strokeColor ?? "#17352c";
              context.globalAlpha = (object.opacity ?? 100) / 100 * (object.strokeOpacity ?? 100) / 100;
              context.lineWidth = object.strokeWidth ?? 2;
              context.stroke(path);
            }
          } else if (vectorShape) {
            const loaded = loadedImages.find((item) => item?.object.id === object.id);
            if (loaded) {
              const width = ((object.width ?? 38) / 100) * pageOutputWidth;
              const height = ((object.height ?? 38) / 100) * pageOutputHeight;
              applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight);
              applyExportClip(context, object, width, height);
              context.drawImage(loaded.image, -width / 2, -height / 2, width, height);
            }
          } else {
            context.globalAlpha = (object.opacity ?? 100) / 100;
            context.fillStyle = object.color;
            const width = (object.width ?? 140) * scaleX;
            const height = (object.height ?? 16) * scaleY;
            applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight);
            applyExportClip(context, object, width, height);
            if (object.shape === "circle-outline") {
              context.beginPath();
              context.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
              context.strokeStyle = object.color;
              context.lineWidth = 2 * scaleX;
              context.stroke();
            } else if (object.shape === "circle") {
              context.beginPath();
              context.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
              context.fill();
            } else {
              context.fillRect(-width / 2, -height / 2, width, height);
            }
          }
          if (isPowerClipContainer(object) && object.powerClipImageId) {
            const content = outputObjects.find((item) => item.id === object.powerClipImageId && item.powerClipContainerId === object.id && item.type === "image");
            const loadedContent = content ? loadedImages.find((item) => item?.object.id === content.id) : null;
            if (content && loadedContent) {
              const width = ((object.width ?? 38) / 100) * pageOutputWidth;
              const height = ((object.height ?? 38) / 100) * pageOutputHeight;
              const corners = powerClipImageCorners(content).map((corner) => powerClipPointToContainerLocal(object, corner.x, corner.y));
              const isCustom = object.shape === "custom";
              const [viewX, viewY, viewWidth, viewHeight] = isCustom ? (object.svgViewBox ?? [0, 0, 100, 100]) : [0, 0, 100, 100];
              const local = isCustom && object.svgPathData
                ? corners.map((point) => ({ x: viewX + point.x / 100 * viewWidth, y: viewY + point.y / 100 * viewHeight }))
                : corners;
              context.save();
              context.setTransform(1, 0, 0, 1, 0, 0);
              context.globalAlpha = (content.opacity ?? 100) / 100;
              context.translate(x, y);
              context.rotate(((object.rotation ?? 0) * Math.PI) / 180);
              context.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
              if (isCustom && object.svgPathData) {
                context.translate(-width / 2, -height / 2);
                context.scale(width / viewWidth, height / viewHeight);
                context.translate(-viewX, -viewY);
                if (object.svgTransform) context.transform(...object.svgTransform);
                context.clip(new Path2D(object.svgPathData), object.fillRule ?? "evenodd");
              } else if (isCustom) {
                context.translate(-width / 2, -height / 2);
                context.scale(width / 100, height / 100);
                context.clip(new Path2D(pathToSvg(object.paths ?? [])), object.fillRule ?? "evenodd");
              } else if (object.shape === "ellipse") {
                context.translate(-width / 2, -height / 2);
                context.scale(width / 100, height / 100);
                context.clip(new Path2D("M50 1 A49 49 0 1 1 49.999 1 Z"));
              } else if (object.shape === "polygon") {
                context.translate(-width / 2, -height / 2);
                context.scale(width / 100, height / 100);
                context.clip(new Path2D(`M ${regularPolygonPoints(object.sides).map((point) => `${point.x} ${point.y}`).join(" L ")} Z`));
              } else {
                context.translate(-width / 2, -height / 2);
                context.scale(width / 100, height / 100);
                context.clip(new Path2D("M0 0 H100 V100 H0 Z"));
              }
              context.transform(
                local[1].x - local[0].x,
                local[1].y - local[0].y,
                local[2].x - local[0].x,
                local[2].y - local[0].y,
                local[0].x,
                local[0].y,
              );
              context.filter = imageFiltersToCss(content.imageFilters);
              const contentImage = loadedContent.image;
              const source = content.crop
                ? cropRectToSource(content.crop, contentImage.naturalWidth, contentImage.naturalHeight)
                : { x: 0, y: 0, width: contentImage.naturalWidth, height: contentImage.naturalHeight };
              context.drawImage(contentImage, source.x, source.y, source.width, source.height, 0, 0, 1, 1);
              context.restore();
            }
          }
          context.restore();
        } else {
          const loaded = loadedImages.find((item) => item?.object.id === object.id);
          if (loaded) {
            const width = ((object.width ?? 36) / 100) * pageOutputWidth;
            const crop = object.crop ? cropRectToSource(object.crop, loaded.image.naturalWidth, loaded.image.naturalHeight) : null;
            const aspectRatio = object.crop
              ? getCroppedImageAspectRatio(object.crop, loaded.image.naturalWidth, loaded.image.naturalHeight)
              : loaded.image.height / loaded.image.width;
            // Prefer the explicitly stored page-space frame height over deriving it
            // from the source image aspect ratio (Codex artwork-fidelity fix).
            const height = object.height != null
              ? ((object.height) / 100) * pageOutputHeight
              : width / aspectRatio;
            context.save();
            context.translate(x, y);
          const _pX = (object.pivotX ?? 50) / 100;
          const _pY = (object.pivotY ?? 50) / 100;
          const _eW = ((object.width ?? 38) / 100) * pageOutputWidth;
          const _eH = ((object.height ?? 38) / 100) * pageOutputHeight;
          context.translate(_eW * (_pX - 0.5), _eH * (_pY - 0.5));
          context.rotate(((object.rotation ?? 0) * Math.PI) / 180);
          context.transform(1, Math.tan(((object.skewY ?? 0) * Math.PI) / 180), Math.tan(((object.skewX ?? 0) * Math.PI) / 180), 1, 0, 0);
          context.translate(-_eW * (_pX - 0.5), -_eH * (_pY - 0.5));
            context.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
            context.filter = imageFiltersToCss(object.imageFilters);
            applyGroupClip(context, object, groupClipMap, pageOutputWidth, pageOutputHeight);
            applyExportClip(context, object, width, height);
            if (crop) {
              context.drawImage(loaded.image, crop.x, crop.y, crop.width, crop.height, -width / 2, -height / 2, width, height);
            } else {
              // The editor uses object-fit: contain for uncropped photos. Keep the
              // same source aspect ratio inside the saved resize frame on export.
              const sourceAspectRatio = loaded.image.naturalWidth / loaded.image.naturalHeight;
              const imageWidth = Math.min(width, height * sourceAspectRatio);
              const imageHeight = Math.min(height, width / sourceAspectRatio);
              context.drawImage(loaded.image, -imageWidth / 2, -imageHeight / 2, imageWidth, imageHeight);
            }
            context.restore();
          }
        }
        if (object.type === "image" && object.alphaMask?.paths?.length) {
          const width = ((object.width ?? 36) / 100) * pageOutputWidth;
          const loaded = loadedImages.find((item) => item?.object.id === object.id);
          const height = loaded
            ? width / (object.crop ? getCroppedImageAspectRatio(object.crop, loaded.image.naturalWidth, loaded.image.naturalHeight) : loaded.image.height / loaded.image.width)
            : width;
          context.save();
          context.globalCompositeOperation = "destination-in";
          context.translate(x, y);
          const _pX = (object.pivotX ?? 50) / 100;
          const _pY = (object.pivotY ?? 50) / 100;
          const _eW = ((object.width ?? 38) / 100) * pageOutputWidth;
          const _eH = ((object.height ?? 38) / 100) * pageOutputHeight;
          context.translate(_eW * (_pX - 0.5), _eH * (_pY - 0.5));
          context.rotate(((object.rotation ?? 0) * Math.PI) / 180);
          context.transform(1, Math.tan(((object.skewY ?? 0) * Math.PI) / 180), Math.tan(((object.skewX ?? 0) * Math.PI) / 180), 1, 0, 0);
          context.translate(-_eW * (_pX - 0.5), -_eH * (_pY - 0.5));
          context.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
          context.translate(-width / 2, -height / 2);
          context.scale(width / 100, height / 100);
          context.fillStyle = "#fff";
          context.fill(new Path2D(pathToSvg(object.alphaMask.paths)), "evenodd");
          context.restore();
        }
        if (masks.length) {
          const content = canvasRef.current.querySelector(`.canvas-control-object[data-object-id="${CSS.escape(String(object.id))}"] .canvas-object-content`);
          let maskWidth = (content?.offsetWidth ?? canvasRef.current.clientWidth * 0.4) * scaleX;
          let maskHeight = (content?.offsetHeight ?? canvasRef.current.clientHeight * 0.2) * scaleY;
          if (object.type === "image") {
            maskWidth = ((object.width ?? 36) / 100) * pageOutputWidth;
            const loaded = loadedImages.find((item) => item?.object.id === object.id);
            if (loaded) maskHeight = maskWidth / (object.crop ? getCroppedImageAspectRatio(object.crop, loaded.image.naturalWidth, loaded.image.naturalHeight) : loaded.image.height / loaded.image.width);
          } else if (object.type === "shape" && object.shape === "custom") {
            maskWidth = ((object.width ?? 38) / 100) * pageOutputWidth;
            maskHeight = ((object.height ?? 38) / 100) * pageOutputHeight;
          }
          context.save();
          context.globalCompositeOperation = "destination-in";
          context.translate(x, y);
          const _pX = (object.pivotX ?? 50) / 100;
          const _pY = (object.pivotY ?? 50) / 100;
          const _eW = ((object.width ?? 38) / 100) * pageOutputWidth;
          const _eH = ((object.height ?? 38) / 100) * pageOutputHeight;
          context.translate(_eW * (_pX - 0.5), _eH * (_pY - 0.5));
          context.rotate(((object.rotation ?? 0) * Math.PI) / 180);
          context.transform(1, Math.tan(((object.skewY ?? 0) * Math.PI) / 180), Math.tan(((object.skewX ?? 0) * Math.PI) / 180), 1, 0, 0);
          context.translate(-_eW * (_pX - 0.5), -_eH * (_pY - 0.5));
          context.scale(object.flipHorizontal ? -1 : 1, object.flipVertical ? -1 : 1);
          masks.forEach((mask) => {
            const normalized = normalizeTransparencyMask(mask);
            const points = normalized.stops;
            let gradient;
            if (normalized.type === "radial") {
              const centerX = maskWidth * normalized.centerX / 100;
              const centerY = maskHeight * normalized.centerY / 100;
              context.save();
              context.translate(centerX, centerY);
              context.scale(1, maskHeight / maskWidth);
              gradient = context.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, maskWidth * normalized.radius / 100));
              context.restore();
            } else {
              const vectors = {
                "top-bottom": [0.5, 0, 0.5, 1],
                "bottom-top": [0.5, 1, 0.5, 0],
                "left-right": [0, 0.5, 1, 0.5],
                "right-left": [1, 0.5, 0, 0.5],
                "top-left-bottom-right": [0, 0, 1, 1],
                "bottom-right-top-left": [1, 1, 0, 0],
                "top-right-bottom-left": [1, 0, 0, 1],
                "bottom-left-top-right": [0, 1, 1, 0],
              };
              const [x1, y1, x2, y2] = vectors[normalized.direction] ?? vectors["left-right"];
              gradient = context.createLinearGradient(x1 * maskWidth, y1 * maskHeight, x2 * maskWidth, y2 * maskHeight);
            }
            points.forEach((stop, index) => {
              if (normalized.hard && index > 0) {
                gradient.addColorStop(Math.max(0, stop.offset - 0.1) / 100, `rgba(255,255,255,${points[index - 1].opacity / 100})`);
              }
              gradient.addColorStop(stop.offset / 100, `rgba(255,255,255,${stop.opacity / 100})`);
            });
            context.fillStyle = gradient;
            context.fillRect(-maskWidth / 2, -maskHeight / 2, maskWidth, maskHeight);
          });
          context.restore();
        }
        if (hasImageEffects && objectLayer) {
          const loaded = loadedImages.find((item) => item?.object.id === object.id);
          if (loaded) {
            const imageWidth = ((object.width ?? 36) / 100) * pageOutputWidth;
            const imageHeight = imageWidth / (object.crop ? getCroppedImageAspectRatio(object.crop, loaded.image.naturalWidth, loaded.image.naturalHeight) : loaded.image.height / loaded.image.width);
            const angle = (object.rotation ?? 0) * Math.PI / 180;
            const boundsWidth = Math.abs(imageWidth * Math.cos(angle)) + Math.abs(imageHeight * Math.sin(angle));
            const boundsHeight = Math.abs(imageWidth * Math.sin(angle)) + Math.abs(imageHeight * Math.cos(angle));
            const cropLeft = Math.floor(x - boundsWidth / 2);
            const cropTop = Math.floor(y - boundsHeight / 2);
            const source = document.createElement("canvas");
            source.width = Math.max(1, Math.ceil(boundsWidth));
            source.height = Math.max(1, Math.ceil(boundsHeight));
            source.getContext("2d").drawImage(objectLayer, -cropLeft, -cropTop);
            const effected = createImageEffectCanvas(source, object, scaleX, scaleY);
            const layerContext = objectLayer.getContext("2d");
            layerContext.clearRect(cropLeft, cropTop, source.width, source.height);
            layerContext.drawImage(effected.canvas, cropLeft - effected.padding, cropTop - effected.padding);
          }
        }
        if (objectLayer) {
          posterContext.save();
          posterContext.globalAlpha = (object.opacity ?? 100) / 100;
          posterContext.drawImage(objectLayer, 0, 0);
          posterContext.restore();
        }
      }
      function renderExportTiles(tileConfig) {
        const { tileW, tileH, bleed } = tileConfig;
        const cols = Math.ceil(output.width / tileW);
        const rows = Math.ceil(output.height / tileH);
        for (let row = 0; row < rows; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            const tileOriginX = col * tileW;
            const tileOriginY = row * tileH;
            const actualTileW = Math.min(tileW, output.width - tileOriginX);
            const actualTileH = Math.min(tileH, output.height - tileOriginY);
            const tileCanvas = document.createElement("canvas");
            tileCanvas.width = Math.max(1, Math.ceil(actualTileW) + 2 * bleed);
            tileCanvas.height = Math.max(1, Math.ceil(actualTileH) + 2 * bleed);
            const tileCtx = tileCanvas.getContext("2d");
            outputObjects.forEach((object) => renderExportObject(object, {
              posterContext: tileCtx,
              outputObjects,
              loadedImages,
              loadedTextFillImages,
              groupClipMap,
              pageOffsetX,
              pageOutputWidth,
              pageOutputHeight,
              scaleX,
              scaleY,
              canvasRef,
              output,
              tileOriginX,
              tileOriginY,
              tileWidth: actualTileW,
              tileHeight: actualTileH,
              bleed,
            }));
            context.drawImage(
              tileCanvas,
              bleed, bleed, actualTileW, actualTileH,
              tileOriginX, tileOriginY, actualTileW, actualTileH
            );
          }
        }
      }
      function renderExportTilesStreamingPng({
        outputObjects,
        loadedImages,
        loadedTextFillImages,
        groupClipMap,
        pageOffsetX,
        pageOutputWidth,
        pageOutputHeight,
        scaleX,
        scaleY,
        canvasRef,
        outputWidth,
        outputHeight,
        tileW,
        tileH,
        bleed,
        dpi,
        exportBackground,
          backgroundMode,
          backgroundGradientAngle,
          activeGradientColors,
        backgroundOverlayEnabled,
        backgroundOverlayOpacity,
        workspaceExport,
        loadedBackground,
        onChunk,
      }) {
        const encoder = new StreamingPngEncoder({
          width: outputWidth,
          height: outputHeight,
          dpi,
          onChunk,
        });

        const cols = Math.ceil(outputWidth / tileW);
        const rows = Math.ceil(outputHeight / tileH);

        function drawTileBackground(ctx, tileCanvasW, tileCanvasH, originX, originY, actualTileW, actualTileH, bleed) {
          const exportBgMode = getExportBackgroundMode("png", exportBackground.mode);
          // Fill the bleed area first (transparent outside the page)
          ctx.fillStyle = "transparent";
          ctx.fillRect(0, 0, tileCanvasW, tileCanvasH);
          if (workspaceExport) {
            // Gray pasteboard around the page
            ctx.fillStyle = "#747c77";
            ctx.fillRect(0, 0, tileCanvasW, tileCanvasH);
            // Shadowed white page rect
            ctx.save();
            ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
            ctx.shadowBlur = Math.max(4, pageOutputWidth * 0.006);
            ctx.fillStyle = "#ffffff";
              const pageTileX = Math.max(0, pageOffsetX - originX + bleed);
              const pageTileY = Math.max(0, pageOffsetY - originY + bleed);
              const pageTileRight = Math.min(tileCanvasW, pageOffsetX + pageOutputWidth - originX + bleed);
              const pageTileBottom = Math.min(tileCanvasH, pageOffsetY + pageOutputHeight - originY + bleed);
              const pageTileW = Math.max(0, pageTileRight - pageTileX);
              const pageTileH = Math.max(0, pageTileBottom - pageTileY);
            if (pageTileW > 0 && pageTileH > 0) {
              ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            }
            ctx.restore();
            if (backgroundMode === "gradient" && pageTileW > 0 && pageTileH > 0) {
              const angle = (backgroundGradientAngle * Math.PI) / 180;
              const radius = Math.hypot(pageOutputWidth, pageOutputHeight) / 2;
              const gradient = ctx.createLinearGradient(
                pageOffsetX - originX + pageOutputWidth / 2 - Math.cos(angle) * radius + bleed,
                pageOffsetY - originY + pageOutputHeight / 2 - Math.sin(angle) * radius + bleed,
                pageOffsetX - originX + pageOutputWidth / 2 + Math.cos(angle) * radius + bleed,
                pageOffsetY - originY + pageOutputHeight / 2 + Math.sin(angle) * radius + bleed,
              );
              activeGradientColors.forEach((color, index) => gradient.addColorStop(index / (activeGradientColors.length - 1), color));
              ctx.fillStyle = gradient;
              ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            } else if (backgroundMode !== "gradient" && pageTileW > 0 && pageTileH > 0) {
              ctx.fillStyle = backgroundMode === "custom" ? exportBackground.color : "#ffffff";
              ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            }
          } else {
            if (exportBgMode === "poster") {
              if (backgroundMode === "gradient") {
                const angle = (backgroundGradientAngle * Math.PI) / 180;
                const radius = Math.hypot(pageOutputWidth, pageOutputHeight) / 2;
                const gradient = ctx.createLinearGradient(
                  pageOffsetX - originX + pageOutputWidth / 2 - Math.cos(angle) * radius + bleed,
                  pageOffsetY - originY + pageOutputHeight / 2 - Math.sin(angle) * radius + bleed,
                  pageOffsetX - originX + pageOutputWidth / 2 + Math.cos(angle) * radius + bleed,
                  pageOffsetY - originY + pageOutputHeight / 2 + Math.sin(angle) * radius + bleed,
                );
                activeGradientColors.forEach((color, index) => gradient.addColorStop(index / (activeGradientColors.length - 1), color));
                ctx.fillStyle = gradient;
              } else {
                ctx.fillStyle = background;
              }
              const pageTileX = pageOffsetX - originX + bleed;
              const pageTileY = pageOffsetY - originY + bleed;
              const pageTileW = Math.max(0, Math.min(actualTileW, pageOutputWidth) - (pageOffsetX - originX));
              const pageTileH = Math.max(0, Math.min(actualTileH, pageOutputHeight) - (pageOffsetY - originY));
              if (pageTileW > 0 && pageTileH > 0) {
                ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
              }
            } else if (exportBgMode === "white" || exportBgMode === "custom") {
              ctx.fillStyle = exportBgMode === "custom" ? exportBackground.color : "#ffffff";
              ctx.fillRect(0, 0, tileCanvasW, tileCanvasH);
            }
          }
          if (loadedBackground) {
            const coverScale = Math.max(pageOutputWidth / loadedBackground.width, pageOutputHeight / loadedBackground.height);
            const coverW = loadedBackground.width * coverScale;
            const coverH = loadedBackground.height * coverScale;
            const bgX = pageOffsetX - originX + (pageOutputWidth - coverW) / 2 + bleed;
            const bgY = pageOffsetY - originY + (pageOutputHeight - coverH) / 2 + bleed;
            ctx.save();
            ctx.beginPath();
            const pageTileX = pageOffsetX - originX + bleed;
            const pageTileY = pageOffsetY - originY + bleed;
            const pageTileW = Math.max(0, Math.min(actualTileW, pageOutputWidth) - (pageOffsetX - originX));
            const pageTileH = Math.max(0, Math.min(actualTileH, pageOutputHeight) - (pageOffsetY - originY));
            if (pageTileW > 0 && pageTileH > 0) {
              ctx.rect(pageTileX, pageTileY, pageTileW, pageTileH);
              ctx.clip();
              ctx.drawImage(loadedBackground, bgX, bgY, coverW, coverH);
            }
            ctx.restore();
          }
          if (exportBgMode === "poster" && backgroundOverlayEnabled && pageOutputWidth > 0 && pageOutputHeight > 0) {
            ctx.fillStyle = `rgba(0, 0, 0, ${backgroundOverlayOpacity / 100})`;
            const pageTileX = pageOffsetX - originX + bleed;
            const pageTileY = pageOffsetY - originY + bleed;
            const pageTileW = Math.max(0, Math.min(actualTileW, pageOutputWidth) - (pageOffsetX - originX));
            const pageTileH = Math.max(0, Math.min(actualTileH, pageOutputHeight) - (pageOffsetY - originY));
            if (pageTileW > 0 && pageTileH > 0) {
              ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            }
          }
        }

        for (let bandRow = 0; bandRow < rows; bandRow += 1) {
          const bandOriginY = bandRow * tileH;
          const bandActualH = Math.min(tileH, outputHeight - bandOriginY);

          const bandTiles = [];
          for (let col = 0; col < cols; col += 1) {
            const tileOriginX = col * tileW;
            const actualTileW = Math.min(tileW, outputWidth - tileOriginX);
            const tileCanvas = document.createElement("canvas");
            tileCanvas.width = Math.max(1, Math.ceil(actualTileW) + 2 * bleed);
            tileCanvas.height = Math.max(1, Math.ceil(bandActualH) + 2 * bleed);
            const tileCtx = tileCanvas.getContext("2d");

            drawTileBackground(tileCtx, tileCanvas.width, tileCanvas.height,
              tileOriginX, bandOriginY, actualTileW, bandActualH, bleed);

            outputObjects.forEach((object) => renderExportObject(object, {
              posterContext: tileCtx,
              outputObjects,
              loadedImages,
              loadedTextFillImages,
              groupClipMap,
              pageOffsetX,
              pageOutputWidth,
              pageOutputHeight,
              scaleX,
              scaleY,
              canvasRef,
              output: { width: actualTileW, height: bandActualH },
              tileOriginX,
              tileOriginY: bandOriginY,
              tileWidth: actualTileW,
              tileHeight: bandActualH,
              bleed,
            }));

            bandTiles.push({ ctx: tileCtx, actualW: actualTileW, originX: tileOriginX });
          }

          for (let localRow = 0; localRow < bandActualH; localRow += 1) {
            const scanline = new Uint8ClampedArray(outputWidth * 4);
            let offset = 0;
            for (const { ctx, actualW } of bandTiles) {
              const rowData = ctx.getImageData(bleed, bleed + localRow, actualW, 1).data;
              scanline.set(rowData, offset);
              offset += actualW * 4;
            }
            encoder.addScanline(new Uint8Array(scanline));
          }

          bandTiles.length = 0;
        }

        encoder.finish();
      }

      async function renderExportTilesStreamingJpeg({
        outputObjects,
        loadedImages,
        loadedTextFillImages,
        groupClipMap,
        pageOffsetX,
        pageOutputWidth,
        pageOutputHeight,
        scaleX,
        scaleY,
        canvasRef,
        outputWidth,
        outputHeight,
        tileW,
        tileH,
        bleed,
        exportBackground,
        backgroundMode,
        backgroundGradientAngle,
        activeGradientColors,
        backgroundOverlayEnabled,
        backgroundOverlayOpacity,
        workspaceExport,
        loadedBackground,
        colorMode,
        quality,
        renderingIntent,
        blackPointCompensation,
        cmykClient,
        profileBytes,
      }) {
        const encoder = await createStreamingJpegEncoder({
          width: outputWidth,
          height: outputHeight,
          quality,
          colorSpace: colorMode,
          loadMozjpeg: createBrowserMozjpegLoader(mozjpegWasmUrl),
        });

        const cols = Math.ceil(outputWidth / tileW);
        const rows = Math.ceil(outputHeight / tileH);

        function drawTileBackground(ctx, tileCanvasW, tileCanvasH, originX, originY, actualTileW, actualTileH, bleed) {
          const exportBgMode = getExportBackgroundMode("jpg", exportBackground.mode);
          ctx.fillStyle = "transparent";
          ctx.fillRect(0, 0, tileCanvasW, tileCanvasH);
          if (workspaceExport) {
            ctx.fillStyle = "#747c77";
            ctx.fillRect(0, 0, tileCanvasW, tileCanvasH);
            ctx.save();
            ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
            ctx.shadowBlur = Math.max(4, pageOutputWidth * 0.006);
            ctx.fillStyle = "#ffffff";
            const pageTileX = Math.max(0, pageOffsetX - originX + bleed);
            const pageTileY = Math.max(0, pageOffsetY - originY + bleed);
            const pageTileRight = Math.min(tileCanvasW, pageOffsetX + pageOutputWidth - originX + bleed);
            const pageTileBottom = Math.min(tileCanvasH, pageOffsetY + pageOutputHeight - originY + bleed);
            const pageTileW = Math.max(0, pageTileRight - pageTileX);
            const pageTileH = Math.max(0, pageTileBottom - pageTileY);
            if (pageTileW > 0 && pageTileH > 0) ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            ctx.restore();
            if (backgroundMode === "gradient" && pageTileW > 0 && pageTileH > 0) {
              const angle = (backgroundGradientAngle * Math.PI) / 180;
              const radius = Math.hypot(pageOutputWidth, pageOutputHeight) / 2;
              const gradient = ctx.createLinearGradient(
                pageTileX + pageTileW / 2 - Math.cos(angle) * radius,
                pageTileY + pageTileH / 2 - Math.sin(angle) * radius,
                pageTileX + pageTileW / 2 + Math.cos(angle) * radius,
                pageTileY + pageTileH / 2 + Math.sin(angle) * radius,
              );
              activeGradientColors.forEach((color, index) => gradient.addColorStop(index / (activeGradientColors.length - 1), color));
              ctx.fillStyle = gradient;
              ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            } else if (backgroundMode !== "gradient" && pageTileW > 0 && pageTileH > 0) {
              ctx.fillStyle = backgroundMode === "custom" ? exportBackground.color : "#ffffff";
              ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            }
          } else {
            if (exportBgMode === "poster") {
              if (backgroundMode === "gradient") {
                const angle = (backgroundGradientAngle * Math.PI) / 180;
                const radius = Math.hypot(pageOutputWidth, pageOutputHeight) / 2;
                const gradient = ctx.createLinearGradient(
                  pageOffsetX - originX + pageOutputWidth / 2 - Math.cos(angle) * radius + bleed,
                  pageOffsetY - originY + pageOutputHeight / 2 - Math.sin(angle) * radius + bleed,
                  pageOffsetX - originX + pageOutputWidth / 2 + Math.cos(angle) * radius + bleed,
                  pageOffsetY - originY + pageOutputHeight / 2 + Math.sin(angle) * radius + bleed,
                );
                activeGradientColors.forEach((color, index) => gradient.addColorStop(index / (activeGradientColors.length - 1), color));
                ctx.fillStyle = gradient;
              } else {
                ctx.fillStyle = background;
              }
              const pageTileX = pageOffsetX - originX + bleed;
              const pageTileY = pageOffsetY - originY + bleed;
              const pageTileW = Math.max(0, Math.min(actualTileW, pageOutputWidth) - (pageOffsetX - originX));
              const pageTileH = Math.max(0, Math.min(actualTileH, pageOutputHeight) - (pageOffsetY - originY));
              if (pageTileW > 0 && pageTileH > 0) ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
            } else if (exportBgMode === "white" || exportBgMode === "custom") {
              ctx.fillStyle = exportBgMode === "custom" ? exportBackground.color : "#ffffff";
              ctx.fillRect(0, 0, tileCanvasW, tileCanvasH);
            }
          }
          if (loadedBackground) {
            const coverScale = Math.max(pageOutputWidth / loadedBackground.width, pageOutputHeight / loadedBackground.height);
            const coverW = loadedBackground.width * coverScale;
            const coverH = loadedBackground.height * coverScale;
            const bgX = pageOffsetX - originX + (pageOutputWidth - coverW) / 2 + bleed;
            const bgY = pageOffsetY - originY + (pageOutputHeight - coverH) / 2 + bleed;
            ctx.save();
            ctx.beginPath();
            const pageTileX = pageOffsetX - originX + bleed;
            const pageTileY = pageOffsetY - originY + bleed;
            const pageTileW = Math.max(0, Math.min(actualTileW, pageOutputWidth) - (pageOffsetX - originX));
            const pageTileH = Math.max(0, Math.min(actualTileH, pageOutputHeight) - (pageOffsetY - originY));
            if (pageTileW > 0 && pageTileH > 0) {
              ctx.rect(pageTileX, pageTileY, pageTileW, pageTileH);
              ctx.clip();
              ctx.drawImage(loadedBackground, bgX, bgY, coverW, coverH);
            }
            ctx.restore();
          }
          if (exportBgMode === "poster" && backgroundOverlayEnabled && pageOutputWidth > 0 && pageOutputHeight > 0) {
            ctx.fillStyle = `rgba(0, 0, 0, ${backgroundOverlayOpacity / 100})`;
            const pageTileX = pageOffsetX - originX + bleed;
            const pageTileY = pageOffsetY - originY + bleed;
            const pageTileW = Math.max(0, Math.min(actualTileW, pageOutputWidth) - (pageOffsetX - originX));
            const pageTileH = Math.max(0, Math.min(actualTileH, pageOutputHeight) - (pageOffsetY - originY));
            if (pageTileW > 0 && pageTileH > 0) ctx.fillRect(pageTileX, pageTileY, pageTileW, pageTileH);
          }
        }

        for (let bandRow = 0; bandRow < rows; bandRow += 1) {
          const bandOriginY = bandRow * tileH;
          const bandActualH = Math.min(tileH, outputHeight - bandOriginY);

          const bandTiles = [];
          for (let col = 0; col < cols; col += 1) {
            const tileOriginX = col * tileW;
            const actualTileW = Math.min(tileW, outputWidth - tileOriginX);
            const tileCanvas = document.createElement("canvas");
            tileCanvas.width = Math.max(1, Math.ceil(actualTileW) + 2 * bleed);
            tileCanvas.height = Math.max(1, Math.ceil(bandActualH) + 2 * bleed);
            const tileCtx = tileCanvas.getContext("2d");

            drawTileBackground(tileCtx, tileCanvas.width, tileCanvas.height, tileOriginX, bandOriginY, actualTileW, bandActualH, bleed);

            outputObjects.forEach((object) => renderExportObject(object, {
              posterContext: tileCtx,
              outputObjects,
              loadedImages,
              loadedTextFillImages,
              groupClipMap,
              pageOffsetX,
              pageOutputWidth,
              pageOutputHeight,
              scaleX,
              scaleY,
              canvasRef,
              output: { width: actualTileW, height: bandActualH },
              tileOriginX,
              tileOriginY: bandOriginY,
              tileWidth: actualTileW,
              tileHeight: bandActualH,
              bleed,
            }));

            bandTiles.push({ ctx: tileCtx, actualW: actualTileW, originX: tileOriginX });
          }

          if (colorMode === "cmyk") {
            const rgbaBand = new Uint8ClampedArray(outputWidth * bandActualH * 4);
            for (let localRow = 0; localRow < bandActualH; localRow += 1) {
              let offset = localRow * outputWidth * 4;
              for (const { ctx, actualW } of bandTiles) {
                const rowData = ctx.getImageData(bleed, bleed + localRow, actualW, 1).data;
                rgbaBand.set(rowData, offset);
                offset += actualW * 4;
              }
            }
            for (let index = 3; index < rgbaBand.length; index += 4) {
              if (rgbaBand[index] !== 255) throw new Error("CMYK JPEG export requires an opaque raster. Enable a matte background and retry.");
            }
            const rgbBand = new Uint8Array(outputWidth * bandActualH * 3);
            for (let pixel = 0, from = 0, to = 0; pixel < outputWidth * bandActualH; pixel += 1, from += 4, to += 3) {
              rgbBand[to] = rgbaBand[from];
              rgbBand[to + 1] = rgbaBand[from + 1];
              rgbBand[to + 2] = rgbaBand[from + 2];
            }
            const result = await cmykClient.request("transform-cmyk-strip", {
              bytes: profileBytes,
              rgb: rgbBand,
              renderingIntent,
              blackPointCompensation,
            }, [rgbBand.buffer]);
            const cmykBand = new Uint8Array(result.cmyk);
            for (let localRow = 0; localRow < bandActualH; localRow += 1) {
              encoder.addScanline(cmykBand.subarray(localRow * outputWidth * 4, (localRow + 1) * outputWidth * 4));
            }
          } else {
            for (let localRow = 0; localRow < bandActualH; localRow += 1) {
              const scanline = new Uint8Array(outputWidth * 3);
              let offset = 0;
              for (const { ctx, actualW } of bandTiles) {
                const rowData = ctx.getImageData(bleed, bleed + localRow, actualW, 1).data;
                for (let x = 0; x < actualW; x += 1) {
                  scanline[offset] = rowData[x * 4];
                  scanline[offset + 1] = rowData[x * 4 + 1];
                  scanline[offset + 2] = rowData[x * 4 + 2];
                  offset += 3;
                }
              }
              encoder.addScanline(scanline);
            }
          }

          bandTiles.length = 0;
        }

        return encoder.finish();
      }

    if (exportBackground.__tileTestMode) {
        renderExportTiles({ tileW: exportBackground.tileW, tileH: exportBackground.tileH, bleed: tileBleed });
      } else {
        outputObjects.forEach((object) => renderExportObject(object, {
          posterContext: context,
          outputObjects,
          loadedImages,
          loadedTextFillImages,
          groupClipMap,
          pageOffsetX,
          pageOutputWidth,
          pageOutputHeight,
          scaleX,
          scaleY,
          canvasRef,
          output,
        }));
      }
      posterContext.restore();
      if (workspaceExport) {
        context.save();
        context.strokeStyle = "rgba(35, 44, 38, 0.28)";
        context.lineWidth = Math.max(1, pageOutputWidth / 3000);
        context.strokeRect(pageOffsetX, pageOffsetY, pageOutputWidth, pageOutputHeight);
        context.restore();
      }
      if (onRendered) {
        if (returnRenderedCanvas) {
          onRendered(output);
          return;
        }
        const preview = document.createElement("canvas");
        const previewScale = Math.min(1, 420 / output.width, 520 / output.height);
        preview.width = Math.max(1, Math.round(output.width * previewScale));
        preview.height = Math.max(1, Math.round(output.height * previewScale));
        preview.getContext("2d").drawImage(output, 0, 0, preview.width, preview.height);
        onRendered(preview.toDataURL("image/png"));
        return;
      }
      const mime = format === "jpg" || format === "pdf" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
      const quality = format === "jpg" ? (Number.isFinite(Number(exportBackground.quality)) ? Number(exportBackground.quality) : getJpegQuality(exportBackground.qualityKey)) : format === "pdf" ? 0.95 : format === "png" ? undefined : exportBackground.quality;
      const reportEncodingError = (encodingError) => {
        const error = new Error(encodingError.message || "The requested export could not be prepared.");
        if (onError) onError(error);
        else window.alert(error.message);
      };
      const deliverBlob = async (blob, cmyk = false) => {
        try {
          let downloadBlob = blob;
          if (cmyk) {
            const profileRecord = await readIccProfile(exportBackground.profileId);
            if (!profileRecord?.bytes) throw new Error("The selected CMYK ICC profile is unavailable. Import it again in Page Setup.");
            const image = context.getImageData(0, 0, output.width, output.height);
            const pixels = image.data;
            const result = await (await getCmykRasterClient()).request("encode-cmyk-jpeg", {
              bytes: profileRecord.bytes,
              pixels,
              width: output.width,
              height: output.height,
              renderingIntent: exportBackground.renderingIntent,
              blackPointCompensation: exportBackground.blackPointCompensation !== false,
              quality: Number(exportBackground.quality) * 100,
            }, [pixels.buffer]);
            let jpegBytes = addJpegResolutionMetadata(new Uint8Array(result.jpeg), Number(exportBackground.dpi) || printDpi);
            jpegBytes = addJpegIccProfile(jpegBytes, profileRecord.bytes);
            downloadBlob = new Blob([jpegBytes], { type: "image/jpeg" });
          } else if (format === "pdf") {
            const jpegBytes = new Uint8Array(await blob.arrayBuffer());
            const pdfBytes = createSinglePageJpegPdf({ jpegBytes, pixelWidth: output.width, pixelHeight: output.height, pageWidthPoints: physicalSize.widthIn * 72, pageHeightPoints: physicalSize.heightIn * 72 });
            downloadBlob = new Blob([pdfBytes], { type: "application/pdf" });
          } else if (format === "jpg" || format === "png") {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const densityBytes = format === "jpg"
              ? addJpegResolutionMetadata(bytes, Number(exportBackground.dpi) || printDpi)
              : addPngSrgbMetadata(addPngResolutionMetadata(bytes, Number(exportBackground.dpi) || printDpi));
            downloadBlob = new Blob([densityBytes], { type: format === "jpg" ? "image/jpeg" : "image/png" });
          }
          const safeName = (templateName || "qadri-poster").trim().replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "qadri-poster";
          const link = document.createElement("a");
          const url = URL.createObjectURL(downloadBlob);
          link.download = `${safeName}.${format}`;
          link.href = url;
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          if (typeof exportBackground.onComplete === "function") exportBackground.onComplete({ size: downloadBlob.size, format, colorMode: cmyk ? "cmyk" : "rgb" });
        } catch (encodingError) { reportEncodingError(encodingError); }
      };
      if (format === "jpg" && exportBackground.colorMode === "cmyk") {
        void deliverBlob(null, true);
        return;
      }
      output.toBlob(async (blob) => {
        if (!blob) {
          const error = new Error("The poster could not be encoded. Try a smaller canvas size.");
          if (onError) onError(error);
          else window.alert(error.message);
          return;
        }
        if (blob.type !== mime) {
          const error = new Error(`${format.toUpperCase()} export is not supported by this browser. Choose PNG or JPG instead.`);
          if (onError) onError(error);
          else window.alert(error.message);
          return;
        }
        await deliverBlob(blob);
      }, mime, quality);
    }).catch((renderError) => {
      const error = new Error(`Poster preview or export could not be rendered: ${renderError.message || "unknown rendering error"}`);
      if (onError) {
        onError(error);
      } else {
        window.alert(error.message);
      }
    });
  }

  if (import.meta.env.DEV && typeof window !== "undefined") window.__qpm_downloadPoster = downloadPoster;

  function buildPowerClipOverlay(container, content, editing) {
    const corners = powerClipImageCorners(content).map((corner) => powerClipPointToContainerLocal(container, corner.x, corner.y));
    const customViewBox = container.shape === "custom" ? (container.svgViewBox ?? [0, 0, 100, 100]) : [0, 0, 100, 100];
    const [viewX, viewY, viewWidth, viewHeight] = customViewBox;
    const local = corners.map((point) => container.shape === "custom"
      ? { x: viewX + point.x / 100 * viewWidth, y: viewY + point.y / 100 * viewHeight }
      : point);
    const matrix = [
      local[1].x - local[0].x,
      local[1].y - local[0].y,
      local[2].x - local[0].x,
      local[2].y - local[0].y,
      local[0].x,
      local[0].y,
    ];
    const naturalWidth = Math.max(1, content.naturalWidth ?? 100);
    const naturalHeight = Math.max(1, content.naturalHeight ?? 100);
    const sourceRect = content.crop ? cropRectToSource(content.crop, naturalWidth, naturalHeight) : { x: 0, y: 0, width: naturalWidth, height: naturalHeight };
    const clipId = `powerclip-${String(container.id).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
    const islamicMarkup = container.shape !== "custom" && !primitiveVectorShapes.includes(container.shape) ? getShapeClipMarkup(container.shape) : null;
    const displayWidth = ((content.width ?? 36) / 100) * fittedCanvas.width * canvasZoom * (window.devicePixelRatio || 1);
    return (
      <svg className="canvas-powerclip-overlay" viewBox={customViewBox.join(" ")} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            {container.shape === "rectangle" && <rect x="0" y="0" width="100" height="100" />}
            {container.shape === "ellipse" && <ellipse cx="50" cy="50" rx="49" ry="49" />}
            {container.shape === "polygon" && <polygon points={regularPolygonPoints(container.sides).map((point) => `${point.x},${point.y}`).join(" ")} />}
            {container.shape === "custom" && <path d={container.svgPathData ?? pathToSvg(container.paths ?? [])} transform={container.svgTransform ? `matrix(${container.svgTransform.join(" ")})` : undefined} clipRule="evenodd" />}
            {container.shape !== "custom" && !primitiveVectorShapes.includes(container.shape) && (islamicMarkup
              ? <g dangerouslySetInnerHTML={{ __html: islamicMarkup }} />
              : <rect x="0" y="0" width="100" height="100" />)}
          </clipPath>
        </defs>
        <g clipPath={editing ? undefined : `url(#${clipId})`}>
          <g transform={`matrix(${matrix.join(" ")})`} opacity={(content.opacity ?? 100) / 100}>
            <svg width="1" height="1" viewBox={`${sourceRect.x} ${sourceRect.y} ${sourceRect.width} ${sourceRect.height}`} preserveAspectRatio="none">
              <image href={resolveDisplayImageSource(content.src, displayWidth)} x={sourceRect.x} y={sourceRect.y} width={sourceRect.width} height={sourceRect.height} preserveAspectRatio="none" style={{ filter: imageFiltersToCss(content.imageFilters) }} />
            </svg>
          </g>
        </g>
      </svg>
    );
  }

  function buildPowerClipForegroundOutline(object) {
    if (object.type !== "shape") return null;
    const stroke = Boolean(object.strokeEnabled);
    const strokeColor = object.strokeColor ?? "#17352c";
    const strokeOpacity = (object.strokeOpacity ?? 100) / 100;
    const strokeWidth = object.strokeWidth ?? 2;
    const vectorEffect = "none";
    const customMarkup = object.shape === "custom" ? cachedCustomPathData(object) : null;
    return (
      <svg className="canvas-powerclip-foreground-outline" viewBox={object.shape === "custom" ? (object.svgViewBox ?? [0, 0, 100, 100]).join(" ") : "0 0 100 100"} preserveAspectRatio="none" aria-hidden="true">
        {primitiveVectorShapes.includes(object.shape) && <>
          {object.effectStrokeEnabled && <>
            {object.shape === "rectangle" && <rect x="0" y="0" width="100" height="100" fill="none" stroke={object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} vectorEffect={vectorEffect} />}
            {object.shape === "ellipse" && <ellipse cx="50" cy="50" rx="49" ry="49" fill="none" stroke={object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} vectorEffect={vectorEffect} />}
            {object.shape === "polygon" && <polygon points={regularPolygonPoints(object.sides).map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke={object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} vectorEffect={vectorEffect} />}
          </>}
          {stroke && <>
            {object.shape === "rectangle" && <rect x="0" y="0" width="100" height="100" fill="none" stroke={strokeColor} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} vectorEffect={vectorEffect} />}
            {object.shape === "ellipse" && <ellipse cx="50" cy="50" rx="49" ry="49" fill="none" stroke={strokeColor} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} vectorEffect={vectorEffect} />}
            {object.shape === "polygon" && <polygon points={regularPolygonPoints(object.sides).map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke={strokeColor} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} vectorEffect={vectorEffect} />}
          </>}
        </>}
        {object.shape === "custom" && <>
          {object.effectStrokeEnabled && <path d={customMarkup} transform={object.svgTransform ? `matrix(${object.svgTransform.join(" ")})` : undefined} fill="none" stroke={object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} strokeLinecap={object.strokeLineCap} strokeLinejoin={object.strokeLineJoin} vectorEffect={object.svgImported ? "none" : vectorEffect} />}
          {stroke && <path d={customMarkup} transform={object.svgTransform ? `matrix(${object.svgTransform.join(" ")})` : undefined} fill="none" stroke={strokeColor} strokeOpacity={object.svgImported ? object.strokeOpacity : strokeOpacity} strokeWidth={strokeWidth} strokeLinecap={object.strokeLineCap} strokeLinejoin={object.strokeLineJoin} vectorEffect={object.svgImported ? "none" : vectorEffect} />}
        </>}
        {islamicShapes.some((shape) => shape.id === object.shape) && <ShapeArtwork shape={object.shape} color={object.color} className="canvas-powerclip-shape-outline" strokeOnly />}
      </svg>
    );
  }

  function renderCanvasObject(sourceObject, interactive) {
    return buildCanvasObject(sourceObject, interactive);
  }

  function buildCanvasObject(sourceObject, interactive) {
    const object = colorSettings.mode === "cmyk" ? applyProofColors(sourceObject, proofColors, cmykDisplayColors) : sourceObject;
    const vectorShape = object.type === "shape" && (object.shape === "custom" || primitiveVectorShapes.includes(object.shape) || islamicShapes.some((shape) => shape.id === object.shape));
    const imageCrop = object.type === "image" && object.crop ? normalizeCropRect(object.crop) : null;
    const imageAspectRatio = imageCrop
      ? getCroppedImageAspectRatio(imageCrop, object.naturalWidth ?? 1, object.naturalHeight ?? 1)
      : undefined;
    const objectClip = object.clip ? normalizeCropRect(object.clip) : null;
    const imageClipPolygon = object.type === "image" ? object.imageClipPolygon : null;
    const editingImageNode = object.type === "image" && activeTool === "node" && object.id === imageNodeEditId;
    const activePolygon = editingImageNode ? imagePolygonDraft : imageClipPolygon;
    const imageBoundaryPath = activePolygon && activePolygon.length >= 2
      ? activePolygon.map(function(point, i) { var p = (i === 0 ? "M " : "L ") + point.x + " " + point.y; return p; }).join(" ") + " Z"
      : "";
    const bothClips = !editingImageNode && objectClip && imageClipPolygon && imageClipPolygon.length >= 3;
    const objectClip100 = objectClip ? { x: objectClip.x * 100, y: objectClip.y * 100, width: objectClip.width * 100, height: objectClip.height * 100 } : null;
    const effectiveClipPolygon = bothClips ? intersectRectPolygon(objectClip100, imageClipPolygon) : null;
    const clipPolygon = effectiveClipPolygon ?? (activePolygon && activePolygon.length >= 3 ? activePolygon : imageClipPolygon);
    const clipPath = clipPolygon && clipPolygon.length >= 3
      ? `polygon(${clipPolygon.map((point) => `${point.x}% ${point.y}%`).join(", ")})`
      : objectClip
        ? `inset(${objectClip.y * 100}% ${(1 - objectClip.x - objectClip.width) * 100}% ${(1 - objectClip.y - objectClip.height) * 100}% ${objectClip.x * 100}%)`
        : undefined;
    const transparencyMasks = [...(object.transparencyMasks ?? []), ...(object.transparencyMask ? [object.transparencyMask] : [])];
    const gradientMask = transparencyMasks.map(transparencyCss).filter(Boolean).join(", ");
    const sourceMask = object.type === "image" ? imageMaskSvg(object.alphaMask) : null;
    const maskImages = [gradientMask, sourceMask].filter(Boolean).join(", ") || undefined;
    const selected = interactive && selectedIdSet.has(object.id) && (!object.groupId || groupEditMode);
    const groupSelection = interactive && object.type === "group" && selectedIdSet.has(object.id);
    const customPathData = object.shape === "custom" ? cachedCustomPathData(object) : null;
    const effectId = `${interactive ? "control" : "art"}-${String(object.id).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
    const shapeGradientId = `shape-gradient-${effectId}`;
    const shapeGradientStops = object.fillMode === "gradient" ? getObjectGradientStops(object) : [];
    const hasImageEffects = object.type === "image" && (object.imageOutlineEnabled || object.imageShadowEnabled || object.imageInnerShadowEnabled);
    const estimatedWidth = object.type === "text"
      ? Math.max(16, String(object.text ?? "").length * (object.fontSize ?? 32) * 0.58)
      : object.type === "image" || vectorShape || object.type === "group"
        ? fittedCanvas.width * (object.width ?? 36) / 100
        : object.width ?? 140;
    const estimatedHeight = object.type === "text"
      ? Math.max(16, (object.fontSize ?? 32) * 1.25)
      : object.type === "image"
        ? object.height != null && Number.isFinite(Number(object.height)) && Number(object.height) > 0
          ? fittedCanvas.height * Number(object.height) / 100
          : estimatedWidth * ((object.naturalHeight ?? 1) / Math.max(1, object.naturalWidth ?? 1))
        : vectorShape || object.type === "group"
          ? fittedCanvas.height * (object.height ?? 36) / 100
          : object.height ?? 16;
    const resizeHandleSize = Math.max(14, Math.min(44, estimatedWidth * canvasZoom * 0.28, estimatedHeight * canvasZoom * 0.28));
    if (object.type === "image" && object.powerClipContainerId) {
      const clipContainer = findFlattenedObject(objects, object.powerClipContainerId);
      if (clipContainer?.powerClipImageId === object.id && (!interactive || object.powerClipContainerId !== powerClipEditContainerId)) return null;
    }
    let powerClipOverlay = null;
    let powerClipForegroundOutline = null;
    if (!interactive && object.powerClipImageId && isPowerClipContainer(object)) {
      const clipContent = findFlattenedObject(objects, object.powerClipImageId);
      if (clipContent?.type === "image" && clipContent.powerClipContainerId === object.id) {
        powerClipOverlay = buildPowerClipOverlay(object, clipContent, object.id === powerClipEditContainerId);
        powerClipForegroundOutline = buildPowerClipForegroundOutline(object);
      }
    }
    return (
      <div
        key={`${interactive ? "control" : "art"}-${object.id}`}
        data-object-id={object.id}
        data-group-id={object.type === "group" ? object.id : undefined}
        className={`canvas-object ${interactive ? "canvas-control-object" : "canvas-art-object"}${selected ? " is-selected" : ""}${object.type === "group" ? " is-group-container" : ""}`}
        style={{
          left: `${object.x}%`,
          top: `${object.y}%`,
          width: object.type === "image" ? `${object.width ?? 36}%` : vectorShape || object.type === "group" ? `${object.width}%` : undefined,
          height: object.type === "image"
            ? object.height != null && Number.isFinite(Number(object.height)) && Number(object.height) > 0
              ? `${object.height}%`
              : `${estimatedHeight}px`
            : vectorShape || object.type === "group" ? `${object.height}%` : undefined,
          aspectRatio: imageAspectRatio,
          transform: `translate(-50%, -50%) rotate(${object.rotation ?? 0}deg)`,
          transformOrigin: `${object.pivotX ?? 50}% ${object.pivotY ?? 50}%`,
        }}
        onPointerDown={interactive && object.type !== "group" ? (event) => moveObject(event, object) : undefined}
        onContextMenu={interactive ? (event) => handleObjectContextMenu(event, object) : undefined}
        onDoubleClick={interactive && object.type !== "group" ? (event) => {
          if (activeTool === "node" && object.shape === "custom") {
            event.preventDefault();
            event.stopPropagation();
            insertNodeAtPoint(object, event);
            return;
          }
          if (isPowerClipContainer(object) && object.powerClipImageId) {
            event.preventDefault();
            event.stopPropagation();
            enterPowerClipEdit(object);
          }
        } : undefined}
        onClick={interactive && object.type !== "group" && ["select", "multi", "node", "envelope"].includes(activeTool) ? (event) => {
          event.stopPropagation();
          if (powerClipPlacementImageId) return;
          if (event.target.closest(".rotation-handle, .pivot-handle, .skew-handle, .resize-handle")) return;
          const rawTargetId = object.groupId && !groupEditMode ? object.groupId : object.id;
          const contourRoot = findContourRoot(objects, rawTargetId);
          const blendRoot = findBlendRoot(objects, rawTargetId);
          const liveRoot = blendRoot ?? contourRoot;
          // Ctrl/Cmd+click on a blend endpoint selects just that endpoint for independent editing.
          if (blendRoot && (event.ctrlKey || event.metaKey)) {
            if (object.id === blendRoot.id) selectObject(blendRoot.id);
            else if (object.id === blendRoot.blendTargetId) selectObject(blendRoot.blendTargetId);
            else selectObject(blendRoot.id, true);
            return;
          }
          const targetId = liveRoot ? liveRoot.id : rawTargetId;
          if (event.shiftKey || event.ctrlKey || event.metaKey || activeTool === "multi") selectObject(targetId, true);
          else if (selectedId !== targetId || selectedIds.length !== 1) {
            if (!movedDuringDragRef.current) { selectObject(targetId); clickCountRef.current = 0; }
          } else {
            // Toggle rotation mode on second click of same object
            if (isPowerClipContainer(object) && object.powerClipImageId) return;
            clickCountRef.current += 1;
            if (clickCountRef.current >= 2) { setRotationMode((prev) => !prev); clickCountRef.current = 0; }
          }
        } : undefined}
      >
        <div className={`canvas-object-content${object.type === "image" ? " canvas-object-content--image" : ""}${vectorShape ? " canvas-object-content--vector" : ""}`} style={{
          transform: `scale(${object.flipHorizontal ? -1 : 1}, ${object.flipVertical ? -1 : 1})`,
          opacity: (object.opacity ?? 100) / 100,
          maskImage: maskImages,
          WebkitMaskImage: maskImages,
          maskSize: maskImages ? "100% 100%" : undefined,
          WebkitMaskSize: maskImages ? "100% 100%" : undefined,
          maskRepeat: maskImages ? "no-repeat" : undefined,
          WebkitMaskRepeat: maskImages ? "no-repeat" : undefined,
          maskComposite: transparencyMasks.length && sourceMask ? "intersect" : undefined,
          WebkitMaskComposite: transparencyMasks.length && sourceMask ? "source-in" : undefined,
          filter: hasImageEffects ? `url(#image-effects-${effectId})` : undefined,
          clipPath: editingImageNode ? undefined : clipPath,
          WebkitClipPath: editingImageNode ? undefined : clipPath,
        }}>
          {object.type === "text" && object.innerShadowEnabled && <svg className="effect-filter-definitions" aria-hidden="true" width="0" height="0"><defs><filter id={`text-inner-${effectId}`} x="-30%" y="-30%" width="160%" height="160%" colorInterpolationFilters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation={(object.innerShadowBlur ?? 6) / 2} result="text-inner-blur" /><feOffset in="text-inner-blur" dx={object.innerShadowOffsetX ?? 2} dy={object.innerShadowOffsetY ?? 2} result="text-inner-offset" /><feComposite in="SourceAlpha" in2="text-inner-offset" operator="out" result="text-inner-edge" /><feFlood floodColor={object.innerShadowColor ?? "#000000"} floodOpacity={(object.innerShadowOpacity ?? 55) / 100} result="text-inner-color" /><feComposite in="text-inner-color" in2="text-inner-edge" operator="in" result="text-inner-shadow" /><feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="text-inner-shadow" /></feMerge></filter></defs></svg>}
          {hasImageEffects && <svg className="effect-filter-definitions" aria-hidden="true" width="0" height="0"><defs><filter id={`image-effects-${effectId}`} x="-80%" y="-80%" width="260%" height="260%" colorInterpolationFilters="sRGB">
            {object.imageShadowEnabled && <><feGaussianBlur in="SourceAlpha" stdDeviation={(object.imageShadowBlur ?? 8) / 2} result="image-shadow-blur" /><feOffset in="image-shadow-blur" dx={object.imageShadowOffsetX ?? 2} dy={object.imageShadowOffsetY ?? 3} result="image-shadow-offset" /><feFlood floodColor={object.imageShadowColor ?? "#000000"} floodOpacity={(object.imageShadowOpacity ?? 55) / 100} result="image-shadow-color" /><feComposite in="image-shadow-color" in2="image-shadow-offset" operator="in" result="image-outer-shadow" /></>}
            {object.imageOutlineEnabled && <><feMorphology in="SourceAlpha" operator="dilate" radius={object.imageOutlineWidth ?? 2} result="image-outline-mask" /><feFlood floodColor={object.imageOutlineColor ?? "#ffffff"} result="image-outline-color" /><feComposite in="image-outline-color" in2="image-outline-mask" operator="in" result="image-outline" /></>}
            {object.imageInnerShadowEnabled && <><feGaussianBlur in="SourceAlpha" stdDeviation={(object.imageInnerShadowBlur ?? 6) / 2} result="image-inner-blur" /><feOffset in="image-inner-blur" dx={object.imageInnerShadowOffsetX ?? 2} dy={object.imageInnerShadowOffsetY ?? 2} result="image-inner-offset" /><feComposite in="SourceAlpha" in2="image-inner-offset" operator="out" result="image-inner-edge" /><feFlood floodColor={object.imageInnerShadowColor ?? "#000000"} floodOpacity={(object.imageInnerShadowOpacity ?? 55) / 100} result="image-inner-color" /><feComposite in="image-inner-color" in2="image-inner-edge" operator="in" result="image-inner-shadow" /></>}
            <feMerge>{object.imageShadowEnabled && <feMergeNode in="image-outer-shadow" />}{object.imageOutlineEnabled && <feMergeNode in="image-outline" />}<feMergeNode in="SourceGraphic" />{object.imageInnerShadowEnabled && <feMergeNode in="image-inner-shadow" />}</feMerge>
          </filter></defs></svg>}
          {object.type === "text" && <span className="canvas-text" data-object-id={object.id} dir={object.direction ?? "auto"} style={getTextTypographyStyle(object)}>
            <span className="canvas-text-layer canvas-text-shadow" dir={object.direction ?? "auto"} aria-hidden="true" style={getTextShadowPreviewStyle(object)}>{object.text}</span>
            <span className="canvas-text-layer canvas-text-outline" dir={object.direction ?? "auto"} aria-hidden="true" style={getTextStrokeStyle(object)}>{object.text}</span>
            <span className="canvas-text-layer canvas-text-fill" dir={object.direction ?? "auto"} style={{ ...getTextPreviewStyle({ ...object, strokeEnabled: false, shadowEnabled: false, glowEnabled: false, opacity: 100 }), WebkitTextStroke: "0 transparent", paintOrder: "normal", filter: object.innerShadowEnabled ? `url(#text-inner-${effectId})` : undefined }}>{object.text}</span>
          </span>}
          {vectorShape && primitiveVectorShapes.includes(object.shape) && <svg className="canvas-vector-shape canvas-primitive-vector" viewBox="0 0 100 100" preserveAspectRatio="none">
            {shapeGradientStops.length > 0 && <defs>{gradientSvgDefs(object, shapeGradientId)}</defs>}
            {object.effectStrokeEnabled && object.shape === "rectangle" && <rect x="0" y="0" width="100" height="100" fill="none" stroke={powerClipForegroundOutline ? "none" : object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} vectorEffect="none" />}
            {object.effectStrokeEnabled && object.shape === "ellipse" && <ellipse cx="50" cy="50" rx="49" ry="49" fill="none" stroke={powerClipForegroundOutline ? "none" : object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} vectorEffect="none" />}
            {object.effectStrokeEnabled && object.shape === "polygon" && <polygon points={regularPolygonPoints(object.sides).map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke={powerClipForegroundOutline ? "none" : object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} vectorEffect="none" />}
            {object.shape === "rectangle" && <rect x="0" y="0" width="100" height="100" fill={object.fillEnabled === false ? "none" : object.fillMode === "gradient" ? `url(#${shapeGradientId})` : object.color} fillOpacity={(object.fillOpacity ?? 100) / 100} stroke={powerClipForegroundOutline ? "none" : object.strokeEnabled ? object.strokeColor ?? "#17352c" : "none"} strokeOpacity={(object.strokeOpacity ?? 100) / 100} strokeWidth={object.strokeWidth ?? 2} vectorEffect="none" />}
            {object.shape === "ellipse" && <ellipse cx="50" cy="50" rx="49" ry="49" fill={object.fillEnabled === false ? "none" : object.fillMode === "gradient" ? `url(#${shapeGradientId})` : object.color} fillOpacity={(object.fillOpacity ?? 100) / 100} stroke={powerClipForegroundOutline ? "none" : object.strokeEnabled ? object.strokeColor ?? "#17352c" : "none"} strokeOpacity={(object.strokeOpacity ?? 100) / 100} strokeWidth={object.strokeWidth ?? 2} vectorEffect="none" />}
            {object.shape === "polygon" && <polygon points={regularPolygonPoints(object.sides).map((point) => `${point.x},${point.y}`).join(" ")} fill={object.fillEnabled === false ? "none" : object.fillMode === "gradient" ? `url(#${shapeGradientId})` : object.color} fillOpacity={(object.fillOpacity ?? 100) / 100} stroke={powerClipForegroundOutline ? "none" : object.strokeEnabled ? object.strokeColor ?? "#17352c" : "none"} strokeOpacity={(object.strokeOpacity ?? 100) / 100} strokeWidth={object.strokeWidth ?? 2} vectorEffect="none" />}
          </svg>}
          {vectorShape && !primitiveVectorShapes.includes(object.shape) && <ShapeArtwork shape={object.shape} color={object.color} className="canvas-vector-shape" suppressStroke={Boolean(powerClipForegroundOutline)} />}
          {object.shape === "custom" && <svg className="canvas-vector-shape canvas-custom-vector" viewBox={(object.svgViewBox ?? [0, 0, 100, 100]).join(" ")} preserveAspectRatio="none">
            {shapeGradientStops.length > 0 && <defs>{gradientSvgDefs(object, shapeGradientId)}</defs>}
            {object.effectStrokeEnabled && <path d={customPathData} transform={object.svgTransform ? `matrix(${object.svgTransform.join(" ")})` : undefined} fill="none" stroke={powerClipForegroundOutline ? "none" : object.effectStrokeColor ?? "#17352c"} strokeOpacity={(object.effectStrokeOpacity ?? 100) / 100} strokeWidth={object.effectStrokeWidth ?? 2} strokeLinecap={object.strokeLineCap} strokeLinejoin={object.strokeLineJoin} vectorEffect="none" />}
            <path d={customPathData} transform={object.svgTransform ? `matrix(${object.svgTransform.join(" ")})` : undefined} fill={object.fillEnabled === false ? "none" : object.fillMode === "gradient" ? `url(#${shapeGradientId})` : object.color ?? "#d5ad62"} fillOpacity={object.svgImported ? object.fillOpacity : (object.fillOpacity ?? 100) / 100} fillRule={object.fillRule ?? "evenodd"} stroke={powerClipForegroundOutline ? "none" : object.strokeEnabled ? object.strokeColor ?? "#17352c" : "none"} strokeOpacity={object.svgImported ? object.strokeOpacity : (object.strokeOpacity ?? 100) / 100} strokeWidth={object.strokeWidth ?? 1} strokeLinecap={object.strokeLineCap} strokeLinejoin={object.strokeLineJoin} vectorEffect="none" />
          </svg>}
          {powerClipOverlay}
          {powerClipForegroundOutline}
          {object.type === "shape" && !vectorShape && <span className={`canvas-shape shape-${object.shape ?? "line"}`} style={{ width: `${object.width ?? 140}px`, height: `${object.height ?? 16}px`, backgroundColor: object.shape === "circle-outline" ? "transparent" : object.color, borderColor: object.color }} />}
          {object.type === "image" && (imageCrop ? <div className="canvas-image-viewport" style={{ aspectRatio: imageAspectRatio, clipPath: editingImageNode ? clipPath : undefined, WebkitClipPath: editingImageNode ? clipPath : undefined, width: `${estimatedWidth * canvasZoom}px`, height: `${estimatedHeight * canvasZoom}px`, transform: `scale(${1 / canvasZoom})`, transformOrigin: '0 0' }}>
            <img className="canvas-image canvas-image--cropped" src={resolveDisplayImageSource(object.src, estimatedWidth * canvasZoom * (window.devicePixelRatio || 1))} alt="Cropped poster element" decoding="async" style={{ left: `${-imageCrop.x / imageCrop.width * 100}%`, top: `${-imageCrop.y / imageCrop.height * 100}%`, width: `${100 / imageCrop.width}%`, height: `${100 / imageCrop.height}%`, filter: imageFiltersToCss(object.imageFilters) }} />
          </div> : <img className="canvas-image" src={resolveDisplayImageSource(object.src, estimatedWidth * canvasZoom * (window.devicePixelRatio || 1))} alt="Uploaded poster element" decoding="async" style={{ width: `${estimatedWidth * canvasZoom}px`, height: `${estimatedHeight * canvasZoom}px`, transform: `scale(${1 / canvasZoom})`, transformOrigin: '0 0', filter: imageFiltersToCss(object.imageFilters), clipPath: editingImageNode ? clipPath : undefined, WebkitClipPath: editingImageNode ? clipPath : undefined }} />)}
          {object.type === "image" && activeTool === "node" && object.id === imageNodeEditId && imagePolygonDraft && <>
            <svg className="image-node-boundary" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ pointerEvents: "none" }}>
              <path d={imageBoundaryPath} fill="none" stroke="#176b4d" strokeWidth="1.5" strokeDasharray="6 4" opacity={0.8} />
            </svg>
            {imagePolygonDraft.map((point, index) => {
              const active = index === imageNodeIndex;
              const isSelected = selectedImageNodeIds.includes(index);
              return (
                <button
                  key={index}
                  type="button"
                  className={"image-node image-node--" + index + " " + (active || isSelected ? "image-node--active" : "") + " " + (isSelected ? "image-node--selected" : "")}
                  aria-label={"Image corner node " + (index + 1)}
                  title={active ? "Active corner node" : isSelected ? "Selected node (drag to move with others)" : "Drag to reshape image boundary"}
                  data-node-index={index}
                  style={{
                    left: point.x + "%",
                    top: point.y + "%",
                    "--inverse-canvas-zoom": 1 / canvasZoom,
                  }}
                  onPointerDown={(event) => beginImageNodeDrag(event, index)}
                  onDoubleClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    deleteImageNodeAt(index);
                  }}
                ><span className="image-node-visual" aria-hidden="true" /></button>
              );
            })}
            <div className="image-node-boundary-hit" onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const canvas = canvasRef.current;
              const bounds = canvas?.getBoundingClientRect();
              if (!bounds) return;
              const objectElement = event.currentTarget.closest(".canvas-control-object");
              if (!objectElement) return;
              const centerX = bounds.left + (object.x / 100) * bounds.width;
              const centerY = bounds.top + (object.y / 100) * bounds.height;
              const dx = event.clientX - centerX;
              const dy = event.clientY - centerY;
              const radians = -((object.rotation ?? 0) * Math.PI) / 180;
              const rotatedX = dx * Math.cos(radians) - dy * Math.sin(radians);
              const rotatedY = dx * Math.sin(radians) + dy * Math.cos(radians);
              const width = objectElement.offsetWidth * canvasZoom;
              const height = objectElement.offsetHeight * canvasZoom;
              const cx = (rotatedX * (object.flipHorizontal ? -1 : 1) / width + 0.5) * 100;
              const cy = (rotatedY * (object.flipVertical ? -1 : 1) / height + 0.5) * 100;
              if (imagePolygonDraft.length >= 2) {
                let best = null;
                for (let i = 0; i < imagePolygonDraft.length; i++) {
                  const first = imagePolygonDraft[i];
                  const second = imagePolygonDraft[(i + 1) % imagePolygonDraft.length];
                  const dx = second.x - first.x;
                  const dy = second.y - first.y;
                  const t = Math.max(0, Math.min(1, ((cx - first.x) * dx + (cy - first.y) * dy) / (dx * dx + dy * dy)));
                  const px = first.x + dx * t;
                  const py = first.y + dy * t;
                  const dist = Math.hypot(cx - px, cy - py);
                  if (!best || dist < best.distance) best = { segmentIndex: i, t: t, distance: dist };
                }
                if (best && best.distance < 8) {
                  addImageNodeAtSegment(best.segmentIndex, best.t);
                }
              }
            }} />
          </>}
        </div>
        {selected && !object.locked && !rotationMode && activeTool !== "node" && activeTool !== "interactiveFill" && resizeCorners.map((corner) => (
          <button
            key={corner.id}
            type="button"
            className={`resize-handle resize-handle--${corner.id}`}
            style={{ "--inverse-canvas-zoom": 1 / canvasZoom, "--resize-handle-size": `${resizeHandleSize}px` }}
            data-resize-corner={corner.id}
            aria-label={`Resize selected ${object.type} from ${corner.label}`}
            onPointerDown={(event) => resizeObject(event, object, corner)}
          ><span className="resize-handle-visual" aria-hidden="true" /></button>
        ))}
        {interactive && selected && rotationMode && (<>
        {interactive && selected && rotationMode && (<div className="rotation-angle-display">{Math.round(rotationAngle ?? 0)}&deg;</div>)}
          {["top-left", "top-right", "bottom-left", "bottom-right"].map((corner) => <button key={corner} type="button" className={`rotation-handle rotation-handle--${corner}`} style={{ "--inverse-canvas-zoom": 1 / canvasZoom }} aria-label={`Rotate selected object from ${corner}`} onPointerDown={(event) => beginRotation(event, object)}><svg className="rotation-handle-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 8.5A8 8 0 1 0 20 13" /><path d="M15.5 8.5h4v-4" /></svg></button>)}
        </>)}
        {interactive && selected && rotationMode && (<button type="button" className="pivot-handle" style={{ left: `${object.pivotX ?? 50}%`, top: `${object.pivotY ?? 50}%`, "--inverse-canvas-zoom": 1 / canvasZoom }} aria-label="Move rotation pivot" onPointerDown={(event) => beginPivotDrag(event, object)}><span className="pivot-handle-visual" aria-hidden="true" /></button>)}
        {interactive && selected && rotationMode && (<button type="button" className="skew-handle skew-handle--horizontal" style={{ "--inverse-canvas-zoom": 1 / canvasZoom }} aria-label="Skew horizontally" onPointerDown={(event) => beginSkew(event, object, "horizontal")}><span className="rotation-handle-visual" aria-hidden="true" /></button>)}
        {interactive && selected && rotationMode && (<button type="button" className="skew-handle skew-handle--vertical" style={{ "--inverse-canvas-zoom": 1 / canvasZoom }} aria-label="Skew vertically" onPointerDown={(event) => beginSkew(event, object, "vertical")}><span className="rotation-handle-visual" aria-hidden="true" /></button>)}
        {interactive && object.type === "group" && groupSelection && <div className="group-selection-outline" data-group-id={object.id} onPointerDown={(event) => moveObject(event, object)}>
          {resizeCorners.map((corner) => <button key={corner.id} type="button" className={`resize-handle resize-handle--${corner.id}`} style={{ "--inverse-canvas-zoom": 1 / canvasZoom, "--resize-handle-size": `${resizeHandleSize}px` }} data-resize-corner={corner.id} aria-label={`Resize group from ${corner.label}`} onPointerDown={(event) => resizeGroup(event, object, corner)}><span className="resize-handle-visual" aria-hidden="true" /></button>)}
        </div>}
        {interactive && selected && object.shape === "custom" && activeTool === "node" && <svg className="vector-node-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ transform: `scale(${object.flipHorizontal ? -1 : 1}, ${object.flipVertical ? -1 : 1})`, pointerEvents: "all" }}>
          <rect className="vector-node-boundary-hit" x="0" y="0" width="100" height="100" fill="transparent" onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            insertNodeAtPoint(object, event);
          }} />
          {(object.paths ?? []).map((path, pathIndex) => {
            const pathNodes = path.nodes;
            if (pathNodes.length === 0) return null;
            const pathData = pathNodes.map((node, i) => { var p = (i === 0 ? "M " : "L ") + node.x + " " + node.y; return p; }).join(" ") + (path.closed ? " Z" : "");
            return <g key={pathIndex}>
              <path d={pathData} fill="none" stroke="#176b4d" strokeWidth="1" strokeDasharray="4 4" opacity={0.6} pointerEvents="none" />
              {pathNodes.map((node, nodeIndex) => {
                const id = pathIndex + ":" + nodeIndex;
                const isSelected = selectedVectorNodeIds.includes(id);
                return <g key={nodeIndex}>
                  {node.out && (node.out.x || node.out.y) && <><line x1={node.x} y1={node.y} x2={node.x + node.out.x} y2={node.y + node.out.y} /><circle className="vector-node-handle" cx={node.x + node.out.x} cy={node.y + node.out.y} r="2" onPointerDown={(event) => beginNodeDrag(event, object, pathIndex, nodeIndex, "out")} /></>}
                  {node.in && (node.in.x || node.in.y) && <><line x1={node.x} y1={node.y} x2={node.x + node.in.x} y2={node.y + node.in.y} /><circle className="vector-node-handle" cx={node.x + node.in.x} cy={node.y + node.in.y} r="2" onPointerDown={(event) => beginNodeDrag(event, object, pathIndex, nodeIndex, "in")} /></>}
                  <circle className={"vector-node" + (isSelected || selectedNodeIndex === nodeIndex ? " is-active" : "") + " " + (isSelected ? "vector-node--selected" : "")} data-path-index={pathIndex} data-node-index={nodeIndex} cx={node.x} cy={node.y} r="2.5" onPointerDown={(event) => beginNodeDrag(event, object, pathIndex, nodeIndex)} onDoubleClick={(event) => { event.preventDefault(); event.stopPropagation(); deleteVectorNodeAt(pathIndex, nodeIndex); }} />
                </g>;
              })}
            </g>;
          })}
        </svg>}
        {interactive && selected && object.shape === "custom" && activeTool === "envelope" && envelopePoints && <svg className="envelope-node-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ transform: `scale(${object.flipHorizontal ? -1 : 1}, ${object.flipVertical ? -1 : 1})` }}>
          <polygon points={envelopePoints.map((point) => `${point.x},${point.y}`).join(" ")} />
          {envelopePoints.map((point, index) => <circle key={index} className="envelope-node" cx={point.x} cy={point.y} r="3" aria-label={`Envelope corner ${index + 1}`} onPointerDown={(event) => beginEnvelopeHandle(event, object, index)} />)}
        </svg>}
{interactive && selected && activeTool === "interactiveFill" && interactiveFillObjectId === object.id && interactiveFillHandles && <svg className="interactive-fill-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ transform: `scale(${object.flipHorizontal ? -1 : 1}, ${object.flipVertical ? -1 : 1})` }}>
          <line className="interactive-fill-axis" x1={interactiveFillHandles.start.x} y1={interactiveFillHandles.start.y} x2={interactiveFillHandles.end.x} y2={interactiveFillHandles.end.y} />
          {(() => {
            const endpoints = interactiveFillAxisEndpoints(interactiveFillHandles);
            if (!endpoints) return null;
            return <line className="interactive-fill-axis-hit" x1={endpoints.x1} y1={endpoints.y1} x2={endpoints.x2} y2={endpoints.y2} stroke="transparent" strokeWidth="16" style={{ pointerEvents: "stroke" }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { if (event.detail !== 2) return; event.preventDefault(); event.stopPropagation(); const offset = interactiveFillOffsetFromPoint(event, object, interactiveFillHandles); if (offset != null) insertInteractiveFillStopAt(offset); }} />;
          })()}
          {(interactiveFillHandles.type === "radial" || interactiveFillHandles.type === "ellipse") && <circle className="interactive-fill-center" cx={interactiveFillHandles.cx} cy={interactiveFillHandles.cy} r={interactiveFillHandles.r} />}
          <circle className="interactive-fill-handle interactive-fill-start" cx={interactiveFillHandles.start.x} cy={interactiveFillHandles.start.y} r="3.2" aria-label="Gradient start point" onPointerDown={(event) => beginInteractiveFillHandleDrag(event, object, "start")} />
          <circle className="interactive-fill-handle interactive-fill-end" cx={interactiveFillHandles.end.x} cy={interactiveFillHandles.end.y} r="3.2" aria-label="Gradient end point" onPointerDown={(event) => beginInteractiveFillHandleDrag(event, object, "end")} />
          {(interactiveFillHandles.type === "radial" || interactiveFillHandles.type === "ellipse") && <circle className="interactive-fill-handle interactive-fill-center-handle" cx={interactiveFillHandles.cx} cy={interactiveFillHandles.cy} r="2.6" aria-label="Gradient center" onPointerDown={(event) => beginInteractiveFillHandleDrag(event, object, "center")} />}
          {interactiveFillMidpoints(interactiveFillHandles).map((midpoint) => (
            <circle key={`midpoint-${midpoint.index}`} className="interactive-fill-handle interactive-fill-midpoint" cx={midpoint.x} cy={midpoint.y} r="2.2" aria-label={`Gradient midpoint ${midpoint.index + 1}`} data-midpoint-gap={midpoint.index} onPointerDown={(event) => beginInteractiveFillMidpointDrag(event, object, midpoint.index)} onClick={(event) => { if (event.detail !== 2) return; event.preventDefault(); event.stopPropagation(); insertInteractiveFillStopAt(midpoint.offset); }} />
          ))}
          {interactiveFillHandles.stops.map((stop, index) => (
            <rect
              key={`stop-${index}`}
              className={"interactive-fill-handle interactive-fill-stop" + (index === 0 ? " interactive-fill-stop--first" : "") + (index === interactiveFillHandles.stops.length - 1 ? " interactive-fill-stop--last" : "") + (index === interactiveFillSelectedStop ? " interactive-fill-stop--selected" : "")}
              x={(interactiveFillHandles.stopsPositioned?.[index]?.x ?? 50) - 3}
              y={(interactiveFillHandles.stopsPositioned?.[index]?.y ?? 0) - 3}
              width="6"
              height="6"
              rx="0.8"
              style={{ fill: stop.color, strokeWidth: 1.2 }}
              stroke="#ffffff"
              role="button"
              tabIndex="0"
              aria-label={`Gradient stop ${index + 1}`}
              title={`Stop ${index + 1} · ${stop.color}`}
              data-stop-index={index}
              data-stop-offset={stop.offset}
              onPointerDown={(event) => beginInteractiveFillStopDrag(event, object, index)}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setInteractiveFillSelectedStop(index); } }}
              onClick={(event) => {
                if (event.detail === 2) {
                  event.preventDefault();
                  event.stopPropagation();
                  removeInteractiveFillStopAt(index);
                } else if (event.detail === 1) {
                  setInteractiveFillSelectedStop(index);
                }
              }}
            />
          ))}
        </svg>}
      </div>
    );
  }

  const shapeDraftBounds = shapeDraft ? {
    x: Math.min(shapeDraft.start.x, shapeDraft.point.x),
    y: Math.min(shapeDraft.start.y, shapeDraft.point.y),
    width: Math.abs(shapeDraft.point.x - shapeDraft.start.x),
    height: Math.abs(shapeDraft.point.y - shapeDraft.start.y),
  } : null;
  const polygonDraftPoints = shapeDraftBounds?.width && shapeDraftBounds?.height
    ? regularPolygonPoints(polygonSides).map((point) => `${shapeDraftBounds.x + point.x / 100 * shapeDraftBounds.width},${shapeDraftBounds.y + point.y / 100 * shapeDraftBounds.height}`).join(" ")
    : "";

  if (editor) {
    return (
      <div className="editor-page" style={{ "--mobile-properties-width": `${mobilePropertiesWidth(viewportWidth)}px` }}>
        <header className="editor-topbar">
          <button className="back-btn" onClick={() => setEditor(false)}><ToolIcon name="back" />Back</button>
          <div className="editor-brand"><span className="logo"><img src="/qadri-master-icon.png" alt="" /></span><div><strong>Qadri Poster Maker</strong><small>{activeProjectName || "Untitled"}</small></div></div>
{viewportWidth <= 600 && (
          <div className="mobile-header-zoom" role="group" aria-label="Canvas zoom controls">
            <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => changeCanvasZoom(1 / 1.2)}><ToolIcon name="zoomOut" /></button>
            <span className="zoom-readout">{Math.round(canvasZoom * fittedCanvas.scale * 100)}%</span>
            <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => changeCanvasZoom(1.2)}><ToolIcon name="zoomIn" /></button>
          </div>
)}
          <nav className="editor-menu-bar" aria-label="Editor actions">
            <details id="editor-menu-add" className="editor-menu" open={openEditorMenuId === "editor-menu-add"} onClick={closeEditorMenuAfterAction}>
              <summary title="Add text, images and shapes" onClick={toggleEditorMenu}><ToolIcon name="add" />Object</summary>
              <div className="editor-menu-panel">
                <button type="button" onClick={() => setActiveTool("text")}>Text Tool</button>
                <button type="button" onClick={addText}>Add Text</button>
                <button type="button" onClick={() => uploadRef.current?.click()}>{selectedObject?.type === "image" ? "Replace Image" : "Upload Image"}</button>
                <button type="button" disabled={svgImportBusy} onClick={() => svgUploadRef.current?.click()}>{svgImportBusy ? "Importing SVG…" : "Import Editable SVG"}</button>
                <button type="button" onClick={() => setShapePickerOpen(true)}>Add Shape</button>
                <button type="button" onClick={() => { setActiveTool("pen"); changePathDraft(null); }}>Custom Shape (Pen)</button>
                <button type="button" onClick={() => backgroundUploadRef.current?.click()}>Background Image</button>
                <div className="editor-menu-actions" role="group" aria-label="Object operations">
                  <button type="button" disabled={!selectedIds.length} onClick={duplicateSelected}>Duplicate Selected</button>
                  <button type="button" className="editor-menu-danger" disabled={!selectedIds.length} onClick={() => deleteSelectedObjects()}>Delete Selected</button>
                  <button type="button" disabled={selectedIds.length < 2} onClick={groupSelected}>Group</button>
                  <button type="button" disabled={selectedObject?.type !== "group"} onClick={ungroupSelected}>Ungroup</button>
                  <button type="button" disabled={!selectedIds.length} onClick={() => setSelectionLocked(!selectedIds.every((id) => Boolean(findObject(objects, id)?.locked)))}>{selectedIds.length > 0 && selectedIds.every((id) => Boolean(findObject(objects, id)?.locked)) ? "Unlock Selected" : "Lock Selected"}</button>
                  <button type="button" disabled={selectedIds.length !== 1 || !(selectedObject?.type === "text" || primitiveVectorShapes.includes(selectedObject?.shape))} onClick={convertSelectedToCurves}>Convert to Curves</button>
                  <button type="button" disabled={!selectedIds.length} onClick={() => openMobileProperty("selected")}>Selected Object Properties</button>
                  <button type="button" className="mobile-only-action" onClick={() => setFlowerPickerOpen(true)}>Flower Gallery</button>
                </div>
              </div>
            </details>
            <details id="editor-menu-edit" className="editor-menu" open={openEditorMenuId === "editor-menu-edit"} onClick={closeEditorMenuAfterAction}>
              <summary title="Edit and duplicate the selected object" onClick={toggleEditorMenu}><ToolIcon name="duplicate" />Edit</summary>
              <div className="editor-menu-panel">
                <button type="button" disabled={!history.length} onClick={undo}>Undo</button>
                <button type="button" disabled={!redoStack.length} onClick={redo}>Redo</button>
                <button type="button" disabled={!selectedIds.length} onClick={cutSelected}>Cut</button>
                <button type="button" disabled={!selectedIds.length} onClick={copySelected}>Copy</button>
                <button type="button" disabled={!clipboardReady} onClick={pasteObjects}>Paste</button>
                <button type="button" disabled={!objects.length} onClick={selectAllObjects}>Select All</button>
                {selectedObject?.type === "image" && <>
                  <button type="button" onClick={beginImageCrop}>Crop Image</button>
                  <button type="button" onClick={() => setEditingImageId(selectedObject.id)}>Edit Image / Background Remover</button>
                </>}
                {selectedObject && <button type="button" onClick={() => flipSelected("horizontal")}>Flip Horizontal</button>}
                {selectedObject && <button type="button" onClick={() => flipSelected("vertical")}>Flip Vertical</button>}
                <button type="button" disabled={!selectedObject} onClick={duplicateSelected}>Duplicate Selected</button>
                <button type="button" className="editor-menu-danger" disabled={!selectedObject} onClick={() => {
                  deleteSelectedObjects();
                }}>Delete Selected</button>
                <button type="button" disabled={!selectedIds.length && !selectedGuidelineId} onClick={() => deselectAll()}>Deselect All</button>
              </div>
            </details>
            <details id="editor-menu-vector" className="editor-menu" open={openEditorMenuId === "editor-menu-vector"} onClick={closeEditorMenuAfterAction}>
              <summary title="Draw, edit nodes and combine vector shapes" onClick={toggleEditorMenu}><ToolIcon name="vector" />Vector</summary>
              <div className="editor-menu-panel editor-menu-panel-wide vector-menu-panel">
                <button type="button" onClick={() => { setActiveTool("select"); changePathDraft(null); }}>Open Vector Drawing Tools</button>
                {renderPageTabs(true)}
                {renderColorPalette(true)}
                <div className="vector-tool-row">
                  <button type="button" className={activeTool === "select" ? "is-current" : ""} onClick={() => { setActiveTool("select"); changePathDraft(null); }}>Select</button>
                  <button type="button" className={activeTool === "multi" ? "is-current" : ""} onClick={() => { setActiveTool("multi"); changePathDraft(null); }}>Multi-select</button>
                  <button type="button" className={activeTool === "freehand" ? "is-current" : ""} onClick={() => { setActiveTool("freehand"); changePathDraft(null); }}>Freehand</button>
                  <button type="button" className={activeTool === "bezier" ? "is-current" : ""} onClick={() => { setActiveTool("bezier"); changePathDraft(null); }}>Bézier</button>
                  <button type="button" className={activeTool === "pen" ? "is-current" : ""} onClick={() => { setActiveTool("pen"); changePathDraft(null); }}>Pen</button>
                  <button type="button" disabled={selectedObject?.shape !== "custom" || Boolean(selectedObject?.svgPathData)} className={activeTool === "node" ? "is-current" : ""} title={selectedObject?.shape === "custom" ? "Edit custom vector nodes" : "Convert a rectangle, ellipse, or polygon to curves first"} onClick={() => { setActiveTool("node"); setSelectedNodeIndex(null); }}>Shape / Node</button>
                  {primitiveVectorShapes.map((tool) => <button key={tool} type="button" className={activeTool === tool ? "is-current" : ""} onClick={() => { setActiveTool(tool); setShapeDraftState(null); }}>{tool[0].toUpperCase() + tool.slice(1)}</button>)}
                  {(["contour", "blend", "envelope", "knife"]).map((tool) => <button key={tool} type="button" className={activeTool === tool ? "is-current" : ""} disabled={tool === "envelope" && selectedObject?.shape !== "custom"} onClick={() => tool === "envelope" ? activateEnvelopeTool() : setActiveTool(tool)}>{tool[0].toUpperCase() + tool.slice(1)}</button>)}
                </div>
                {(activeTool === "freehand" || activeTool === "pen" || activeTool === "bezier") && <>
                  <label className="effect-toggle"><input type="checkbox" checked={closedDrawing} onChange={(event) => setClosedDrawing(event.target.checked)} />Close freehand paths</label>
                  <label className="editor-menu-color"><span>Fill</span><input aria-label="Vector fill color" type="color" value={vectorFill} onChange={(event) => setVectorFill(event.target.value)} /></label>
                  <label className="editor-menu-color"><span>Stroke</span><input aria-label="Vector stroke color" type="color" value={vectorStroke} onChange={(event) => setVectorStroke(event.target.value)} /></label>
                  <label className="vector-stroke-control">Stroke width<input aria-label="Vector stroke width" type="range" min="0.5" max="12" step="0.5" value={vectorStrokeWidth} onChange={(event) => setVectorStrokeWidth(Number(event.target.value))} /></label>
                  <label className="vector-stroke-control">Opacity<input aria-label="Vector opacity" type="range" min="0" max="100" value={vectorOpacity} onChange={(event) => setVectorOpacity(Number(event.target.value))} /></label>
                  <label className="effect-toggle"><input type="checkbox" checked={fillEnabled} onChange={(event) => setFillEnabled(event.target.checked)} />Enable fill</label>
                  <label className="effect-toggle"><input type="checkbox" checked={strokeEnabled} onChange={(event) => setStrokeEnabled(event.target.checked)} />Enable stroke</label>
                </>}
                {activeTool === "polygon" && <label className="vector-stroke-control">Polygon sides<input aria-label="Polygon sides" type="number" min="3" max="32" step="1" value={polygonSides} onChange={(event) => setPolygonSides(Math.max(3, Math.min(32, Number(event.target.value) || 3)))} /></label>}
                {activeTool === "contour" && <>
                  <label className="vector-stroke-control">Contour distance<input aria-label="Contour distance" type="number" min="0.01" max={formatUnitValue(200, sizeUnit)} step={Math.max(0.01, fromCssPixels(1, sizeUnit))} value={contourDistanceDisplay} onChange={(event) => { const next = toCssPixels(event.target.value, sizeUnit); if (next) setContourDistance(Math.max(1, Math.min(200, next))); }} /><span>{sizeUnit}</span></label>
                  <label className="vector-stroke-control">Contour steps<input aria-label="Contour steps" type="number" min="1" max="10" step="1" value={contourSteps} onChange={(event) => setContourSteps(Math.max(1, Math.min(10, Number(event.target.value) || 1)))} /></label>
                  <label className="vector-stroke-control">Direction<select aria-label="Contour direction" value={contourDirection} onChange={(event) => setContourDirection(event.target.value)}><option value="outward">Outside</option><option value="inward">Inside</option></select></label>
                  <button type="button" disabled={selectedIds.length === 0 || selectedIds.some((id) => { const obj = objects.find((o) => o.id === id); return !obj || obj.type !== "shape"; })} onClick={createContours}>Create Contour</button>
                  {selectedIds.some((id) => { const obj = objects.find((o) => o.id === id); return Boolean(obj?.contourSourceId); }) && <>
                    <button type="button" onClick={releaseContour}>Release</button>
                    <button type="button" onClick={expandContour}>Expand</button>
                  </>}
                  {selectedIds.some((id) => Boolean(findContourRoot(objects, id))) && <>
                    <button type="button" onClick={breakApartContour}>Break Apart</button>
                  </>}
                  <button type="button" onClick={() => { setObjects(objects.filter((object) => !selectedIds.includes(object.id))); setSelectedIds([]); setSelectedId(null); setVectorMessage("Selected objects removed."); }}>Remove</button>
                </>}
                {activeTool === "blend" && <>
                  <label className="vector-stroke-control">Blend steps<input aria-label="Blend steps" type="number" min="1" max="64" step="1" value={blendSteps} onChange={(event) => setBlendSteps(Math.max(1, Math.min(64, Number(event.target.value) || 1)))} /></label>
                  <label className="vector-stroke-control">Spacing<select aria-label="Blend spacing mode" value={blendSpacingMode} onChange={(event) => setBlendSpacingMode(event.target.value)}><option value="steps">CorelDRAW compatible</option><option value="equal-gap">Equal visual gap</option><option value="distance">Path distance</option></select></label>
                  {blendSpacingMode === "distance" && <label className="vector-stroke-control">Distance<input aria-label="Blend distance" type="number" min="0.1" step="0.1" value={blendDistance} onChange={(event) => setBlendDistance(Math.max(0.1, Number(event.target.value) || 0.1))} /></label>}
                  <label className="vector-stroke-control">Rotation<input aria-label="Blend rotation" type="number" step="0.1" value={blendRotation} onChange={(event) => setBlendRotation(Number(event.target.value) || 0)} /></label>
                  <label className="vector-stroke-control">Orientation<select aria-label="Blend orientation" value={blendOrientation} onChange={(event) => setBlendOrientation(event.target.value)}><option value="fixed">Fixed</option><option value="along-path">Along Path</option></select></label>
                  {selectedIds.some((id) => Boolean(findBlendRoot(objects, id))) && <button type="button" onClick={breakApartBlend}>Break Apart</button>}
                  <button type="button" disabled={selectedIds.length !== 2} onClick={() => createBlend()}>Create Blend</button>
                </>}
                {activeTool === "knife" && <p className="vector-draft-status">Select closed vector shapes, then drag a line across them to split.</p>}
                {activeTool === "smartFill" && <div className="smart-fill-property-bar">
                  <span className="vector-draft-status">Click an enclosed region to create a new editable vector.</span>
                  <label className="vector-stroke-control">Fill<input type="color" aria-label="Smart Fill default fill color" value={smartFillOptions.fillColor} onChange={(event) => setSmartFillOptions((current) => ({ ...current, fillColor: event.target.value }))} /></label>
                  <label className="vector-stroke-control"><input type="checkbox" aria-label="Smart Fill enable fill" checked={smartFillOptions.fillEnabled} onChange={(event) => setSmartFillOptions((current) => ({ ...current, fillEnabled: event.target.checked }))} /> Fill</label>
                  <label className="vector-stroke-control">Outline<input type="color" aria-label="Smart Fill default outline color" value={smartFillOptions.outlineColor} onChange={(event) => setSmartFillOptions((current) => ({ ...current, outlineColor: event.target.value }))} /></label>
                  <label className="vector-stroke-control"><input type="checkbox" aria-label="Smart Fill enable outline" checked={smartFillOptions.outlineEnabled} onChange={(event) => setSmartFillOptions((current) => ({ ...current, outlineEnabled: event.target.checked }))} /> Outline</label>
                  <label className="vector-stroke-control">Width<input aria-label="Smart Fill outline width" type="number" min="0" max="50" step="0.5" value={smartFillOptions.outlineWidth} onChange={(event) => setSmartFillOptions((current) => ({ ...current, outlineWidth: Math.max(0, Number(event.target.value) || 0) }))} /></label>
                  <label className="vector-stroke-control">Gap tolerance<input aria-label="Smart Fill gap tolerance" type="number" min="0" max="5" step="0.1" value={smartFillOptions.gapTolerance} onChange={(event) => setSmartFillOptions((current) => ({ ...current, gapTolerance: Math.max(0, Number(event.target.value) || 0) }))} /></label>
                </div>}
                {activeTool === "interactiveFill" && <div className="smart-fill-property-bar interactive-fill-property-bar">
                  <span className="vector-draft-status">Interactive Fill: drag handles on canvas, or edit below. Double-click the gradient line to add a stop.</span>
                  <div className="interactive-fill-row">
                    <label className="vector-stroke-control">Type<select aria-label="Interactive Fill gradient type" value={interactiveFillTypeValue()} onChange={(event) => changeInteractiveFillType(event.target.value)}>
                      <option value="none">No Fill</option>
                      <option value="linear">Linear</option>
                      <option value="ellipse">Elliptical</option>
                      <option value="radial">Radial</option>
                      <option value="conic">Conical</option>
                      <option value="rectangular">Rectangular</option>
                    </select></label>
                    <label className="vector-stroke-control">Angle<input aria-label="Interactive Fill angle" type="number" min="0" max="360" step="1" value={Math.round(interactiveFillHandles?.angle ?? 0)} onChange={(event) => setInteractiveFillAngle(event.target.value)} /></label>
                    {interactiveFillHandles?.type === "linear" && <label className="vector-stroke-control">Length<input aria-label="Interactive Fill length" type="number" min="1" max="300" step="1" value={Math.round(Math.hypot(interactiveFillHandles.end.x - interactiveFillHandles.start.x, interactiveFillHandles.end.y - interactiveFillHandles.start.y))} onChange={(event) => setInteractiveFillLength(event.target.value)} /></label>}
                    <label className="vector-stroke-control">Reverse<input type="checkbox" aria-label="Interactive Fill reverse gradient" checked={Boolean(interactiveFillObject()?.gradientReversed)} onChange={reverseInteractiveFill} /></label>
                  </div>
                  {(interactiveFillHandles?.type === "radial" || interactiveFillHandles?.type === "ellipse") && <div className="interactive-fill-row">
                    <label className="vector-stroke-control">Center X<input aria-label="Interactive Fill center X" type="number" min="0" max="100" step="1" value={Math.round(interactiveFillHandles?.cx ?? 50)} onChange={(event) => updateInteractiveFillObject({ gradientCx: Number(event.target.value) || 0 })} /></label>
                    <label className="vector-stroke-control">Center Y<input aria-label="Interactive Fill center Y" type="number" min="0" max="100" step="1" value={Math.round(interactiveFillHandles?.cy ?? 50)} onChange={(event) => updateInteractiveFillObject({ gradientCy: Number(event.target.value) || 0 })} /></label>
                    <label className="vector-stroke-control">Radius X<input aria-label="Interactive Fill radius X" type="number" min="0" max="200" step="1" value={Math.round(interactiveFillHandles?.r ?? 70)} onChange={(event) => updateInteractiveFillObject({ gradientRadius: Number(event.target.value) || 0 })} /></label>
                    {interactiveFillHandles?.type === "ellipse" && <label className="vector-stroke-control">Radius Y<input aria-label="Interactive Fill radius Y" type="number" min="0" max="200" step="1" value={Math.round(interactiveFillHandles?.radiusY ?? interactiveFillHandles?.r ?? 70)} onChange={(event) => updateInteractiveFillObject({ gradientRadiusY: Number(event.target.value) || 0 })} /></label>}
                  </div>}
                  <div className="interactive-fill-stops">
                    <div className="interactive-fill-stops-header"><span className="interactive-fill-section-title">Color stops</span><button type="button" onClick={addInteractiveFillStop}>Add stop</button></div>
                    {(interactiveFillHandles?.stops ?? []).map((stop, index) => (
                      <div key={index} className={"interactive-fill-stop-row" + (index === interactiveFillSelectedStop ? " is-selected" : "")}>
                        <input type="color" aria-label={`Interactive Fill stop ${index + 1} color`} value={stop.color} onChange={(event) => patchInteractiveFillStop(index, { color: event.target.value })} />
                        <input aria-label={`Interactive Fill stop ${index + 1} opacity`} type="number" min="0" max="100" value={Math.round(stop.opacity ?? 100)} onChange={(event) => patchInteractiveFillStop(index, { opacity: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })} />
                        <input aria-label={`Interactive Fill stop ${index + 1} position`} type="number" min="0" max="100" value={Math.round(stop.offset)} onChange={(event) => patchInteractiveFillStop(index, { offset: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })} />
                        <button type="button" aria-label={`Remove Interactive Fill stop ${index + 1}`} disabled={index === 0 || index === (interactiveFillHandles?.stops?.length ?? 0) - 1} onClick={() => removeInteractiveFillStopAt(index)}>×</button>
                      </div>
                    ))}
                  </div>
                  {(interactiveFillHandles?.stops?.length ?? 0) > 2 && <div className="interactive-fill-midpoints">
                    <span className="interactive-fill-section-title">Midpoints</span>
                    {interactiveFillMidpoints(interactiveFillHandles).map((midpoint) => (
                      <label key={midpoint.index} className="interactive-fill-midpoint-row">Mid {midpoint.index + 1}
                        <input type="range" min="0" max="100" value={Math.round(midpoint.offset)} onChange={(event) => setInteractiveFillMidpoint(midpoint.index, Number(event.target.value))} aria-label={`Interactive Fill midpoint ${midpoint.index + 1}`} />
                      </label>
                    ))}
                  </div>}
                  <span className="vector-draft-status">Tip: double-click the gradient line to insert a stop; drag midpoint handles to rebalance. G/Esc exit · Ctrl+Z undo.</span>
                </div>}
                {activeTool === "interactiveFill" && <p className="vector-draft-status">Tip: press G or Esc to leave Interactive Fill. Ctrl+Z undoes the last gesture.</p>}
                {selectedObject && primitiveVectorShapes.includes(selectedObject.shape) && <button type="button" onClick={convertSelectedToCurves}>Convert to Curves</button>}
                {pathDraft && <>
                  <span className="vector-draft-status">{pathDraft.length} nodes · {activeTool === "freehand" ? "Release pointer to finish" : activeTool === "bezier" ? "Click adds smooth segments; Enter finishes; Esc cancels" : "Click-drag curves; Enter finishes; Esc cancels"}</span>
                  <div className="editor-menu-actions"><button type="button" onClick={() => finishDrawing()}>Finish path</button><button type="button" onClick={() => { changePathDraft(null); setActiveTool("select"); }}>Cancel</button></div>
                </>}
                <label className="vector-draft-status">{selectedIds.length} object{selectedIds.length === 1 ? "" : "s"} selected</label>
                <div className="editor-menu-actions">
                  <button type="button" disabled={selectedIds.length < 2} onClick={groupSelected}>Group</button>
                  <button type="button" disabled={selectedObject?.type !== "group"} onClick={ungroupSelected}>Ungroup</button>
                </div>
                {(selectedObject?.type === "group" || groupEditGroupId != null) && <button type="button" onClick={() => {
                  if (groupEditMode) {
                    setGroupEditMode(false);
                    setGroupEditGroupId(null);
                    selectObject(groupEditGroupId);
                  } else {
                    setGroupEditMode(true);
                    setGroupEditGroupId(selectedObject.id);
                  }
                }}>{groupEditMode ? "Exit group editing" : "Edit group contents"}</button>}
                <div className="editor-menu-actions">
                  <button type="button" aria-label="Weld" title="Merge selected shapes into one editable outline; images use Image Weld" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("union")}><ToolIcon name="add" /></button>
                  <button type="button" aria-label="Trim" title="Subtract the frontmost selected shape from shapes behind it" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("difference", keepTrimCutter)}><ToolIcon name="knife" /></button>
                  <button type="button" aria-label="Intersect" title="Keep only overlapping areas" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("intersection")}><ToolIcon name="outline" /></button>
                  <button type="button" aria-label="Combine" title="Keep selected vector contours separate inside one editable object" disabled={!selectedVectorOperationEnabled} onClick={() => performBoolean("combine")}><ToolIcon name="group" /></button>
                </div>
                <button type="button" aria-label="Break Apart" title="Break selected compound vector into editable components" disabled={!canBreakApartSelectedVector} onClick={breakApartSelectedVector}><ToolIcon name="ungroup" /></button>
                <label className="effect-toggle" title="Layers are ordered back to front. When checked, the frontmost selected object cuts the objects behind it."><input type="checkbox" checked={trimTopIsCutter} onChange={(event) => setTrimTopIsCutter(event.target.checked)} />Use top layer as Trim cutter</label>
                <label className="effect-toggle"><input type="checkbox" checked={keepTrimCutter} onChange={(event) => setKeepTrimCutter(event.target.checked)} />Keep cutter after Trim</label>
                {(selectedObject?.shape === "custom" || Boolean(findBlendRoot(objects, selectedObject?.id))) && <>
                  <button type="button" onClick={downloadSelectedVectorSvg}>{findBlendRoot(objects, selectedObject?.id) ? "Export selected Blend as editable SVG" : "Export selected vector as editable SVG"}</button>
                  <div className="editor-menu-actions">
                    <button type="button" onClick={addNodeToSelectedPath}>Add node</button>
                    <button type="button" disabled={!selectedNodeIndices.length && selectedNodeIndex == null} onClick={removeSelectedNode}>Delete node</button>
                    <button type="button" onClick={selectAllPathNodes}>Select all nodes</button>
                  </div>
                  <div className="editor-menu-actions" aria-label="Selected node type">
                    <button type="button" disabled={selectedNodeIndex == null} onClick={() => setSelectedNodeType("cusp")}>Cusp</button>
                    <button type="button" disabled={selectedNodeIndex == null} onClick={() => setSelectedNodeType("smooth")}>Smooth</button>
                    <button type="button" disabled={selectedNodeIndex == null} onClick={() => setSelectedNodeType("symmetrical")}>Symmetrical</button>
                    <button type="button" disabled={selectedNodeIndex == null} onClick={toggleSelectedNodeCurve}>Straight / curve</button>
                  </div>
                </>}
                {selectedObject?.type === "group" && !findBlendRoot(objects, selectedObject?.id) && flattenGroups([selectedObject]).some((object) => object.type === "shape" && object.shape === "custom") && <button type="button" onClick={downloadSelectedVectorSvg}>Export selected vector as editable SVG</button>}
                {vectorMessage && <p className="vector-message" role="status">{vectorMessage}</p>}
              </div>
            </details>
            <details id="editor-menu-arrange" className="editor-menu" open={openEditorMenuId === "editor-menu-arrange"} onClick={closeEditorMenuAfterAction}>
              <summary title="Manage layers, position and alignment" onClick={toggleEditorMenu}><ToolIcon name="arrange" />Arrange</summary>
              <div className="editor-menu-panel editor-menu-panel-wide">
                <label htmlFor="toolbar-canvas-layers">Layers</label>
                <select id="toolbar-canvas-layers" multiple size={Math.min(5, Math.max(2, objects.length))} value={selectedIds.map(String)} onChange={selectLayersFromEvent}>
                  {objects.flatMap((object, index) => {
                    const layerName = object.type === "text"
                      ? object.text?.slice(0, 28) || "Text"
                      : object.type === "group"
                        ? `Group (${object.children?.length ?? 0})`
                      : object.type === "image" ? "Image" : object.shape ?? "Shape";
                    const rows = [<option key={object.id} value={String(object.id)}>{`${index + 1}. ${layerName}`}</option>];
                    if (object.type === "group" && expandedGroupIds.includes(object.id)) {
                      rows.push(...object.children.map((child) => <option key={child.id} value={String(child.id)}>　↳ {child.type === "text" ? child.text?.slice(0, 24) || "Text" : child.type === "image" ? "Image" : child.shape ?? "Shape"}</option>));
                    }
                    return rows;
                  })}
                </select>
                {selectedObject?.type === "group" && <button type="button" onClick={() => setExpandedGroupIds((current) => current.includes(selectedObject.id) ? current.filter((id) => id !== selectedObject.id) : [...current, selectedObject.id])}>{expandedGroupIds.includes(selectedObject.id) ? "Collapse group layers" : "Expand group layers"}</button>}
                <div className="editor-menu-actions">
                  <button type="button" disabled={selectedIds.length < 2} onClick={groupSelected}>Group</button>
                  <button type="button" disabled={selectedObject?.type !== "group"} onClick={ungroupSelected}>Ungroup</button>
                </div>
                <div className="editor-menu-actions" role="group" aria-label="Arrange alignment">
                  {[["left", "Align Left"], ["center", "Center"], ["right", "Align Right"], ["top", "Align Top"], ["bottom", "Align Bottom"]].map(([alignment, label]) => (
                    <button key={alignment} type="button" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment(alignment)}>{label}</button>
                  ))}
                  <button type="button" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("page-center")}>Center on Page</button>
                  <button type="button" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("flip-horizontal")}>Flip H</button>
                  <button type="button" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("flip-vertical")}>Flip V</button>
                  <button type="button" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("rotate-90")}>Rotate 90°</button>
                  <button type="button" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("rotate-neg-90")}>Rotate -90°</button>
                </div>
                <div className="editor-menu-actions arrange-arrow-grid" role="group" aria-label="Arrange alignment arrows">
                  <button type="button" aria-label="Align left" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("left")}><ToolIcon name="arrowLeft" /></button>
                  <button type="button" aria-label="Align right" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("right")}><ToolIcon name="arrowRight" /></button>
                  <button type="button" aria-label="Align top" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("top")}><ToolIcon name="arrowUp" /></button>
                  <button type="button" aria-label="Align bottom" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("bottom")}><ToolIcon name="arrowDown" /></button>
                  <button type="button" aria-label="Align center" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("center")}><ToolIcon name="arrange" /></button>
                  <button type="button" aria-label="Center selection on page" disabled={!selectedIds.length || selectionLocked()} onClick={() => applyAlignment("page-center")}><ToolIcon name="fit" /></button>
                </div>
                <div className="editor-menu-actions">
                  <button type="button" disabled={!selectedObject || selectedLayerIndex >= objects.length - 1} onClick={() => moveSelectedLayer(1)}>Bring Forward</button>
                  <button type="button" disabled={!selectedObject || selectedLayerIndex <= 0} onClick={() => moveSelectedLayer(-1)}>Send Backward</button>
                </div>
                <div className="editor-menu-actions">
                  <button type="button" disabled={!selectedObject || selectedLayerIndex >= objects.length - 1} onClick={() => moveSelectedLayer("front")}>Bring to Front</button>
                  <button type="button" disabled={!selectedObject || selectedLayerIndex <= 0} onClick={() => moveSelectedLayer("back")}>Send to Back</button>
                </div>
                {selectedObject && <button type="button" onClick={() => updateSelected({ locked: !selectedObject.locked })}>{selectedObject.locked ? "Unlock Layer" : "Lock Layer"}</button>}
                {selectedObject && <>
                  <label>Position (%)</label>
                  <div className="editor-menu-position">
                    <label>X<input aria-label="Arrange X position" type="number" step="0.1" value={selectedObject.x} onChange={(event) => updateSelected({ x: Number(event.target.value) || 0 })} /></label>
                    <label>Y<input aria-label="Arrange Y position" type="number" step="0.1" value={selectedObject.y} onChange={(event) => updateSelected({ y: Number(event.target.value) || 0 })} /></label>
                  </div>
                </>}
                {selectedObject?.type === "text" && <>
                  <label>Text alignment</label>
                  <div className="editor-menu-actions" role="group" aria-label="Arrange text alignment">
                    {["left", "center", "right"].map((align) => (
                      <button key={align} type="button" aria-pressed={selectedObject.align === align} className={selectedObject.align === align ? "is-current" : ""} onClick={() => updateSelected({ align })}>{align}</button>
                    ))}
                  </div>
                </>}
              </div>
            </details>
            <details id="editor-menu-project" className="editor-menu" open={openEditorMenuId === "editor-menu-project"} onClick={closeEditorMenuAfterAction}>
              <summary title="Create, open, save and export projects" onClick={toggleEditorMenu}><ToolIcon name="file" />File</summary>
              <div className="editor-menu-panel editor-menu-panel-wide">
                <button type="button" onClick={createNewProject}>New Project</button>
                <button type="button" onClick={createNewProject}>New Document</button>
                <button type="button" onClick={saveProjectFile}>Save</button>
                <button type="button" onClick={saveProjectAs}>Save As</button>
                <button type="button" onClick={openProjectFile}>Open Project</button>
                <button type="button" onClick={openProjectFile}>Open Document</button>
                <button type="button" onClick={() => artworkImportRef.current?.click()}>Import Image / SVG</button>
                <button type="button" onClick={() => openExport("png")}>Export PNG</button>
                <button type="button" onClick={() => openExport("jpg")}>Export JPG</button>
                <button type="button" onClick={() => openExport("svg")}>Export SVG</button>
                <button type="button" onClick={() => openExport("pdf")}>Export PDF</button>
                <button type="button" onClick={() => setDocumentSizeOpen(true)}>Document Properties / Page Setup</button>
                <label className="editor-menu-color"><span>Background color</span><input aria-label="Background color" type="color" value={background} onChange={(event) => { setBackground(event.target.value); setBackgroundMode("solid"); }} /></label>
                <button type="button" onClick={resetPoster}>Clear / Reset Poster</button>
                <button type="button" onClick={closeDocument}>Close Document</button>
                <button type="button" onClick={saveProject}>Save to Browser Library</button>
                <button type="button" onClick={openProjectsDialog}>My Projects</button>
                {!canEditTemplates && savedTemplates.some((template) => template.source !== "online") && <button type="button" onClick={() => setTemplateManagerOpen(true)}>Manage Browser Templates</button>}
                {canEditTemplates && <>
                  {shouldShowSaveAsTemplate(canEditTemplates) && <button type="button" onClick={() => openSaveTemplateDialog("online")}>Save as Template</button>}
                  <button type="button" onClick={() => setTemplateManagerOpen(true)}>Manage Templates</button>
                  <button type="button" onClick={handleAdminSignOut}>Admin Sign Out</button>
                </>}
                <p className="project-file-state" role="status">File: {hasUnsavedProjectChanges ? "Unsaved changes" : projectFileHandle ? "Saved" : "Not saved to a project file"}</p>
                {projectFileMessage && <p className="project-file-message" role="status">{projectFileMessage}</p>}
                <p className="project-file-state" role="status">{projectRecoveryStatus}</p>
                <button type="button" className="mobile-page-add" onClick={addPage}>Add Page</button>
                <label className="editor-menu-label">Pages</label>
                {pages.map((page) => (
                  <div className="editor-page-row" key={page.id}>
                    <button type="button" className={currentPageId === page.id ? "is-current" : ""} onClick={() => switchPage(page.id)}>{page.name}</button>
                    <button type="button" aria-label={`Rename ${page.name}`} onClick={() => renamePage(page.id)}><ToolIcon name="edit" size={14} /></button>
                    <button type="button" aria-label={`Delete ${page.name}`} disabled={pages.length === 1} onClick={() => deletePage(page.id)}><ToolIcon name="delete" size={14} /></button>
                  </div>
                ))}
              </div>
            </details>
            <details id="editor-menu-more" className="editor-menu" open={openEditorMenuId === "editor-menu-more"} onClick={closeEditorMenuAfterAction}>
              <summary title="Canvas view and editor options" onClick={toggleEditorMenu}><ToolIcon name="view" />View</summary>
              <div className="editor-menu-panel">
                <button type="button" onClick={() => changeCanvasZoom(1.2)}>Zoom In</button>
                <button type="button" onClick={() => changeCanvasZoom(1 / 1.2)}>Zoom Out</button>
                <button type="button" onClick={zoomCanvasToActualSize}>Zoom to 100%</button>
                <button type="button" disabled={!selectedIds.length} onClick={fitSelectionInView}>Fit Selection</button>
                <button type="button" onClick={fitDrawingInView}>Fit Drawing</button>
                <button type="button" onClick={fitWorkspaceInView}>Fit Workspace</button>
                <button type="button" onClick={toggleFullscreen}>Full Screen</button>
                <button type="button" onClick={() => placeGuidelineFromViewMenu("horizontal")}>Place Horizontal Guideline…</button>
                <button type="button" onClick={() => placeGuidelineFromViewMenu("vertical")}>Place Vertical Guideline…</button>
                <button type="button" disabled={!selectedGuidelineId} onClick={deleteSelectedGuideline}>Delete Selected Guideline</button>
                <button type="button" disabled={!guidelines.length} onClick={clearGuidelines}>Clear All Guidelines</button>
                <button type="button" onClick={() => setSnapGridEnabled((enabled) => !enabled)}>{snapGridEnabled ? "Grid snapping: On" : "Grid snapping: Off"}</button>
                <button type="button" onClick={() => setSnapSettings((prev) => ({ ...prev, objects: !prev.objects }))}>Snap to Objects: {snapSettings.objects ? "On" : "Off"}</button>
                <button type="button" onClick={() => setSnapSettings((prev) => ({ ...prev, guidelines: !prev.guidelines }))}>Snap to Guidelines: {snapSettings.guidelines ? "On" : "Off"}</button>
              </div>
            </details>
            <details id="editor-menu-text" className="editor-menu editor-menu-desktop-only" open={openEditorMenuId === "editor-menu-text"} onClick={closeEditorMenuAfterAction}>
              <summary title="Text editing and direction" onClick={toggleEditorMenu}><ToolIcon name="text" />Text</summary>
              <div className="editor-menu-panel">
                {!selectedObject || selectedObject.type !== "text"
                  ? <button type="button" onClick={addText}>Add Text Object</button>
                  : <>
                    <label className="editor-menu-label">Font family</label>
                    <select aria-label="Text font family" value={selectedObject.fontFamily ?? fontOptions[0].value} onChange={(event) => updateSelectedFromToolbar({ fontFamily: event.target.value })}>
                      {fontOptions.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}
                    </select>
                    <label className="editor-menu-label">Font size</label>
                    <input aria-label="Text font size" type="number" min="8" max="200" step="1" value={selectedObject.fontSize ?? 36} onChange={(event) => updateSelectedFromToolbar({ fontSize: Math.max(8, Math.min(200, Number(event.target.value) || 8)) })} />
                    <div className="editor-menu-actions" role="group" aria-label="Text style">
                      <button type="button" aria-label="Bold" aria-pressed={Boolean(selectedObject.bold)} className={selectedObject.bold ? "is-current" : ""} onClick={() => updateSelectedFromToolbar({ bold: !selectedObject.bold })}>Bold</button>
                      <button type="button" aria-label="Italic" aria-pressed={Boolean(selectedObject.italic)} className={selectedObject.italic ? "is-current" : ""} onClick={() => updateSelectedFromToolbar({ italic: !selectedObject.italic })}>Italic</button>
                    </div>
                    <label className="editor-menu-label">Text direction</label>
                    <div className="editor-menu-actions" role="group" aria-label="Text direction">
                      {["auto", "ltr", "rtl"].map((direction) => <button key={direction} type="button" className={(selectedObject.direction ?? "auto") === direction ? "is-current" : ""} aria-pressed={(selectedObject.direction ?? "auto") === direction} onClick={() => updateSelectedFromToolbar({ direction })}>{direction.toUpperCase()}</button>)}
                    </div>
                    <label className="editor-menu-label">Text alignment</label>
                    <div className="editor-menu-actions" role="group" aria-label="Text alignment">
                      {["left", "center", "right"].map((align) => <button key={align} type="button" className={selectedObject.align === align ? "is-current" : ""} aria-pressed={selectedObject.align === align} onClick={() => updateSelectedFromToolbar({ align })}>{align}</button>)}
                    </div>
                    <label className="editor-menu-label">Line spacing</label>
                    <input aria-label="Text line spacing" type="number" min="0.5" max="3" step="0.05" value={selectedObject.lineHeight ?? 1.25} onChange={(event) => updateSelectedFromToolbar({ lineHeight: Math.max(0.5, Math.min(3, Number(event.target.value) || 0.5)) })} />
                    <label className="editor-menu-label">Letter spacing</label>
                    <input aria-label="Text letter spacing" type="number" min="-20" max="50" step="0.1" value={selectedObject.letterSpacing ?? 0} onChange={(event) => updateSelectedFromToolbar({ letterSpacing: Math.max(-20, Math.min(50, Number(event.target.value) || 0)) })} />
                    <label className="editor-menu-label">Text color</label>
                    <input aria-label="Text color" type="color" value={selectedObject.color ?? "#17352c"} onChange={(event) => updateSelectedFromToolbar({ color: event.target.value })} />
                    <button type="button" onClick={convertSelectedToCurves}>Convert to Curves</button>
                  </>}
              </div>
            </details>
            <details id="editor-menu-effects" className="editor-menu editor-menu-desktop-only" open={openEditorMenuId === "editor-menu-effects"} onClick={closeEditorMenuAfterAction}>
              <summary title="Image effects and filters" onClick={toggleEditorMenu}><ToolIcon name="effects" />Effects</summary>
<div className="editor-menu-panel">
                 <button type="button" onClick={(event) => { event.stopPropagation(); setDockerTab("effects"); setDesktopDockerVisible(true); setDesktopPropertiesCollapsed(false); }}>Open Effect Settings</button>
                 {selectedObject?.type === "image" ? <>
                   <label className="editor-menu-label">Image filter preset</label>
                   <div className="editor-effect-presets">
                     {Object.entries(IMAGE_FILTER_PRESETS).map(([name, filters]) => <button key={name} type="button" onClick={() => { saveHistory(); updateSelected({ imageFilters: { ...filters } }); }}>{name}</button>)}
                   </div>
                   <button type="button" onClick={() => setEditingImageId(selectedObject.id)}>Background Remover</button>
                 </> : selectedObject?.type === "text" ? <>
                   <label className="editor-menu-label">Text effects</label>
                   <button type="button" onClick={() => updateSelected({ shadowEnabled: !selectedObject.shadowEnabled })}>Shadow: {selectedObject.shadowEnabled ? "On" : "Off"}</button>
                   <button type="button" onClick={() => updateSelected({ glowEnabled: !selectedObject.glowEnabled })}>Glow: {selectedObject.glowEnabled ? "On" : "Off"}</button>
                   <button type="button" onClick={() => updateSelected({ strokeEnabled: !selectedObject.strokeEnabled })}>Stroke: {selectedObject.strokeEnabled ? "On" : "Off"}</button>
                 </> : selectedIds.length > 1 ? <>
                   <p className="editor-menu-help">Multiple objects selected. Select a single object for effects.</p>
                 </> : <p className="editor-menu-help">Select an image, text, or shape to apply effects. Full controls remain in the Properties panel.</p>}
               </div>
            </details>
            <details id="editor-menu-help" className="editor-menu editor-menu-desktop-only" open={openEditorMenuId === "editor-menu-help"} onClick={closeEditorMenuAfterAction}>
              <summary title="Editor shortcuts and help" onClick={toggleEditorMenu}><ToolIcon name="help" />Help</summary>
              <div className="editor-menu-panel editor-menu-panel-wide">
                <button type="button" onClick={() => openHelp("guide")}>User Guide</button>
                <button type="button" onClick={() => openHelp("shortcuts")}>Keyboard Shortcuts</button>
                <button type="button" onClick={() => openHelp("tools")}>Tool Reference</button>
                <button type="button" onClick={() => openHelp("guide")}>Feature Documentation</button>
                <button type="button" onClick={() => openHelp("about")}>About Qadri Poster Maker</button>
              </div>
            </details>
          </nav>
          <div className="history-actions" aria-label="Edit history">
            <button type="button" aria-label="Undo" title="Undo (Ctrl/Cmd+Z)" disabled={!history.length && !pathDraft?.length} onClick={undo}><ToolIcon name="undo" /><span className="history-action-label">Undo</span></button>
            <button type="button" aria-label="Redo" title="Redo (Ctrl/Cmd+Shift+Z)" disabled={!redoStack.length} onClick={redo}><ToolIcon name="redo" /><span className="history-action-label">Redo</span></button>
            <button type="button" className="delete-selected-action" aria-label={selectedGuidelineId ? "Delete selected guideline" : "Delete selected object"} title={selectedGuidelineId ? "Delete selected guideline" : "Delete selected object"} disabled={!selectedIds.length && !selectedGuidelineId} onClick={selectedGuidelineId ? deleteSelectedGuideline : deleteSelectedObjects}><svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 3v7m4-7v7" /></svg><span className="history-action-label">Delete</span></button>
          </div>
          <input ref={uploadRef} className="file-input" type="file" accept="image/*" onChange={uploadImage} />
          <input ref={artworkImportRef} className="file-input" type="file" accept=".svg,.png,.jpg,.jpeg,.eps,image/svg+xml,image/png,image/jpeg" multiple onChange={importArtworkFiles} />
          <input ref={svgUploadRef} className="file-input" type="file" accept=".svg,image/svg+xml" onChange={uploadSvg} />
          <input ref={backgroundUploadRef} className="file-input" type="file" accept="image/*" onChange={uploadBackgroundImage} />
          <input ref={projectFileInputRef} className="file-input" type="file" accept=".qpm,.json,application/json" onChange={handleProjectFileInput} />
          {svgImportNotice && <div className="svg-import-notice" role="status">{svgImportNotice}<button type="button" aria-label="Dismiss SVG import message" onClick={() => setSvgImportNotice("")}>×</button></div>}
        </header>

        <div className="mobile-action-bar" role="toolbar" aria-label="Quick actions">
          <button type="button" onClick={createNewProject}><ToolIcon name="new" /><span>New</span></button>
          <button type="button" onClick={openProjectFile}><ToolIcon name="open" /><span>Open</span></button>
          <button type="button" onClick={saveProjectFile}><ToolIcon name="save" /><span>Save</span></button>
          <button type="button" disabled={!history.length && !pathDraft?.length} onClick={undo}><ToolIcon name="undo" /><span>Undo</span></button>
          <button type="button" disabled={!redoStack.length} onClick={redo}><ToolIcon name="redo" /><span>Redo</span></button>
          <button type="button" disabled={!selectedIds.length && !selectedGuidelineId} onClick={selectedGuidelineId ? deleteSelectedGuideline : deleteSelectedObjects}><ToolIcon name="delete" /><span>Delete</span></button>
          <button type="button" onClick={() => artworkImportRef.current?.click()}><ToolIcon name="import" /><span>Import</span></button>
          <button type="button" onClick={() => openExport("png")}><ToolIcon name="export" /><span>Export</span></button>
        </div>

        <div className="editor-command-bar" aria-label="Main toolbar">
          <div className="editor-command-actions" role="group" aria-label="Project and view commands">
            <span className="editor-command-item"><button id="command-new-action" type="button" title="New document" data-tooltip="New document" aria-label="New document" onClick={createNewProject}><ToolIcon name="new" /></button><label className="command-label" htmlFor="command-new-action">New</label></span>
            <span className="editor-command-item"><button id="command-open-action" type="button" title="Open project" data-tooltip="Open project" aria-label="Open project" onClick={openProjectFile}><ToolIcon name="open" /></button><label className="command-label" htmlFor="command-open-action">Open</label></span>
            <span className="editor-command-item"><button id="command-save-action" type="button" title="Save project file" data-tooltip="Save project" aria-label="Save project" onClick={saveProjectFile}><ToolIcon name="save" /></button><label className="command-label" htmlFor="command-save-action">Save</label></span>
            <span className="editor-command-item"><button id="command-save-as-action" type="button" title="Save as a new QPM file" data-tooltip="Save As" aria-label="Save As" onClick={saveProjectAs}><ToolIcon name="save" /></button><label className="command-label" htmlFor="command-save-as-action">Save As</label></span>
            <span className="editor-command-item"><button id="command-flowers-action" type="button" title="Open flower collection" data-tooltip="Flowers" aria-label="Flowers" onClick={() => setFlowerPickerOpen(true)}><ToolIcon name="flowers" /></button><label className="command-label" htmlFor="command-flowers-action">Flowers</label></span>
            <span className="command-divider" />
            <details className="snap-settings-popover">
              <summary aria-label="Snap options" title="Snap options"><ToolIcon name="snapObjects" size={16} />Snap</summary>
              <div className="snap-settings-panel">
                <label><input id="command-snap-objects" type="checkbox" checked={snapSettings.objects} onChange={() => { setSnapSettings((prev) => ({ ...prev, objects: !prev.objects })); clearSnapFeedback(); }} />Snap to Objects</label>
                <label><input id="command-snap-guidelines" type="checkbox" checked={snapSettings.guidelines} onChange={() => { setSnapSettings((prev) => ({ ...prev, guidelines: !prev.guidelines })); clearSnapFeedback(); }} />Snap to Guidelines</label>
                <label><input id="command-snap-page" type="checkbox" checked={snapSettings.page} onChange={() => { setSnapSettings((prev) => ({ ...prev, page: !prev.page })); clearSnapFeedback(); }} />Snap to Page</label>
                <label><input id="command-snap-grid" type="checkbox" checked={snapGridEnabled} onChange={() => { setSnapGridEnabled((enabled) => !enabled); clearSnapFeedback(); }} />Snap to Grid</label>
                <label><input id="command-snap-off" type="checkbox" checked={snapSettings.off} onChange={() => { setSnapSettings((prev) => ({ ...prev, off: !prev.off })); clearSnapFeedback(); }} />Temporarily disable snapping</label>
                <label className="snap-radius-label">Snap distance<select id="command-snap-radius" aria-label="Snap distance" value={snapSettings.radius} disabled={snapSettings.off} onChange={(event) => setSnapSettings((prev) => ({ ...prev, radius: Number(event.target.value) }))}>{[6, 10, 14, 20].map((value) => <option key={value} value={value}>{value}px</option>)}</select></label>
              </div>
            </details>
            <span className="command-divider" />
            <span className="editor-command-item"><button id="command-undo-action" type="button" title="Undo" data-tooltip="Undo" aria-label="Undo" disabled={!history.length && !pathDraft?.length} onClick={undo}><ToolIcon name="undo" /></button><label className="command-label" htmlFor="command-undo-action">Undo</label></span>
            <span className="editor-command-item"><button id="command-redo-action" type="button" title="Redo" data-tooltip="Redo" aria-label="Redo" disabled={!redoStack.length} onClick={redo}><ToolIcon name="redo" /></button><label className="command-label" htmlFor="command-redo-action">Redo</label></span>
            <span className="command-divider" />
            <span className="editor-command-item"><button id="command-image-action" type="button" title="Import SVG, PNG, JPG or EPS" data-tooltip="Import" aria-label="Import" onClick={() => artworkImportRef.current?.click()}><ToolIcon name="import" /></button><label className="command-label" htmlFor="command-image-action">Import</label></span>
            <span className="editor-command-item"><button id="command-export-action" type="button" title="Export poster" data-tooltip="Export" aria-label="Export" onClick={() => openExport("png")}><ToolIcon name="export" /></button><label className="command-label" htmlFor="command-export-action">Export</label></span>
            <span className="command-divider" />
            <span className="editor-command-item"><button type="button" title="Zoom out" data-tooltip="Zoom out" aria-label="Zoom out" onClick={() => changeCanvasZoom(1 / 1.2)}><ToolIcon name="zoomOut" /></button></span>
            <span className="command-zoom-value">{Math.round(canvasZoom * fittedCanvas.scale * 100)}%</span>
            <span className="editor-command-item"><button id="command-fit-selection" type="button" aria-label="Fit Selection" title="Fit selection to workspace (Ctrl+Shift+F)" data-tooltip="Fit Selection" disabled={!selectedIds.length} onClick={fitSelectionInView}><ToolIcon name="fitSelection" /></button><label className="command-label" htmlFor="command-fit-selection">Fit Sel.</label></span>
            <span className="editor-command-item"><button type="button" title="Zoom in" data-tooltip="Zoom in" aria-label="Zoom in" onClick={() => changeCanvasZoom(1.2)}><ToolIcon name="zoomIn" /></button></span>
            <span className="editor-command-item"><button id="command-fit-page" type="button" title="Fit page to workspace" data-tooltip="Fit page" aria-label="Fit page" onClick={resetCanvasView}><ToolIcon name="fit" /></button><label className="command-label" htmlFor="command-fit-page">Fit Page</label></span>
            <span className="editor-command-item"><button id="command-fit-workspace" type="button" title="Fit complete workspace" data-tooltip="Fit Workspace" aria-label="Fit Workspace" onClick={fitWorkspaceInView}><ToolIcon name="workspace" /></button><label className="command-label" htmlFor="command-fit-workspace">Workspace</label></span>
            <span className="editor-command-item"><button id="command-actual-size" type="button" title="Show document at actual pixel size" data-tooltip="Actual size" aria-label="Actual size" onClick={zoomCanvasToActualSize}><span className="command-symbol" aria-hidden="true">1:1</span></button><label className="command-label" htmlFor="command-actual-size">Actual</label></span>
            <span className="command-divider" />
            <span className="editor-command-item"><button id="command-page-setup" type="button" className="page-setup-action" title="Page Setup: size, units, resolution, and background" data-tooltip="Page Setup" aria-label="Page Setup" onClick={() => { setBackgroundPanelOpen(true); setDocumentSizeOpen(true); }}><ToolIcon name="settings" /></button><label className="command-label" htmlFor="command-page-setup">Page Setup<small className="page-setup-meta">{pageSizeSummary} · {printDpi} DPI</small></label></span>
          </div>
        </div>
        <div className="editor-property-bar">
          <div className="editor-context-toolbar" role="group" aria-label="Contextual properties">
            {(activeTool === "eyedropper" || activeTool === "gradientEyedropper") && <>
              <span className="context-object-label">Eyedropper</span>
              <div className="eyedropper-mode-toggle" role="group" aria-label="Eyedropper mode">
                <button type="button" className={eyedropperMode === "sample" ? "is-current" : ""} aria-pressed={eyedropperMode === "sample"} title="Color Picker — click any rendered color to sample it" onClick={() => setEyedropperMode("sample")}><ToolIcon name="eyedropper" size={14} /><span className="mode-label">Color Picker</span></button>
                <button type="button" className={eyedropperMode === "apply" ? "is-current" : ""} aria-pressed={eyedropperMode === "apply"} title="Apply Fill — click objects to apply the sampled color" onClick={() => setEyedropperMode("apply")}><ToolIcon name="fill" size={14} /><span className="mode-label">Apply Fill</span></button>
              </div>
            </>
            }
            {selectedIds.length > 1 && <>
              <span className="context-object-label">Vector operations</span>
              <button className="boolean-operation-button" type="button" aria-label="Weld" title="Weld: merge selected shapes into one editable outline" data-tooltip="Weld" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("union")}><ToolIcon name="booleanWeld" /></button>
              <button className="boolean-operation-button" type="button" aria-label="Trim" title="Trim: subtract the cutter from the target" data-tooltip="Trim" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("difference", keepTrimCutter)}><ToolIcon name="booleanTrim" /></button>
              <button className="boolean-operation-button" type="button" aria-label="Intersect" title="Intersect: keep only overlapping areas" data-tooltip="Intersect" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("intersection")}><ToolIcon name="booleanIntersect" /></button>
              <button className="boolean-operation-button" type="button" aria-label="Combine" title="Combine: keep selected vector contours separate" data-tooltip="Combine" disabled={!selectedVectorOperationEnabled} onClick={() => performBoolean("combine")}><ToolIcon name="booleanCombine" /></button>
            </>}
            {(selectedIds.length > 1 || canBreakApart) && <button className="boolean-operation-button" type="button" aria-label="Break Apart" title="Break Apart: separate a compound vector into components" data-tooltip="Break Apart" disabled={!canBreakApart} onClick={breakApartSelectedOrBlend}><ToolIcon name="booleanBreakApart" /></button>}
            {(["freehand", "pen", "bezier"].includes(activeTool)) && <>
              <span className="context-object-label">{activeTool === "bezier" ? "Bézier" : activeTool === "pen" ? "Pen" : "Freehand"}</span>
              <label className="context-color" title="Vector fill"><ToolIcon name="fill" /><input type="color" aria-label="Vector fill color" value={vectorFill} onChange={(event) => setVectorFill(event.target.value)} /></label>
              <label className="context-color" title="Vector outline"><ToolIcon name="outline" /><input type="color" aria-label="Vector outline color" value={vectorStroke} onChange={(event) => setVectorStroke(event.target.value)} /></label>
              <label title="Vector outline width">Outline<input aria-label="Vector outline width" type="number" min="0.5" max="12" step="0.5" value={vectorStrokeWidth} onChange={(event) => setVectorStrokeWidth(Number(event.target.value))} /><small>px</small></label>
              {pathDraft && <><button type="button" onClick={() => finishDrawing()}>Finish path</button><button type="button" onClick={() => { changePathDraft(null); setActiveTool("select"); }}>Cancel</button></>}
            </>}
            {activeTool === "node" && selectedObject?.shape === "custom" && <>
              <span className="context-object-label">Node editing</span>
              <button type="button" onClick={selectAllPathNodes}>Select all nodes</button>
              <button type="button" disabled={selectedNodeIndex == null} onClick={addNodeToSelectedPath}>Add node</button>
              <button type="button" disabled={selectedNodeIndex == null} onClick={removeSelectedNode}>Delete node</button>
              <select aria-label="Node type" disabled={selectedNodeIndex == null} value={selectedObject.paths?.[0]?.nodes?.[selectedNodeIndex]?.type === "symmetrical" ? "symmetrical" : selectedObject.paths?.[0]?.nodes?.[selectedNodeIndex]?.type === "smooth" ? "smooth" : "cusp"} onChange={(event) => setSelectedNodeType(event.target.value)}><option value="cusp">Cusp</option><option value="smooth">Smooth</option><option value="symmetrical">Symmetrical</option></select>
              <button type="button" disabled={selectedNodeIndex == null} onClick={toggleSelectedNodeCurve}>Straight / curve</button>
            </>}
            {primitiveVectorShapes.includes(activeTool) && <>
              <span className="context-object-label">Draw {activeTool}</span>
              <label className="context-color" title="Shape fill"><ToolIcon name="fill" /><input type="color" aria-label="Drawing fill color" value={vectorFill} onChange={(event) => setVectorFill(event.target.value)} /></label>
              <label className="context-color" title="Shape outline"><ToolIcon name="outline" /><input type="color" aria-label="Drawing outline color" value={vectorStroke} onChange={(event) => setVectorStroke(event.target.value)} /></label>
              <label title="Outline width">Outline<input aria-label="Drawing outline width" type="number" min="0.5" max="12" step="0.5" value={vectorStrokeWidth} onChange={(event) => setVectorStrokeWidth(Number(event.target.value))} /><small>px</small></label>
              {activeTool === "polygon" && <label title="Regular polygon sides">Sides<input aria-label="Polygon sides" type="number" min="3" max="32" value={polygonSides} onChange={(event) => setPolygonSides(Math.max(3, Math.min(32, Number(event.target.value) || 3)))} /></label>}
            </>}
            {activeTool === "contour" && <>
              <span className="context-object-label">Contour</span>
              <label title="Offset distance">Distance<input aria-label="Contour distance" type="number" min="0.01" max={formatUnitValue(200, sizeUnit)} step={Math.max(0.01, fromCssPixels(1, sizeUnit))} value={contourDistanceDisplay} onChange={(event) => { const next = toCssPixels(event.target.value, sizeUnit); if (next) setContourDistance(Math.max(1, Math.min(200, next))); }} /><span>{sizeUnit}</span></label>
              <label title="Contour steps">Steps<input aria-label="Contour steps" type="number" min="1" max="10" value={contourSteps} onChange={(event) => setContourSteps(Math.max(1, Math.min(10, Number(event.target.value) || 1)))} /></label>
              <select aria-label="Contour direction" value={contourDirection} onChange={(event) => setContourDirection(event.target.value)}><option value="outward">Outside</option><option value="inward">Inside</option></select>
              <button type="button" disabled={selectedIds.length === 0 || selectedIds.some((id) => { const obj = objects.find((o) => o.id === id); return !obj || obj.type !== "shape"; })} onClick={createContours}>Create Contour</button>
              {selectedIds.some((id) => { const obj = objects.find((o) => o.id === id); return Boolean(obj?.contourSourceId); }) && <>
                <button type="button" onClick={releaseContour}>Release</button>
                <button type="button" onClick={expandContour}>Expand</button>
              </>}
              {selectedIds.some((id) => Boolean(findContourRoot(objects, id))) && <>
                <button type="button" onClick={breakApartContour}>Break Apart</button>
              </>}
            </>}
            {activeTool === "blend" && <>
              <span className="context-object-label">Blend</span>
              <label title="Blend steps">Steps<input aria-label="Blend steps" type="number" min="1" max="64" value={blendSteps} onChange={(event) => setBlendSteps(Math.max(1, Math.min(64, Number(event.target.value) || 1)))} /></label>
              <label title="Blend spacing">Mode<select aria-label="Blend spacing mode" value={blendSpacingMode} onChange={(event) => setBlendSpacingMode(event.target.value)}><option value="steps">CorelDRAW compatible</option><option value="equal-gap">Equal visual gap</option><option value="distance">Path distance</option></select></label>
              {blendSpacingMode === "distance" && <label title="Blend distance">Distance<input aria-label="Blend distance" type="number" min="0.1" step="0.1" value={blendDistance} onChange={(event) => setBlendDistance(Math.max(0.1, Number(event.target.value) || 0.1))} /></label>}
              <label title="Shape progression acceleration from -100 to 100">Object accel<input aria-label="Blend object acceleration" type="number" min="-100" max="100" value={blendObjectAcceleration} onChange={(event) => setBlendObjectAcceleration(Math.max(-100, Math.min(100, Number(event.target.value) || 0)))} /></label>
              <label title="Color progression acceleration from -100 to 100">Color accel<input aria-label="Blend color acceleration" type="number" min="-100" max="100" value={blendColorAcceleration} onChange={(event) => setBlendColorAcceleration(Math.max(-100, Math.min(100, Number(event.target.value) || 0)))} /></label>
              <label title="Intermediate fill and outline hue route">Color<select aria-label="Blend color progression" value={blendColorProgression} onChange={(event) => setBlendColorProgression(event.target.value)}><option value="direct">Direct</option><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label>
              <label title="Rotate target node correspondence for closed matching paths">Node map<input aria-label="Blend node mapping offset" type="number" min="-128" max="128" value={blendNodeOffset} onChange={(event) => setBlendNodeOffset(Number(event.target.value) || 0)} /></label>
              {selectedIds.some((id) => Boolean(findBlendRoot(objects, id))) && <>
                <button type="button" onClick={breakApartBlend}>Break Apart</button>
                <button type="button" onClick={() => { const root = selectedIds.map((id) => findBlendRoot(objects, id)).find(Boolean); if (root) selectObject(root.id); }}>Show Start</button>
                <button type="button" onClick={() => { const root = selectedIds.map((id) => findBlendRoot(objects, id)).find(Boolean); if (root?.blendTargetId) selectObject(root.blendTargetId); }}>Show End</button>
                <select aria-label="Replacement blend endpoint" value={blendEndpointPickId} onChange={(event) => setBlendEndpointPickId(event.target.value)}><option value="">Choose replacement shape…</option>{objects.filter((object) => object.type === "shape" && !object.blendGroupId && ["custom", ...primitiveVectorShapes].includes(object.shape)).map((object) => <option key={object.id} value={object.id}>{object.shape} · {object.id}</option>)}</select>
                <button type="button" disabled={!blendEndpointPickId} onClick={() => replaceBlendEndpoint("start")}>New Start</button>
                <button type="button" disabled={!blendEndpointPickId} onClick={() => replaceBlendEndpoint("end")}>New End</button>
                <select aria-label="Split blend at intermediate" value={blendSplitPickId} onChange={(event) => setBlendSplitPickId(event.target.value)}><option value="">Split at intermediate…</option>{blendGroupMembers(objects, selectedBlendRoot ?? objects.find((o) => o.isBlendSource && o.blendGroupId === (selectedIds.length ? (objects.find((o) => o.id === selectedIds[0])?.blendGroupId ?? null) : null)).blendMemberIds ?? []).filter((m) => m && m.blendStep && m.id !== (selectedBlendRoot?.id ?? null) && m.id !== (selectedBlendRoot?.blendTargetId ?? null)).map((m) => <option key={m.id} value={m.id}>{`Step ${m.blendStep}`}</option>)}</select>
                <button type="button" disabled={!blendSplitPickId} onClick={splitBlend}>Split Blend</button>
                <select aria-label="Add object to blend" value={blendCompoundPickId} onChange={(event) => setBlendCompoundPickId(event.target.value)}><option value="">Add object to blend…</option>{objects.filter((object) => object.type === "shape" && !object.blendGroupId && isBlendCompatible(object) && object.id !== selectedIds[0] && object.id !== (objects.find((o) => o.id === selectedIds[0])?.blendTargetId ?? null)).map((object) => <option key={object.id} value={object.id}>{object.shape} · {object.id}</option>)}</select>
                <button type="button" disabled={!blendCompoundPickId} onClick={compoundBlend}>Compound Blend</button>
                <select aria-label="Copy blend attributes from" value={blendCopyPickId} onChange={(event) => setBlendCopyPickId(event.target.value)}><option value="">Copy attributes from…</option>{objects.filter((object) => object.isBlendSource && object.blendGroupId && object.id !== selectedIds[0]).map((object) => <option key={object.id} value={object.id}>{`Blend · ${object.id}`}</option>)}</select>
                <button type="button" disabled={!blendCopyPickId} onClick={copyBlendAttributes}>Copy Blend Attributes</button>
              </>}
              <button type="button" disabled={selectedIds.length !== 2} onClick={() => createBlend()}>Create Blend</button>
            </>}
            {activeTool === "envelope" && selectedObject?.shape === "custom" && <span className="context-object-label">Drag the four corner handles to deform the vector</span>}
            {selectedObject && primitiveVectorShapes.includes(selectedObject.shape) && <button type="button" aria-label="Convert to Curves" title="Convert the selected primitive to editable path nodes" onClick={convertSelectedToCurves}><ToolIcon name="vector" /></button>}
            {selectedObject?.shape === "custom" && activeTool !== "envelope" && <button type="button" title="Deform this custom vector with four envelope corners" onClick={activateEnvelopeTool}>Envelope</button>}
            {selectedObject ? <>
              <span className="context-object-label">{selectedIds.length > 1 ? `${selectedIds.length} objects` : `${selectedObject.type} selected`}</span>
              {selectedIds.length === 1 && <>
                <label title="Horizontal center position">X<input aria-label="Selected object X position" type="number" step="0.1" value={Number((fromCssPixels(((selectedObject.x ?? 0) / 100) * dimensions.width, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ x: (px / dimensions.width) * 100 }); }} /><small>{sizeUnit}</small></label>
                <label title="Vertical center position">Y<input aria-label="Selected object Y position" type="number" step="0.1" value={Number((fromCssPixels(((selectedObject.y ?? 0) / 100) * dimensions.height, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ y: (px / dimensions.height) * 100 }); }} /><small>{sizeUnit}</small></label>
                {selectedObject.width != null && <label title="Object width">W<input aria-label="Selected object width" type="number" min="0.1" step="0.1" value={Number((fromCssPixels((selectedObject.width / 100) * dimensions.width, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ width: Math.max(0.1, (px / dimensions.width) * 100) }); }} /><small>{sizeUnit}</small></label>}
                {selectedObject.height != null && <label title="Object height">H<input aria-label="Selected object height" type="number" min="0.1" step="0.1" value={Number((fromCssPixels((selectedObject.height / 100) * dimensions.height, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ height: Math.max(0.1, (px / dimensions.height) * 100) }); }} /><small>{sizeUnit}</small></label>}
                <label title="Rotation"><ToolIcon name="rotate" /><input aria-label="Selected object rotation" type="number" step="1" value={selectedObject.rotation ?? 0} onFocus={saveHistory} onChange={(event) => updateSelected({ rotation: Number(event.target.value) || 0 })} /><small>°</small></label>
                <div className="object-flip-actions" role="group" aria-label="Mirror selected object" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <button type="button" className="property-icon-action" aria-pressed={Boolean(selectedObject.flipHorizontal)} title="Flip Horizontal" data-tooltip="Flip Horizontal" aria-label="Flip Horizontal" onClick={() => flipSelected("horizontal")}><ToolIcon name="flipHorizontal" size={14} /></button>
                  <button type="button" className="property-icon-action" aria-pressed={Boolean(selectedObject.flipVertical)} title="Flip Vertical" data-tooltip="Flip Vertical" aria-label="Flip Vertical" onClick={() => flipSelected("vertical")}><ToolIcon name="flipVertical" size={14} /></button>
                </div>
                <label title="Object opacity"><ToolIcon name="opacity" /><input aria-label="Selected object opacity" type="number" min="0" max="100" value={selectedObject.opacity ?? 100} onFocus={saveHistory} onChange={(event) => updateSelected({ opacity: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })} /><small>%</small></label>
                {selectedObject.type === "text" && <>
                  <select aria-label="Selected text font" title="Font family" value={selectedObject.fontFamily ?? fontOptions[0].value} onFocus={saveHistory} onChange={(event) => { updateSelected({ fontFamily: event.target.value }); trackRecentFont(event.target.value); }}>{recentFonts.length > 0 && <optgroup label="Recently Used">{recentFonts.map((font, i) => <option key={`recent-${i}`} value={font}>{font.replace(/"/g, '').split(',')[0]}</option>)}</optgroup>}{fontOptions.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}{systemFonts.length > 0 && <optgroup label="System Fonts">{systemFonts.filter((f) => !fontSearch || f.family.toLowerCase().includes(fontSearch.toLowerCase())).map((font) => <option key={`sys-${font.family}`} value={`"${font.family}", sans-serif`}>{font.family}</option>)}</optgroup>}</select>
                  <button type="button" onClick={loadSystemFonts} disabled={systemFontsLoading} title="Load installed system fonts">{systemFontsLoading ? "Loading..." : "Load System Fonts"}</button>
                  {systemFontsError && <small style={{color:"red"}}>{systemFontsError}</small>}
                  <label title="Font size"><ToolIcon name="text" /><input aria-label="Selected text font size" type="number" min="8" max="200" value={selectedObject.fontSize ?? 36} onFocus={saveHistory} onChange={(event) => updateSelected({ fontSize: Math.max(8, Math.min(200, Number(event.target.value) || 8)) })} /><small>px</small></label>
                  <button type="button" title="Bold" aria-label="Bold" aria-pressed={Boolean(selectedObject.bold)} className={selectedObject.bold ? "is-current" : ""} onClick={() => updateSelectedFromToolbar({ bold: !selectedObject.bold })}><strong>B</strong></button>
                  <button type="button" title="Italic" aria-label="Italic" aria-pressed={Boolean(selectedObject.italic)} className={selectedObject.italic ? "is-current" : ""} onClick={() => updateSelectedFromToolbar({ italic: !selectedObject.italic })}><em>I</em></button>
                  <select aria-label="Selected text alignment" title="Text alignment" value={selectedObject.align ?? "left"} onFocus={saveHistory} onChange={(event) => updateSelected({ align: event.target.value })}><option value="left">Align left</option><option value="center">Align center</option><option value="right">Align right</option></select>
                  <select aria-label="Selected text direction" title="Text direction" value={selectedObject.direction ?? "auto"} onFocus={saveHistory} onChange={(event) => updateSelected({ direction: event.target.value })}><option value="auto">Auto</option><option value="ltr">LTR</option><option value="rtl">RTL</option></select>
                  <label title="Text line spacing"><ToolIcon name="lineSpacing" /><input aria-label="Selected text line spacing" type="number" min="0.5" max="3" step="0.05" value={selectedObject.lineHeight ?? 1.25} onFocus={saveHistory} onChange={(event) => updateSelected({ lineHeight: Math.max(0.5, Math.min(3, Number(event.target.value) || 0.5)) })} /><small>Line</small></label>
                  <label title="Text letter spacing"><ToolIcon name="letterSpacing" /><input aria-label="Selected text letter spacing" type="number" min="-20" max="50" step="0.1" value={selectedObject.letterSpacing ?? 0} onFocus={saveHistory} onChange={(event) => updateSelected({ letterSpacing: Math.max(-20, Math.min(50, Number(event.target.value) || 0)) })} /><small>px</small></label>
                </>}
                {selectedObject.color && <label className="context-color" title="Object fill color"><ToolIcon name="fill" /><input type="color" aria-label="Selected object color" value={selectedObject.color} onFocus={saveHistory} onChange={(event) => updateSelected({ color: event.target.value })} /></label>}
                {selectedObject.color && <button type="button" aria-label="Fill settings" title="Open Fill settings" onClick={() => { setDockerTab("fill"); setDesktopDockerVisible(true); setDesktopPropertiesCollapsed(false); }}><ToolIcon name="fill" /></button>}
                {selectedObject.strokeEnabled !== false && <label title="Object outline width"><ToolIcon name="outline" /><input aria-label="Selected object outline width" type="number" min="0" max="20" step="0.5" value={selectedObject.strokeWidth ?? 1} onFocus={saveHistory} onChange={(event) => { const v = Math.max(0, Number(event.target.value) || 0); saveHistory(); updateSelected({ strokeWidth: v, strokeEnabled: v > 0 }); }} /><small>pt</small></label>}
                {selectedObject.strokeWidth && selectedObject.strokeEnabled !== false && <label className="context-color" title="Object outline color"><ToolIcon name="outline" /><input type="color" aria-label="Selected object outline color" value={selectedObject.strokeColor} onFocus={saveHistory} onChange={(event) => updateSelected({ strokeColor: event.target.value })} /></label>}
                {selectedObject.strokeEnabled !== false && <button type="button" aria-label="Outline settings" title="Open Outline settings" onClick={() => { setDockerTab("outline"); setDesktopDockerVisible(true); setDesktopPropertiesCollapsed(false); }}><ToolIcon name="outline" /></button>}
                {selectedObject.type === "image" && <>
                  <button type="button" aria-label="Image Settings" title="Open image settings" onClick={() => { setDockerTab("image"); setDesktopDockerVisible(true); setDesktopPropertiesCollapsed(false); }}><ToolIcon name="image" /></button>
                  <button type="button" aria-label="Crop" title="Crop selected image" onClick={beginImageCrop}><ToolIcon name="crop" /></button>
                  <button type="button" aria-label="Remove background" title="Remove selected image background" onClick={() => setEditingImageId(selectedObject.id)}><ToolIcon name="image" /></button>
                </>}
                <button type="button" className="context-delete-action" aria-label="Delete selected object" title="Delete selected object" onClick={deleteSelectedObjects}><ToolIcon name="delete" /></button>
              </>}
              {cropTargetId && clipDraft && <>
                <span className="context-object-label">Crop {selectedIds.length === 1 ? (findObject(objects, cropTargetId)?.type ?? "object") : "selection"}</span>
                <label title="Crop left"><ToolIcon name="crop" /><input aria-label="Crop left %" type="number" min="0" max="100" step="0.1" value={(clipDraft.x * 100).toFixed(1)} onChange={(event) => updateClipDraft({ x: Math.max(0, Math.min(100 - clipDraft.width, Number(event.target.value) || 0)) / 100 })} /><small>%</small></label>
                <label title="Crop top"><input aria-label="Crop top %" type="number" min="0" max="100" step="0.1" value={(clipDraft.y * 100).toFixed(1)} onChange={(event) => updateClipDraft({ y: Math.max(0, Math.min(100 - clipDraft.height, Number(event.target.value) || 0)) / 100 })} /><small>%</small></label>
                <label title="Crop width"><input aria-label="Crop width %" type="number" min="1" max="100" step="0.1" value={(clipDraft.width * 100).toFixed(1)} onChange={(event) => updateClipDraft({ width: Math.max(1, Math.min(100 - clipDraft.x, Number(event.target.value) || 1)) / 100 })} /><small>%</small></label>
                <label title="Crop height"><input aria-label="Crop height %" type="number" min="1" max="100" step="0.1" value={(clipDraft.height * 100).toFixed(1)} onChange={(event) => updateClipDraft({ height: Math.max(1, Math.min(100 - clipDraft.y, Number(event.target.value) || 1)) / 100 })} /><small>%</small></label>
                <button type="button" className="crop-apply-action" onClick={applyUniversalClip}>Apply</button>
                <button type="button" onClick={cancelUniversalClip}>Cancel</button>
              </>}
              {selectedIds.length > 1 && <>
                <button type="button" className="property-icon-action" aria-label="Group selected objects" data-tooltip="Group selected objects" title="Group selected objects" onClick={groupSelected}><ToolIcon name="group" /></button>
                <button type="button" className="property-icon-action" aria-label="Delete selected objects" data-tooltip="Delete selected objects" title="Delete selected objects" onClick={deleteSelectedObjects}><ToolIcon name="delete" /></button>
                <div className="object-flip-actions" role="group" aria-label="Mirror selected objects" style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: 8 }}>
                  <button type="button" className="property-icon-action" title="Flip Horizontal" data-tooltip="Flip Horizontal" aria-label="Flip Horizontal" onClick={() => flipSelected("horizontal")}><ToolIcon name="flipHorizontal" size={14} /></button>
                  <button type="button" className="property-icon-action" title="Flip Vertical" data-tooltip="Flip Vertical" aria-label="Flip Vertical" onClick={() => flipSelected("vertical")}><ToolIcon name="flipVertical" size={14} /></button>
                </div>
              </>}
            </> : <>
              <span className="context-object-label">Page properties</span>
              <button type="button" title="Page size, orientation, resolution, and background" onClick={() => { setBackgroundPanelOpen(true); setDocumentSizeOpen(true); }}>Page Size · {pageSizeSummary}</button>
              <select aria-label="Page size preset" value={canvasSize === "Custom" ? "Custom dimensions" : canvasSize} onFocus={saveHistory} onChange={(event) => { changeCanvasSize(event.target.value === "Custom dimensions" ? "Custom" : event.target.value); setDimensionError(""); }}><option value="Custom dimensions">Custom dimensions</option>{Object.entries(canvasSizes).map(([key, size]) => { const labelBase = key.replace(/Portrait|Landscape/, "").trim(); const dimText = size.widthIn && size.heightIn ? `· ${Math.round(size.widthIn * 25.4)} × ${Math.round(size.heightIn * 25.4)} mm` : `· ${size.width} × ${size.height} px`; return <option key={key} value={key}>{labelBase} {dimText}</option>; })}</select>
              <label title="Page width">W<input aria-label="Page width" type="number" min="0.01" step={({ px: 1, mm: 0.01, cm: 0.001, in: 0.0001, ft: 0.00001 })[sizeUnit] ?? 0.01} value={formatUnitValue(dimensions.width, sizeUnit)} onFocus={saveHistory} onChange={(event) => { const next = toCssPixels(event.target.value, sizeUnit); if (next && next > 0 && next < 50000) { saveHistory(); updateCanvasDimensions(next, dimensions.height); } }} /><small>{sizeUnit}</small></label>
              <label title="Page height">H<input aria-label="Page height" type="number" min="0.01" step={({ px: 1, mm: 0.01, cm: 0.001, in: 0.0001, ft: 0.00001 })[sizeUnit] ?? 0.01} value={formatUnitValue(dimensions.height, sizeUnit)} onFocus={saveHistory} onChange={(event) => { const next = toCssPixels(event.target.value, sizeUnit); if (next && next > 0 && next < 50000) { saveHistory(); updateCanvasDimensions(dimensions.width, next); } }} /><small>{sizeUnit}</small></label>
              <span className="context-object-label">{pageOrientation}</span>
              <button type="button" title="Portrait orientation" aria-pressed={pageOrientation === "portrait"} onClick={() => { if (pageOrientation !== "portrait") { saveHistory(); updatePageOrientation("portrait"); } }} className={pageOrientation === "portrait" ? "is-current" : ""}>Portrait</button>
              <button type="button" title="Landscape orientation" aria-pressed={pageOrientation === "landscape"} onClick={() => { if (pageOrientation !== "landscape") { saveHistory(); updatePageOrientation("landscape"); } }} className={pageOrientation === "landscape" ? "is-current" : ""}>Landscape</button>
              <label title="Document measurement units">Units<select aria-label="Document measurement units" value={sizeUnit} onChange={(event) => setSizeUnit(event.target.value)}>{["px", "mm", "cm", "in", "pt"].map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select></label>
              <label className="context-color" title="Page background"><ToolIcon name="fill" /><input type="color" aria-label="Page background color" value={background} onChange={(event) => setBackground(event.target.value)} /></label>
              <span className="context-empty">{activeTool === "select" ? "No object selected" : `Active tool: ${activeTool}`}</span>
            </>}
            <button type="button" className="properties-collapse-toggle" title={desktopDockerVisible ? "Close Docker" : "Show Docker"} aria-label={desktopDockerVisible ? "Close Docker" : "Show Docker"} aria-pressed={desktopDockerVisible} onClick={() => { if (desktopDockerVisible) setDesktopDockerVisible(false); else setDesktopDockerVisible(true); setDesktopPropertiesCollapsed(false); }}>{desktopDockerVisible ? "×" : "▥"}</button>
          </div>
        </div>

        <div className={`editor-workspace${desktopPropertiesCollapsed ? " is-properties-collapsed" : ""}${desktopDockerVisible ? "" : " is-docker-hidden"}`}>
          <aside className="editor-toolbox" aria-label="Drawing and editing tools">
            <span className="toolbox-section-label">EDIT</span>
            <button type="button" className={activeTool === "select" ? "is-current" : ""} title="Pick / Selection — select and transform objects" aria-label="Pick / Selection tool" aria-pressed={activeTool === "select"} onClick={() => { setActiveTool("select"); changePathDraft(null); }}><ToolIcon name="select" /></button>
            <button type="button" className={activeTool === "node" ? "is-current" : ""} title={selectedObject?.type === "image" ? "Shape / Node — drag the four image corner nodes to reshape the visible boundary" : selectedObject?.shape === "custom" ? "Shape / Node — edit selected vector nodes (F10)" : "Convert a rectangle, ellipse, or polygon to curves before node editing"} aria-label="Shape / Node editing tool" aria-pressed={activeTool === "node"} disabled={!selectedObject || (selectedObject.type !== "image" && (selectedObject.shape !== "custom" || Boolean(selectedObject.svgPathData)))} onClick={activateNodeTool}><ToolIcon name="node" /></button>
            <button type="button" title="Crop — non-destructively crop the selected object" aria-label="Crop selected object" disabled={!selectedObject} onClick={startCropTool}><ToolIcon name="crop" /></button>
            <button type="button" className={activeTool === "pan" ? "is-current" : ""} title="Pan canvas — drag to reposition the page (H)" aria-label="Pan tool" aria-pressed={activeTool === "pan"} onClick={() => setActiveTool(activeTool === "pan" ? "select" : "pan")}><ToolIcon name="pan" /></button>
            <button type="button" className={activeTool === "zoom" ? "is-current" : ""} title="Zoom tool — click canvas to zoom in; Shift-click to zoom out" aria-label="Zoom tool" aria-pressed={activeTool === "zoom"} onClick={() => setActiveTool(activeTool === "zoom" ? "select" : "zoom")}><ToolIcon name="zoomIn" /></button>
            <span className="toolbox-divider" />
            <span className="toolbox-section-label">CURVES</span>
            <button type="button" className={activeTool === "freehand" ? "is-current" : ""} title="Freehand — draw a vector path by dragging (F5)" aria-label="Freehand tool" aria-pressed={activeTool === "freehand"} onClick={() => { setActiveTool("freehand"); changePathDraft(null); }}><ToolIcon name="freehand" /></button>
            <button type="button" className={activeTool === "pen" ? "is-current" : ""} title="Pen — click for corners or drag for handles" aria-label="Pen tool" aria-pressed={activeTool === "pen"} onClick={() => { setActiveTool("pen"); changePathDraft(null); }}><ToolIcon name="pen" /></button>
            <button type="button" className={activeTool === "bezier" ? "is-current" : ""} title="Bézier — draw smooth editable curve segments" aria-label="Bézier tool" aria-pressed={activeTool === "bezier"} onClick={() => { setActiveTool("bezier"); changePathDraft(null); }}><ToolIcon name="bezier" /></button>
            <span className="toolbox-divider" />
            <span className="toolbox-section-label">SHAPES</span>
            {[{ id: "rectangle", label: "Rectangle", icon: "rectangle" }, { id: "ellipse", label: "Ellipse", icon: "ellipse" }, { id: "polygon", label: "Polygon", icon: "polygon" }].map((tool) => <button key={tool.id} type="button" className={activeTool === tool.id ? "is-current" : ""} title={`${tool.label} — drag on canvas to draw${tool.id === "rectangle" ? "; double-click to fit page" : ""}`} aria-label={`${tool.label} tool${tool.id === "rectangle" ? "; double-click to create page-sized rectangle" : ""}`} aria-pressed={activeTool === tool.id} onClick={() => { setActiveTool(tool.id); setShapeDraftState(null); }} onDoubleClick={tool.id === "rectangle" ? (event) => { event.preventDefault(); createPageRectangle(); } : undefined}><ToolIcon name={tool.icon} /></button>)}
            <span className="toolbox-divider" />
            <span className="toolbox-section-label">ADVANCED</span>
            <div className="toolbox-flyout-anchor">
              <button type="button" className={["contour", "blend", "envelope", "knife", "smartFill", "interactiveFill", "eyedropper", "gradientEyedropper"].includes(activeTool) ? "is-current" : ""} title="Advanced and color tools" aria-label="Open advanced and color tools" aria-expanded={advancedFlyoutOpen} onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setAdvancedFlyoutPosition({ top: Math.max(8, Math.min(rect.top, window.innerHeight - 250)), left: rect.right + 6 }); setAdvancedFlyoutOpen((open) => !open); }}><ToolIcon name="layers" /><ToolIcon name="chevronRight" size={11} /></button>
              {advancedFlyoutOpen && <div className="toolbox-flyout advanced-toolbox-flyout" style={advancedFlyoutPosition} role="group" aria-label="Advanced and color tools">
                {[{ id: "contour", label: "Contour", icon: "outline", tip: "Create editable inward or outward offset bands" }, { id: "blend", label: "Blend", icon: "blend", tip: "Interpolate editable shapes with matching paths" }, { id: "envelope", label: "Envelope", icon: "envelope", tip: "Drag the four envelope corners to deform a custom vector" }, { id: "knife", label: "Knife", icon: "knife", tip: "Drag a cut line through selected closed vectors" }, { id: "smartFill", label: "Smart Fill", icon: "smartFill", tip: "Click an enclosed region to create a new editable vector filled with the current Smart Fill settings" }, { id: "interactiveFill", label: "Interactive Fill", icon: "gradient", tip: "Directly edit the selected object's gradient by dragging its start, end, stop, and center handles on the canvas" }, { id: "eyedropper", label: "Eyedropper", icon: "eyedropper", tip: "Sample the rendered color under the pointer and apply it to the current Fill or Outline target" }, { id: "gradientEyedropper", label: "Gradient eyedropper", icon: "gradientEyedropper", tip: "Copy editable linear or radial gradients to selected text or vector fill" }].map((tool) => <div className="toolbox-flyout-item" key={tool.id}><button id={`toolbox-${tool.id}-action`} type="button" className={activeTool === tool.id ? "is-current" : ""} title={tool.tip} aria-label={tool.label} aria-pressed={activeTool === tool.id} disabled={tool.id === "envelope" && selectedObject?.shape !== "custom"} onClick={() => { if (tool.id === "envelope") activateEnvelopeTool(); else if (tool.id === "interactiveFill") activateInteractiveFillTool(); else setActiveTool(tool.id); setAdvancedFlyoutOpen(false); }}><ToolIcon name={tool.icon} /></button><label htmlFor={`toolbox-${tool.id}-action`}>{tool.label}</label></div>)}
              </div>}
            </div>
            <span className="toolbox-divider" />
            <span className="toolbox-section-label">ADD</span>
            <button type="button" className={activeTool === "text" ? "is-current" : ""} title="Text tool — click the workspace to place and edit text (T)" aria-label="Text tool" aria-pressed={activeTool === "text"} onClick={() => setActiveTool("text")}><ToolIcon name="text" /></button>
            <button type="button" title="Add shape" aria-label="Add shape" onClick={() => setShapePickerOpen(true)}><ToolIcon name="shape" /></button>
            <button type="button" title="Open flower collection" aria-label="Open flower collection" onClick={() => setFlowerPickerOpen(true)}><ToolIcon name="flowers" /></button>
            <button type="button" title="Background remover" aria-label="Remove image background" disabled={selectedObject?.type !== "image"} onClick={() => setEditingImageId(selectedObject.id)}><ToolIcon name="effects" /></button>
            <span className="toolbox-divider" />
            <span className="toolbox-section-label">VIEW</span>
            <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => changeCanvasZoom(1.2)}><ToolIcon name="zoomIn" /></button>
            <button type="button" title="Fit page" aria-label="Fit page to workspace" onClick={resetCanvasView}><ToolIcon name="fit" /></button>
            <button type="button" title="Fit complete workspace" aria-label="Fit Workspace" onClick={fitWorkspaceInView}><ToolIcon name="workspace" /></button>
          </aside>
          <main className="editor-stage">
            <div className="stage-heading"><div><span>YOUR CANVAS</span><h1>{templateName}</h1></div><button type="button" className="document-size-trigger" onClick={() => { setBackgroundPanelOpen(true); setDocumentSizeOpen(true); }}><ToolIcon name="settings" /><span>Page Setup</span><small>{pageSizeSummary} · {printDpi} DPI</small></button>
            </div>
            <div className="canvas-view-controls" role="group" aria-label="Canvas zoom controls">
              <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => changeCanvasZoom(1 / 1.2)}><ToolIcon name="zoomOut" /></button>
              <span className="zoom-readout" title="Up to 2000% document scale">{Math.round(canvasZoom * fittedCanvas.scale * 100)}%</span>
              <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => changeCanvasZoom(1.2)}><ToolIcon name="zoomIn" /></button>
              <button type="button" aria-label="Fit Page" title="Fit page" onClick={resetCanvasView}><ToolIcon name="fit" />Fit Page</button>
              <button type="button" aria-label="Fit Workspace" title="Fit complete workspace" onClick={fitWorkspaceInView}><ToolIcon name="workspace" />Workspace</button>
              <button type="button" aria-label="Fit Selection" title="Fit selection (Ctrl+Shift+F)" disabled={!selectedIds.length} onClick={fitSelectionInView}><ToolIcon name="fitSelection" />Fit Selection</button>
              <button type="button" aria-label="Fit Drawing" title="Fit all objects (Ctrl+Shift+A)" disabled={!objects.length} onClick={fitDrawingInView}><ToolIcon name="view" />Fit All</button>
            </div>
            <div ref={canvasWrapRef} className="canvas-wrap" onPointerDownCapture={handleWorkspacePointerDownCapture} onPointerDown={beginPasteboardPointer} onPointerMove={updatePasteboardInteraction} onPointerUp={endPasteboardInteraction} onPointerCancel={endPasteboardInteraction} onDragOver={handleWorkspaceDragOver} onDrop={handleWorkspaceDrop} onClick={zoomCanvasClick} onDoubleClick={() => { if (activeTool === "pen" && pathDraft) finishDrawing(false); }}>
              <WorkspaceRulerLayout
                unit={sizeUnit}
                horizontalTicks={horizontalRulerTicks}
                verticalTicks={verticalRulerTicks}
                onRulerPointerDown={beginRulerPointer}
                onRulerPointerMove={moveGuidelineDrag}
                onRulerPointerUp={endGuidelineDrag}
                onRulerPointerCancel={cancelGuidelineDrag}
              >
                <WorkspaceGuidelines
                  guides={guidelines}
                  previewGuide={previewGuideline}
                  selectedGuideId={selectedGuidelineId}
                  workspaceWidth={workspaceCanvas.width}
                  workspaceHeight={workspaceCanvas.height}
                  pageOffset={workspacePageOffset}
                  pageWidth={fittedCanvas.width}
                  pageHeight={fittedCanvas.height}
                  scale={fittedCanvas.scale}
                  zoom={canvasZoom}
                  viewportWidth={canvasViewportSize.width}
                  viewportHeight={canvasViewportSize.height}
                  viewOffset={canvasViewOffset}
                  onGuidePointerDown={beginGuidelineDrag}
                  onGuidePointerMove={moveGuidelineDrag}
                  onGuidePointerUp={endGuidelineDrag}
                  onGuidePointerCancel={cancelGuidelineDrag}
                />
                {guidePlacementAxis && <div className="guideline-placement-status" role="status">{`Tap or click the workspace to place a ${guidePlacementAxis} guideline. Press Esc to cancel.`}</div>}
                {powerClipPlacementImageId && <div className="guideline-placement-status" role="status">PowerClip: click a vector shape container on this page. Press Esc to cancel.</div>}
                {powerClipEditContainerId && <div className="guideline-placement-status" role="status">Editing PowerClip contents. Drag the image inside the container. Press Esc or click outside to finish.</div>}
              <div className="workspace-plane" role="group" aria-label="Pasteboard workspace" data-workspace-extent={WORKSPACE_EXTENT} style={{ width: `${workspaceCanvas.width}px`, height: `${workspaceCanvas.height}px`, transform: "translate(-50%, -50%)" }}>
          <div ref={canvasRef} className={`poster-canvas tool-${activeTool}${eyedropperMode === "apply" && (activeTool === "eyedropper" || activeTool === "gradientEyedropper") ? " eyedropper-apply" : ""}`} style={{ aspectRatio: `${dimensions.width} / ${dimensions.height}`, left: `${workspacePageOffset.x}px`, top: `${workspacePageOffset.y}px`, width: `${fittedCanvas.width}px`, height: `${fittedCanvas.height}px`, maxWidth: "none", maxHeight: "none", backgroundColor: displayBackground, backgroundImage: backgroundMode === "gradient" ? backgroundGradientCss : "none", transform: `translate(${canvasViewOffset.x}px, ${canvasViewOffset.y}px) scale(${canvasZoom})`, transformOrigin: "center center", "--inverse-canvas-zoom": 1 / canvasZoom }} onPointerDown={beginCanvasPointer} onPointerMove={updateCanvasInteraction} onPointerUp={endCanvasInteraction} onPointerCancel={(event) => { canvasPointersRef.current.delete(event.pointerId); pinchRef.current = null; if (dragRef.current?.pointerId == null || dragRef.current.pointerId === event.pointerId) { if (dragRef.current?.type === "image-node" && dragRef.current.startPolygon) setImagePolygonDraft(dragRef.current.startPolygon); dragRef.current = null; } blendPreviewRef.current = null; setSelectionMarquee(null); setNodeMarquee(null); setShapeDraftState(null); setSnapFeedback(null); envelopeDragRef.current = null; }}>
                <div className="poster-artwork">
                  {displayBackgroundImage && <img className="poster-background-image" src={displayBackgroundImage} alt="" draggable="false" decoding="async" />}
                  {backgroundOverlayEnabled && <div className="poster-background-overlay" style={{ opacity: backgroundOverlayOpacity / 100 }} />}
                  {renderableObjects
                    .filter((object) => !(object.type === "text" && object.id === canvasTextEdit?.objectId))
                    .map((object) => renderCanvasObject(object, false))}
                </div>
                <PageGuidelines
                  guides={guidelines}
                  previewGuide={previewGuideline}
                  selectedGuideId={selectedGuidelineId}
                  pageWidth={dimensions.width}
                  pageHeight={dimensions.height}
                  onGuidePointerDown={beginGuidelineDrag}
                  onGuidePointerMove={moveGuidelineDrag}
                  onGuidePointerUp={endGuidelineDrag}
                  onGuidePointerCancel={cancelGuidelineDrag}
                />
                <div className="canvas-interaction-layer">
                  {renderableObjects.map((object) => renderCanvasObject(object, true))}
                  {objects.filter((object) => object.type === "group" && selectedIdSet.has(object.id)).map((group) => renderCanvasObject(group, true))}
                  {pathDraft && <svg className="vector-drawing-preview" viewBox="0 0 100 100" preserveAspectRatio="none"><path d={activeTool === "freehand" ? `M ${pathDraft.map((point) => `${point.x} ${point.y}`).join(" L ")}` : pathToSvg([{ nodes: pathDraft, closed: false }])} fill={closedDrawing ? `${vectorFill}66` : "none"} stroke={vectorStroke} strokeWidth="0.35" vectorEffect="non-scaling-stroke" /></svg>}
                  {shapeDraft && shapeDraftBounds && <svg className="shape-drawing-preview" viewBox="0 0 100 100" preserveAspectRatio="none">
                    {shapeDraft.tool === "rectangle" && <rect x={shapeDraftBounds.x} y={shapeDraftBounds.y} width={shapeDraftBounds.width} height={shapeDraftBounds.height} fill={fillEnabled ? `${vectorFill}66` : "none"} stroke={strokeEnabled ? vectorStroke : "none"} strokeWidth="0.4" vectorEffect="non-scaling-stroke" />}
                    {shapeDraft.tool === "ellipse" && <ellipse cx={shapeDraftBounds.x + shapeDraftBounds.width / 2} cy={shapeDraftBounds.y + shapeDraftBounds.height / 2} rx={shapeDraftBounds.width / 2} ry={shapeDraftBounds.height / 2} fill={fillEnabled ? `${vectorFill}66` : "none"} stroke={strokeEnabled ? vectorStroke : "none"} strokeWidth="0.4" vectorEffect="non-scaling-stroke" />}
                    {shapeDraft.tool === "polygon" && <polygon points={polygonDraftPoints} fill={fillEnabled ? `${vectorFill}66` : "none"} stroke={strokeEnabled ? vectorStroke : "none"} strokeWidth="0.4" vectorEffect="non-scaling-stroke" />}
                    {shapeDraft.tool === "knife" && <line x1={shapeDraft.start.x} y1={shapeDraft.start.y} x2={shapeDraft.point.x} y2={shapeDraft.point.y} stroke="#da4936" strokeWidth="0.45" vectorEffect="non-scaling-stroke" />}
                    {shapeDraft.tool === "smartFill" && <line x1={shapeDraft.start.x} y1={shapeDraft.start.y} x2={shapeDraft.point.x} y2={shapeDraft.point.y} stroke="#da4936" strokeWidth="0.3" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
                  </svg>}
                  {smartFillPreview && <svg className="smart-fill-preview" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <polygon points={smartFillPreview.ring.map((point) => `${point.x},${point.y}`).join(" ")} fill={smartFillOptions.fillEnabled ? `${smartFillOptions.fillColor}99` : "none"} stroke={smartFillOptions.outlineEnabled ? smartFillOptions.outlineColor : "none"} strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
                  </svg>}
                  {snapFeedback && <div className="snap-feedback-layer" aria-hidden="true">
                    <svg className="snap-feedback-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                      {snapFeedback.lines.map((line, index) => line.axis === "v"
                        ? <line key={`v-${index}`} className={`snap-feedback-line snap-feedback-line--${line.kind}`} x1={line.pos} y1={0} x2={line.pos} y2={100} vectorEffect="non-scaling-stroke" />
                        : <line key={`h-${index}`} className={`snap-feedback-line snap-feedback-line--${line.kind}`} x1={0} y1={line.pos} x2={100} y2={line.pos} vectorEffect="non-scaling-stroke" />)}
                    </svg>
                    {snapFeedback.markers.map((marker, index) => <span key={`m-${index}`} className={`snap-feedback-marker snap-feedback-marker--${marker.kind}`} style={{ left: `${marker.x}%`, top: `${marker.y}%` }} />)}
                    {snapFeedback.markers[0] && <span className="snap-feedback-label" style={{ left: `${snapFeedback.markers[0].x}%`, top: `${snapFeedback.markers[0].y}%` }}>{snapFeedback.label}</span>}
                  </div>}
                  {blendPreviewRef.current && <svg className="blend-drag-preview" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <line x1={blendPreviewRef.current.sourceX ?? 50} y1={blendPreviewRef.current.sourceY ?? 50} x2={blendPreviewRef.current.targetPoint.x} y2={blendPreviewRef.current.targetPoint.y} stroke="#007acc" strokeWidth="0.4" strokeDasharray="2,2" vectorEffect="non-scaling-stroke" />
                    <circle cx={blendPreviewRef.current.sourceX ?? 50} cy={blendPreviewRef.current.sourceY ?? 50} r="1.5" fill="#007acc" />
                  </svg>}
                  {selectionMarquee && <div className="selection-marquee" style={{ left: `${Math.min(selectionMarquee.startX, selectionMarquee.x)}%`, top: `${Math.min(selectionMarquee.startY, selectionMarquee.y)}%`, width: `${Math.abs(selectionMarquee.x - selectionMarquee.startX)}%`, height: `${Math.abs(selectionMarquee.y - selectionMarquee.startY)}%` }} />}
                  {nodeMarquee?.active && <div className="node-marquee" style={{ left: `${Math.min(nodeMarquee.startX, nodeMarquee.currentX)}%`, top: `${Math.min(nodeMarquee.startY, nodeMarquee.currentY)}%`, width: `${Math.abs(nodeMarquee.currentX - nodeMarquee.startX)}%`, height: `${Math.abs(nodeMarquee.currentY - nodeMarquee.startY)}%` }} />}
                  {canvasTextEdit && activeCanvasTextObject && <div
                    className="canvas-text-editor-container"
                    style={{
                      left: `${activeCanvasTextObject.x}%`,
                      top: `${activeCanvasTextObject.y}%`,
                      transform: `translate(-50%, -50%) rotate(${activeCanvasTextObject.rotation ?? 0}deg)`,
                    }}
                  >
                    <span
                      className="canvas-text-editor-preview canvas-text"
                      aria-hidden="true"
                      dir={activeCanvasTextObject.direction ?? "auto"}
                    >
                      <span className="canvas-text-layer canvas-text-shadow" dir={activeCanvasTextObject.direction ?? "auto"} style={getTextShadowPreviewStyle(activeCanvasTextObject)}>{canvasTextEdit.value}</span>
                      <span className="canvas-text-layer canvas-text-outline" dir={activeCanvasTextObject.direction ?? "auto"} style={getTextStrokeStyle(activeCanvasTextObject)}>{canvasTextEdit.value}</span>
                      <span className="canvas-text-layer canvas-text-fill" dir={activeCanvasTextObject.direction ?? "auto"} style={{ ...getTextPreviewStyle({ ...activeCanvasTextObject, text: canvasTextEdit.value, strokeEnabled: false, shadowEnabled: false, glowEnabled: false, opacity: 100 }), WebkitTextStroke: "0 transparent", paintOrder: "normal", filter: activeCanvasTextObject.innerShadowEnabled ? `url(#text-inner-control-${String(activeCanvasTextObject.id).replace(/[^a-zA-Z0-9_-]/g, "-")})` : undefined }}>{canvasTextEdit.value}</span>
                    </span>
                    <textarea
                      ref={canvasTextEditorRef}
                      className="canvas-text-editor"
                      data-canvas-text-editor
                      aria-label="Edit text on canvas"
                      dir={activeCanvasTextObject.direction ?? "auto"}
                      rows={1}
                      spellCheck="true"
                      autoCapitalize="off"
                      style={{
                        ...getTextTypographyStyle(activeCanvasTextObject),
                        caretColor: activeCanvasTextObject.color ?? textEffectDefaults.color,
                      }}
                      value={canvasTextEdit.value}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => {
                        const edit = canvasTextEditRef.current;
                        if (!edit) return;
                        setCanvasTextEditing({ ...edit, value: event.target.value });
                        if (!edit.isNew) updateTextFromEditor(event.target.value);
                      }}
                      onBlur={() => finishCanvasTextEditing(canvasTextEdit.objectId)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          finishCanvasTextEditing(canvasTextEdit.objectId);
                        }
                      }}
                    />
                  </div>}
                </div>
                </div>
              </div>
              </WorkspaceRulerLayout>
            </div>
            <div className="canvas-caption">{canvasSize} <span>{dimensions.width} × {dimensions.height} px</span></div>
          </main>

          {mobilePropertiesOpen && <button type="button" className="mobile-properties-backdrop" aria-label="Close properties" onClick={closeMobileProperties} />}
          {objectContextMenu && (() => {
            const target = findFlattenedObject(objects, objectContextMenu.objectId) ?? findObject(objects, objectContextMenu.objectId);
            if (!target) return null;
            const multi = selectedIds.length > 1;
            const containerWithContent = isPowerClipContainer(target) && Boolean(target.powerClipImageId);
            const clippedImage = target.type === "image" && Boolean(target.powerClipContainerId);
            const close = () => setObjectContextMenu(null);
            const item = (label, action, disabled = false) => (
              <button key={label} type="button" role="menuitem" disabled={disabled} onClick={() => { close(); action(); }}>{label}</button>
            );
            const alignItem = (label, kind) => item(label, () => { alignSelectionOnShortcut(kind); });
            return (
              <div className="object-context-menu" role="menu" aria-label="Object actions" style={{ left: objectContextMenu.x, top: objectContextMenu.y }} onPointerDown={(event) => event.stopPropagation()} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}>
                {target.type === "text" && !multi && item("Edit Text", () => beginCanvasTextEditing(target))}
                {target.type === "text" && !multi && !target.locked && item("Convert to Curves", () => { void convertSelectedToCurves(); })}
                {target.type === "text" && !multi && !target.locked && item("Break Apart", () => breakApartSelected())}
                {target.type === "shape" && !multi && primitiveVectorShapes.includes(target.shape) && item("Convert to Curves", () => { void convertSelectedToCurves(); })}
                {target.type === "shape" && !multi && target.shape === "custom" && canBreakApartSelectedVector && item("Break Apart", () => breakApartSelectedVector())}
                {target.type === "image" && !clippedImage && !multi && item("PowerClip Inside", () => startPowerClipPlacement(target))}
                {target.type === "image" && !multi && item("Trace Bitmap / Vector Trace", () => openImageTrace(target))}
                {(containerWithContent || clippedImage) && !multi && item("Edit PowerClip", () => enterPowerClipEdit(containerWithContent ? target : findFlattenedObject(objects, target.powerClipContainerId)))}
                {(containerWithContent || clippedImage) && !multi && item("Remove PowerClip", () => removePowerClipForObject(target))}
                {multi && item("Group", () => groupSelected())}
                {target.type === "group" && !multi && item("Ungroup", () => ungroupSelected())}
                {multi && alignItem("Align Left", "left")}
                {multi && alignItem("Align Center Horizontally", "hcenter")}
                {multi && alignItem("Align Right", "right")}
                {multi && alignItem("Align Top", "top")}
                {multi && alignItem("Align Center Vertically", "vcenter")}
                {multi && alignItem("Align Bottom", "bottom")}
                {item("Copy", () => copySelected())}
                {item("Cut", () => cutSelected())}
                {item("Duplicate", () => duplicateSelected())}
                {clipboardReady && item("Paste", () => pasteObjects())}
                {item(target.locked ? "Unlock" : "Lock", () => toggleSelectedLocked())}
                {item("Delete", () => deleteSelectedObjects())}
              </div>
            );
          })()}
          <aside className={`properties-docker${desktopPropertiesCollapsed ? " is-collapsed" : ""}${desktopDockerVisible ? "" : " is-hidden"}${mobilePropertiesOpen && selectedIds.length ? " is-mobile-context-properties" : ""}${rotationMode ? " is-rotation-mode" : ""}`} aria-label="Properties Docker">
          <nav className="docker-tab-rail" aria-label="Docker tabs">
            {desktopPropertiesCollapsed && <button type="button" className="docker-expand-tab" aria-label="Expand Docker" title="Expand Docker" onClick={() => setDesktopPropertiesCollapsed(false)}>›</button>}
            {["properties", "text", "contour", "envelope", "blend", "effects", "fill", "outline", "image", "layers"].map((tab) => (
              <button key={tab} type="button" role="tab" aria-selected={dockerTab === tab} className={`docker-tab${dockerTab === tab ? " is-active" : ""}`} onClick={() => setDockerTab(tab)} title={tab.charAt(0).toUpperCase() + tab.slice(1)}><span aria-hidden="true">{{properties:"⚙",text:"T",contour:"◉",envelope:"◇",blend:"▧",effects:"✦",fill:"◐",outline:"▱",image:"▣",layers:"▤"}[tab]}</span><small>{tab}</small></button>
            ))}
          </nav>
          <aside className={`properties-panel${mobilePropertiesOpen ? " is-mobile-open" : ""}`} data-docker-tab={dockerTab} onClick={togglePropertyAccordion}>
            <header className="docker-panel-header"><h2>{dockerTab[0].toUpperCase() + dockerTab.slice(1)}</h2><button type="button" title="Collapse Docker" aria-label="Collapse Docker content" onClick={() => setDesktopPropertiesCollapsed(true)}>›</button><button type="button" title="Close Docker" aria-label="Close Docker" onClick={() => setDesktopDockerVisible(false)}>×</button></header>
            <button type="button" className="mobile-properties-close" aria-label="Close properties" onClick={closeMobileProperties}>×</button>
            <h2>{selectedObject ? `${selectedObject.type === "text" ? "Text" : selectedObject.type === "image" ? "Image" : selectedObject.type === "group" ? "Group" : "Shape"} Properties` : "Properties & Layers"}</h2>
            <p className="panel-hint">{selectedIds.length > 1 ? `${selectedIds.length} objects selected.` : "Select an element on your canvas to edit it."}</p>{viewportWidth <= 600 && selectedIds.length > 1 && <div className="mobile-boolean-bar" role="group" aria-label="Boolean operations"><button type="button" aria-label="Weld" title="Weld: merge selected shapes into one editable outline" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("union")}>Weld</button><button type="button" aria-label="Trim" title="Trim: subtract the cutter from the target" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("difference", keepTrimCutter)}>Trim</button><button type="button" aria-label="Intersect" title="Intersect: keep only overlapping areas" disabled={!selectedBooleanOperationEnabled} onClick={() => performBoolean("intersection")}>Intersect</button><button type="button" aria-label="Combine" title="Combine: keep selected vector contours separate" disabled={!selectedVectorOperationEnabled} onClick={() => performBoolean("combine")}>Combine</button><button type="button" aria-label="Break Apart" title="Break Apart: separate a compound vector into components" disabled={!canBreakApart} onClick={breakApartSelectedOrBlend}>Break Apart</button></div>}
            {selectedObject && dockerTab === "properties" && <details className="text-section" data-docker-section="properties" open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches}><summary>Position &amp; Size</summary><label className="field-label">X ({sizeUnit})<input aria-label="Docker object X position" className="number-input" type="number" step="0.1" value={Number((fromCssPixels(((selectedObject.x ?? 0) / 100) * dimensions.width, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ x: (px / dimensions.width) * 100 }); }} /></label><label className="field-label">Y ({sizeUnit})<input aria-label="Docker object Y position" className="number-input" type="number" step="0.1" value={Number((fromCssPixels(((selectedObject.y ?? 0) / 100) * dimensions.height, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ y: (px / dimensions.height) * 100 }); }} /></label>{selectedObject.width != null && <label className="field-label">Width<input aria-label="Docker object width" className="number-input" type="number" step="0.1" value={Number((fromCssPixels((selectedObject.width / 100) * dimensions.width, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ width: Math.max(0.1, (px / dimensions.width) * 100) }); }} /></label>}{selectedObject.height != null && <label className="field-label">Height<input aria-label="Docker object height" className="number-input" type="number" step="0.1" value={Number((fromCssPixels((selectedObject.height / 100) * dimensions.height, sizeUnit) ?? 0).toFixed(2))} onFocus={saveHistory} onChange={(event) => { const px = toCssPixels(event.target.value, sizeUnit); if (px != null) updateSelected({ height: Math.max(0.1, (px / dimensions.height) * 100) }); }} /></label>}<label className="field-label">Rotation<input aria-label="Docker object rotation" className="number-input" type="number" value={selectedObject.rotation ?? 0} onFocus={saveHistory} onChange={(event) => updateSelected({ rotation: Number(event.target.value) || 0 })} /></label></details>}<button type="button" aria-label="Reset rotation pivot to center" onClick={() => updateSelected({ pivotX: 50, pivotY: 50 })}>Reset rotation pivot to center</button>
            {objects.length > 0 && <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="layers">
              <summary>Arrange & Layers</summary>
              <label className="field-label" htmlFor="canvas-layers">Canvas layers</label>
              <select id="canvas-layers" className="font-select layer-multi-select" multiple size={Math.min(6, Math.max(2, objects.length))} value={selectedIds.map(String)} onChange={selectLayersFromEvent}>
                {objects.flatMap((object, index) => {
                  const layerName = object.type === "text"
                    ? object.text?.slice(0, 28) || "Text"
                    : object.type === "group"
                      ? `Group (${object.children?.length ?? 0})`
                    : object.type === "image"
                      ? "Image"
                      : object.shape ?? "Shape";
                  const rows = [<option key={object.id} value={String(object.id)}>{`${index + 1}. ${layerName}`}</option>];
                  if (object.type === "group" && expandedGroupIds.includes(object.id)) {
                    rows.push(...object.children.map((child) => <option key={child.id} value={String(child.id)}>　↳ {child.type === "text" ? child.text?.slice(0, 24) || "Text" : child.type === "image" ? "Image" : child.shape ?? "Shape"}</option>));
                  }
                  return rows;
                })}
              </select>
              {selectedObject?.type === "group" && <button type="button" className="replace-image-btn" onClick={() => setExpandedGroupIds((current) => current.includes(selectedObject.id) ? current.filter((id) => id !== selectedObject.id) : [...current, selectedObject.id])}>{expandedGroupIds.includes(selectedObject.id) ? "Collapse group layers" : "Expand group layers"}</button>}
              <div className="layer-position-actions" role="group" aria-label="Position selected object in canvas">
                <button type="button" disabled={!selectedObject || selectedObject.locked || selectedIds.length !== 1} onClick={() => alignSelectedObject("center")}>Center in Canvas</button>
                <button type="button" disabled={!selectedObject || selectedObject.locked || selectedIds.length !== 1} onClick={() => alignSelectedObject("left")}>Align Left</button>
                <button type="button" disabled={!selectedObject || selectedObject.locked || selectedIds.length !== 1} onClick={() => alignSelectedObject("right")}>Align Right</button>
                <button type="button" disabled={!selectedObject || selectedObject.locked || selectedIds.length !== 1} onClick={() => alignSelectedObject("top")}>Align Top</button>
                <button type="button" disabled={!selectedObject || selectedObject.locked || selectedIds.length !== 1} onClick={() => alignSelectedObject("bottom")}>Align Bottom</button>
                <button type="button" disabled={!selectedObject || selectedIds.length !== 1} onClick={locateSelectedObject}>Locate Object</button>
                {(canvasViewOffset.x || canvasViewOffset.y) !== 0 && <button type="button" onClick={resetCanvasView}>Reset Canvas View</button>}
              </div>
            </details>}
            {selectedObject && <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="properties">
              <summary>Transparency</summary>
              <label className="field-label" htmlFor="object-opacity">Object opacity <span>{selectedObject.opacity ?? 100}%</span></label>
              <input id="object-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.opacity ?? 100} onPointerDown={saveHistory} onChange={(event) => updateSelected({ opacity: Number(event.target.value) })} />
              <label className="field-label" htmlFor="opacity-mask-type">Opacity mask</label>
              <select id="opacity-mask-type" className="font-select" value={selectedObject.transparencyMask?.type ?? "none"} onChange={(event) => changeTransparencyType(event.target.value)}>
                <option value="none">None</option>
                <option value="linear">Linear gradient</option>
                <option value="radial">Radial gradient</option>
              </select>
              {selectedObject.transparencyMask && <>
                {selectedObject.transparencyMask.type === "linear" && <label className="field-label" htmlFor="opacity-mask-direction">Direction</label>}
                {selectedObject.transparencyMask.type === "linear" && <select id="opacity-mask-direction" className="font-select" value={selectedObject.transparencyMask.direction ?? "left-right"} onPointerDown={saveHistory} onChange={(event) => updateSelectedTransparencyMask({ direction: event.target.value })}>
                  <option value="top-bottom">Top to bottom</option>
                  <option value="bottom-top">Bottom to top</option>
                  <option value="left-right">Left to right</option>
                  <option value="right-left">Right to left</option>
                  <option value="top-left-bottom-right">Diagonal: top left to bottom right</option>
                  <option value="bottom-right-top-left">Diagonal: bottom right to top left</option>
                  <option value="top-right-bottom-left">Diagonal: top right to bottom left</option>
                  <option value="bottom-left-top-right">Diagonal: bottom left to top right</option>
                </select>}
                {selectedObject.transparencyMask.type === "radial" && <>
                  <label className="field-label">Radial center X <span>{selectedObject.transparencyMask.centerX ?? 50}%</span></label>
                  <input className="size-range" type="range" min="0" max="100" value={selectedObject.transparencyMask.centerX ?? 50} onPointerDown={saveHistory} onChange={(event) => updateSelectedTransparencyMask({ centerX: Number(event.target.value) })} />
                  <label className="field-label">Radial center Y <span>{selectedObject.transparencyMask.centerY ?? 50}%</span></label>
                  <input className="size-range" type="range" min="0" max="100" value={selectedObject.transparencyMask.centerY ?? 50} onPointerDown={saveHistory} onChange={(event) => updateSelectedTransparencyMask({ centerY: Number(event.target.value) })} />
                  <label className="field-label">Radial radius <span>{selectedObject.transparencyMask.radius ?? 70}%</span></label>
                  <input className="size-range" type="range" min="1" max="100" value={selectedObject.transparencyMask.radius ?? 70} onPointerDown={saveHistory} onChange={(event) => updateSelectedTransparencyMask({ radius: Number(event.target.value) })} />
                </>}
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.transparencyMask.hard)} onChange={(event) => { saveHistory(); updateSelectedTransparencyMask({ hard: event.target.checked }); }} />Hard transition</label>
                <div className="transparency-stop-list" aria-label="Opacity gradient stops">
                  {(selectedObject.transparencyMask.stops ?? defaultTransparencyStops).map((stop, index) => <div className="transparency-stop" key={stop.id ?? index}>
                    <label>Stop {index + 1} · {stop.offset}%</label>
                    <input aria-label={`Stop ${index + 1} position`} type="range" min="0" max="100" value={stop.offset} onPointerDown={saveHistory} onChange={(event) => updateSelectedTransparencyMask({ stops: selectedObject.transparencyMask.stops.map((item, itemIndex) => itemIndex === index ? { ...item, offset: Number(event.target.value) } : item) })} />
                    <label>Opacity · {stop.opacity}%</label>
                    <input aria-label={`Stop ${index + 1} opacity`} type="range" min="0" max="100" value={stop.opacity} onPointerDown={saveHistory} onChange={(event) => updateSelectedTransparencyMask({ stops: selectedObject.transparencyMask.stops.map((item, itemIndex) => itemIndex === index ? { ...item, opacity: Number(event.target.value) } : item) })} />
                    <button type="button" disabled={selectedObject.transparencyMask.stops.length <= 2} onClick={() => { saveHistory(); updateSelectedTransparencyMask({ stops: selectedObject.transparencyMask.stops.filter((_, itemIndex) => itemIndex !== index) }); }}>Remove stop</button>
                  </div>)}
                </div>
                <div className="transparency-mask-preview" style={{ maskImage: transparencyCss(selectedObject.transparencyMask), WebkitMaskImage: transparencyCss(selectedObject.transparencyMask) }} aria-label="Opacity mask live preview" />
                <button type="button" onClick={() => { saveHistory(); updateSelectedTransparencyMask({ stops: [...(selectedObject.transparencyMask.stops ?? defaultTransparencyStops), { id: nextObjectId("opacity-stop"), offset: 50, opacity: 50 }] }); }}>Add gradient stop</button>
              </>}
            </details>}
            {selectedObject && <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="properties">
              <summary>Transform</summary>
              <label className="field-label" htmlFor="object-rotation">Rotation <span>{selectedObject.rotation ?? 0}°</span></label>
              <input id="object-rotation" className="size-range" type="range" min="-180" max="180" value={selectedObject.rotation ?? 0} onPointerDown={selectedObject.type === "group" ? saveHistory : undefined} onChange={(event) => updateSelected({ rotation: Number(event.target.value) })} />
              <div className="object-flip-actions" role="group" aria-label="Mirror selected object">
                <button type="button" aria-pressed={Boolean(selectedObject.flipHorizontal)} onClick={() => flipSelected("horizontal")}>↔ Flip Horizontal</button>
                <button type="button" aria-pressed={Boolean(selectedObject.flipVertical)} onClick={() => flipSelected("vertical")}>↕ Flip Vertical</button>
              </div>
            </details>}
            {selectedObject?.type === "group" && <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="properties">
              <summary>Group Transform</summary>
              <label className="field-label" htmlFor="group-width">Width <span>{selectedObject.width.toFixed(1)}%</span></label>
              <input id="group-width" className="size-range" type="range" min="2" max="200" value={selectedObject.width} onPointerDown={saveHistory} onChange={(event) => updateSelected({ width: Number(event.target.value) })} />
              <label className="field-label" htmlFor="group-height">Height <span>{selectedObject.height.toFixed(1)}%</span></label>
              <input id="group-height" className="size-range" type="range" min="2" max="200" value={selectedObject.height} onPointerDown={saveHistory} onChange={(event) => updateSelected({ height: Number(event.target.value) })} />
            </details>}
            {selectedObject?.type === "text" && <>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="text">
                <summary>Text</summary>
                <label className="field-label" htmlFor="poster-text">Content</label>
                <textarea id="poster-text" className="text-input" dir={selectedObject.direction ?? "auto"} style={{ fontFamily: resolveTextFontFamily(selectedObject.fontFamily ?? fontOptions[0].value), fontWeight: selectedObject.fontWeight ?? (selectedObject.bold ? 700 : 400), fontStyle: selectedObject.italic ? "italic" : "normal", letterSpacing: `${selectedObject.letterSpacing ?? 0}px`, wordSpacing: `${selectedObject.wordSpacing ?? 0}px`, lineHeight: selectedObject.lineHeight ?? 1.25 }} value={selectedObject.text} onFocus={() => beginTextEdit(selectedObject)} onBlur={() => endTextEdit(selectedObject.id)} onChange={(event) => updateTextFromEditor(event.target.value)} />
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="text">
                <summary>Font</summary>
                <label className="field-label" htmlFor="font-family">Typeface</label>
                <input aria-label="Search fonts" className="text-input font-search" placeholder="Search fonts" value={fontSearch} onChange={(event) => setFontSearch(event.target.value)} />
                <select aria-label="Font category" className="font-select" value={fontCategory} onChange={(event) => setFontCategory(event.target.value)}>{["All Fonts", "Urdu Nastaliq", "Arabic", "English", "Hindi / Devanagari", "My Fonts"].map((category) => <option key={category}>{category}</option>)}</select>
                <select id="font-family" className="font-select" value={selectedObject.fontFamily ?? fontOptions[0].value} onChange={(event) => {
                  const family = event.target.value;
                  const personal = personalFonts.filter((font) => `"${font.family}"` === family);
                  const nextWeight = personal.length ? (personal.find((font) => font.weight === selectedObject.fontWeight)?.weight ?? personal[0].weight) : (selectedObject.bold ? 700 : 400);
                  updateSelected({ fontFamily: family, fontWeight: nextWeight });
                }}>
                  {(fontCategory === "My Fonts" ? [] : fontOptions.filter((font) => (fontCategory === "All Fonts" || font.category === fontCategory) && font.label.toLowerCase().includes(fontSearch.toLowerCase()))).map((font) => <option key={font.label} value={font.value}>{font.label}</option>)}
                  {(fontCategory === "All Fonts" || fontCategory === "My Fonts") && personalFonts.filter((font) => font.label.toLowerCase().includes(fontSearch.toLowerCase())).map((font) => <option key={font.id} value={`"${font.family}"`}>{font.label} · My Fonts</option>)}
                  {((!fontOptions.some((font) => font.value === selectedObject.fontFamily) && !personalFonts.some((font) => `"${font.family}"` === selectedObject.fontFamily))
                    ? <option value={selectedObject.fontFamily}>Unavailable font · preserved</option>
                    : !fontOptions.some((font) => font.value === selectedObject.fontFamily && (fontCategory === "All Fonts" || font.category === fontCategory) && font.label.toLowerCase().includes(fontSearch.toLowerCase())) && !personalFonts.some((font) => `"${font.family}"` === selectedObject.fontFamily && (fontCategory === "All Fonts" || fontCategory === "My Fonts") && font.label.toLowerCase().includes(fontSearch.toLowerCase())) && <option value={selectedObject.fontFamily}>Current selection · preserved</option>)}
                </select>
                {!fontOptions.some((font) => font.value === selectedObject.fontFamily) && !personalFonts.some((font) => `"${font.family}"` === selectedObject.fontFamily) && <p className="panel-hint" role="status">This saved font is unavailable on this device. Text is using the browser fallback; import the same font file to restore its appearance.</p>}
                {(() => {
                  const selectedFont = fontOptions.find((font) => font.value === selectedObject.fontFamily);
                  const personalFont = personalFonts.find((font) => `"${font.family}"` === selectedObject.fontFamily);
                  return <div className="font-preview" style={{ fontFamily: resolveTextFontFamily(selectedObject.fontFamily), fontWeight: selectedObject.fontWeight ?? (selectedObject.bold ? 700 : 400) }} lang={selectedFont?.category === "Urdu Nastaliq" ? "ur" : selectedFont?.category === "Arabic" ? "ar" : selectedFont?.category === "Hindi / Devanagari" ? "hi" : "en"} dir={selectedFont?.category === "Urdu Nastaliq" || selectedFont?.category === "Arabic" ? "rtl" : "ltr"}>{selectedFont?.sample ?? (personalFont ? (selectedObject.text || "Font preview") : "Font unavailable on this device")}</div>;
                })()}
                <label className="field-label" htmlFor="font-weight">Font weight</label>
                <select id="font-weight" className="font-select" value={selectedObject.fontWeight ?? (selectedObject.bold ? 700 : 400)} onChange={(event) => updateSelected({ fontWeight: Number(event.target.value), bold: Number(event.target.value) >= 600 })}>{(() => {
                  const family = selectedObject.fontFamily;
                  const weights = personalFonts.filter((font) => `"${font.family}"` === family).map((font) => font.weight ?? 400);
                  const selectedBuiltin = fontOptions.find((font) => font.value === family);
                  const available = weights.length ? [...new Set(weights)].sort((a, b) => a - b) : (selectedBuiltin?.weights ?? [400, 700]);
                  return available.map((weight) => <option key={weight} value={weight}>{({ 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" })[weight]}</option>);
                })()}</select>
                <input ref={personalFontInputRef} className="file-input" type="file" accept=".ttf,.otf,font/ttf,font/otf" multiple onChange={importPersonalFont} />
                <button type="button" className="font-import-button" onClick={() => personalFontInputRef.current?.click()} disabled={fontImportBusy}>{fontImportBusy ? "Processing font…" : <><ToolIcon name="add" /> Add My Font</>}</button>
                <p className="panel-hint">Personal fonts stay in this browser on this device. Clearing browser data removes them.</p>
                {personalFonts.length > 0 && <div className="personal-font-list"><strong>My Fonts</strong>{personalFonts.map((font) => <div className="personal-font-row" key={font.id}><input aria-label={`Rename ${font.label}`} value={font.label} onChange={(event) => setPersonalFonts((current) => current.map((item) => item.id === font.id ? { ...item, label: event.target.value } : item))} onBlur={(event) => renamePersonalFont(font, event.target.value)} /><button type="button" onClick={() => removePersonalFont(font)} aria-label={`Delete ${font.label}`}>Delete</button>{font.unavailable && <small>Font data unavailable</small>}</div>)}</div>}
                {fontNotice && <p role="status" className="panel-hint">{fontNotice}</p>}
                <label className="field-label" htmlFor="font-size">Font size <span>{selectedObject.fontSize}px</span></label>
                <div className="font-size-controls"><input id="font-size" className="size-range" type="range" min="8" max="200" value={selectedObject.fontSize} onChange={(event) => updateSelected({ fontSize: Number(event.target.value) })} /><input aria-label="Font size in pixels" className="number-input" type="number" min="8" max="200" value={selectedObject.fontSize} onChange={(event) => updateSelected({ fontSize: Math.max(8, Math.min(200, Number(event.target.value) || 8)) })} /></div>
                <div className="field-label">Style and alignment</div>
                <div className="format-row"><button className={selectedObject.bold ? "format-active" : ""} aria-label="Bold" aria-pressed={Boolean(selectedObject.bold)} onClick={() => updateSelected({ bold: !selectedObject.bold, fontWeight: selectedObject.bold ? 400 : 700 })}><strong>B</strong></button><button className={selectedObject.italic ? "format-active" : ""} aria-label="Italic" aria-pressed={Boolean(selectedObject.italic)} onClick={() => updateSelected({ italic: !selectedObject.italic })}><em>I</em></button><div className="alignment-control" aria-label="Text alignment">{["left", "center", "right"].map((align) => <button key={align} className={selectedObject.align === align ? "format-active" : ""} aria-label={`Align ${align}`} aria-pressed={selectedObject.align === align} onClick={() => updateSelected({ align })}>{align === "left" ? "≡" : align === "center" ? "☰" : "≡"}</button>)}</div></div>
                <label className="field-label">
  Width
  <span>{selectedObject.width ?? 38}</span>
</label>

<input
  className="size-range"
  type="range"
  min="10"
  max="100"
  value={selectedObject.width ?? 38}
  onChange={(event) =>
    updateSelected({
      width: Number(event.target.value)
    })
  }
  />
<label className="field-label">
  Height
  <span>{selectedObject.height ?? 38}</span>
</label>

<input
  className="size-range"
  type="range"
  min="10"
  max="100"
  value={selectedObject.height ?? 38}
  onChange={(event) =>
    updateSelected({
      height: Number(event.target.value)
    })
  }
/>
                <label className="field-label" htmlFor="text-direction">Direction</label>
                <select id="text-direction" className="font-select" value={selectedObject.direction ?? "auto"} onChange={(event) => updateSelected({ direction: event.target.value })}><option value="auto">Automatic</option><option value="rtl">Right to left</option><option value="ltr">Left to right</option></select>
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="fill">
                <summary>Fill</summary>
                <label className="field-label" htmlFor="fill-mode">Fill type</label>
                <select id="fill-mode" className="font-select" value={selectedObject.fillMode ?? "solid"} onChange={(event) => updateSelected({ fillMode: event.target.value })}><option value="solid">Solid</option><option value="gradient">Gradient</option><option value="image">Image</option></select>
                {(selectedObject.fillMode ?? "solid") === "solid" ? <><label className="field-label color-label">Text color<input type="color" value={selectedObject.color ?? "#17352c"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ color: event.target.value })} /></label>{renderNativeCmykFields("color")}</> : selectedObject.fillMode === "gradient" ? <>
                  <label className="field-label color-label">Gradient color 1<input type="color" value={selectedObject.gradientColor1 ?? "#e7c36f"} onChange={(event) => updateSelected({ gradientColor1: event.target.value })} /></label>
                  {renderNativeCmykFields("gradientColor1")}
                  <label className="field-label color-label">Gradient color 2<input type="color" value={selectedObject.gradientColor2 ?? "#a97826"} onChange={(event) => updateSelected({ gradientColor2: event.target.value })} /></label>
                  {renderNativeCmykFields("gradientColor2")}
                  <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.gradientColor3Enabled)} onChange={(event) => updateSelected({ gradientColor3Enabled: event.target.checked })} />Use third color</label>
                  {selectedObject.gradientColor3Enabled && <><label className="field-label color-label">Gradient color 3<input type="color" value={selectedObject.gradientColor3 ?? "#ffffff"} onChange={(event) => updateSelected({ gradientColor3: event.target.value })} /></label>{renderNativeCmykFields("gradientColor3")}</>}
                  <label className="field-label" htmlFor="gradient-angle">Gradient angle <span>{selectedObject.gradientAngle ?? 0}°</span></label>
                  <input id="gradient-angle" className="size-range" type="range" min="-180" max="180" value={selectedObject.gradientAngle ?? 0} onChange={(event) => updateSelected({ gradientAngle: Number(event.target.value) })} />
                </> : <>
                  <input ref={textFillUploadRef} className="file-input" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={uploadTextFillImage} />
                  <div className="text-image-actions">
                    <button type="button" onClick={() => textFillUploadRef.current?.click()}>{selectedObject.imageFillSrc ? "Replace Image" : "Upload Image"}</button>
                    {selectedObject.imageFillSrc && <button type="button" onClick={() => updateSelected({ imageFillSrc: null })}>Remove Image</button>}
                  </div>
                  {!selectedObject.imageFillSrc && <p className="panel-hint">Choose a JPG, PNG or WEBP image to fill the text.</p>}
                  {selectedObject.imageFillSrc && <>
                    <label className="field-label" htmlFor="image-fill-scale">Image scale <span>{selectedObject.imageFillScale ?? 100}%</span></label>
                    <input id="image-fill-scale" className="size-range" type="range" min="25" max="300" step="5" value={selectedObject.imageFillScale ?? 100} onChange={(event) => updateSelected({ imageFillScale: Number(event.target.value) })} />
                    <label className="field-label" htmlFor="image-fill-x">Image X position <span>{selectedObject.imageFillX ?? 0}%</span></label>
                    <input id="image-fill-x" className="size-range" type="range" min="-100" max="100" value={selectedObject.imageFillX ?? 0} onChange={(event) => updateSelected({ imageFillX: Number(event.target.value) })} />
                    <label className="field-label" htmlFor="image-fill-y">Image Y position <span>{selectedObject.imageFillY ?? 0}%</span></label>
                    <input id="image-fill-y" className="size-range" type="range" min="-100" max="100" value={selectedObject.imageFillY ?? 0} onChange={(event) => updateSelected({ imageFillY: Number(event.target.value) })} />
                  </>}
                </>}
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section text-designs-section" data-docker-section="text">
                <summary>Text Designs</summary>
                <div className="text-design-grid">
                  {textDesigns.map((design) => <button key={design.label} type="button" className={`text-design-card${selectedObject.textDesignLabel === design.label ? " is-applied" : ""}`} aria-label={`Apply ${design.label} text design`} onClick={() => applyTextDesign(design)}>
                    <span className="text-design-preview" dir="auto" style={getTextDesignPreviewStyle(design)}>{design.sample}</span>
                    <span className="text-design-name">{design.label}</span>
                  </button>)}
                </div>
                <button className="reset-text-design" type="button" onClick={resetTextDesign}>Reset Text Design</button>
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="outline">
                <summary>Outline</summary>
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.strokeEnabled)} onChange={(event) => { saveHistory(); updateSelected({ strokeEnabled: event.target.checked }); }} />Enable outline</label>
                {selectedObject.strokeEnabled && <>
                  <label className="field-label color-label">Outline color<input type="color" value={selectedObject.strokeColor ?? "#442d0b"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ strokeColor: event.target.value })} /></label>
                  {renderNativeCmykFields("strokeColor")}
                  <label className="field-label" htmlFor="stroke-width">Stroke width <span>{selectedObject.strokeWidth ?? 2}px</span></label>
                  <input id="stroke-width" className="size-range" type="range" min="0" max="12" step="0.5" value={selectedObject.strokeWidth ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ strokeWidth: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="stroke-line-join">Corner style</label>
                  <select
                    id="stroke-line-join"
                    className="font-select"
                    aria-label="Outline corner style"
                    value={selectedObject.strokeLineJoin ?? "round"}
                    onPointerDown={saveHistory}
                    onChange={(event) => updateSelected({ strokeLineJoin: event.target.value })}
                  >
                    <option value="round">Round corners</option>
                    <option value="sharp">Sharp corners</option>
                  </select>
                </>}
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="effects">
                <summary>Outer Shadow</summary>
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.shadowEnabled)} onChange={(event) => { saveHistory(); updateSelected({ shadowEnabled: event.target.checked }); }} />Enable shadow</label>
                {selectedObject.shadowEnabled && <>
                  <label className="field-label color-label">Shadow color<input type="color" value={selectedObject.shadowColor ?? "#000000"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ shadowColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="shadow-blur">Blur <span>{selectedObject.shadowBlur ?? 8}px</span></label><input id="shadow-blur" className="size-range" type="range" min="0" max="40" value={selectedObject.shadowBlur ?? 8} onPointerDown={saveHistory} onChange={(event) => updateSelected({ shadowBlur: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="shadow-x">X offset <span>{selectedObject.shadowOffsetX ?? 2}px</span></label><input id="shadow-x" className="size-range" type="range" min="-30" max="30" value={selectedObject.shadowOffsetX ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ shadowOffsetX: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="shadow-y">Y offset <span>{selectedObject.shadowOffsetY ?? 3}px</span></label><input id="shadow-y" className="size-range" type="range" min="-30" max="30" value={selectedObject.shadowOffsetY ?? 3} onPointerDown={saveHistory} onChange={(event) => updateSelected({ shadowOffsetY: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="shadow-opacity">Shadow opacity <span>{selectedObject.shadowOpacity ?? 65}%</span></label><input id="shadow-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.shadowOpacity ?? 65} onPointerDown={saveHistory} onChange={(event) => updateSelected({ shadowOpacity: Number(event.target.value) })} />
                </>}
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="effects">
                <summary>Inner Shadow</summary>
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.innerShadowEnabled)} onChange={(event) => { saveHistory(); updateSelected({ innerShadowEnabled: event.target.checked }); }} />Enable inner shadow</label>
                {selectedObject.innerShadowEnabled && <>
                  <label className="field-label color-label">Shadow color<input type="color" value={selectedObject.innerShadowColor ?? "#000000"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ innerShadowColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="text-inner-shadow-x">Horizontal offset <span>{selectedObject.innerShadowOffsetX ?? 2}px</span></label><input id="text-inner-shadow-x" className="size-range" type="range" min="-20" max="20" value={selectedObject.innerShadowOffsetX ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ innerShadowOffsetX: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="text-inner-shadow-y">Vertical offset <span>{selectedObject.innerShadowOffsetY ?? 2}px</span></label><input id="text-inner-shadow-y" className="size-range" type="range" min="-20" max="20" value={selectedObject.innerShadowOffsetY ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ innerShadowOffsetY: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="text-inner-shadow-blur">Blur <span>{selectedObject.innerShadowBlur ?? 6}px</span></label><input id="text-inner-shadow-blur" className="size-range" type="range" min="0" max="30" value={selectedObject.innerShadowBlur ?? 6} onPointerDown={saveHistory} onChange={(event) => updateSelected({ innerShadowBlur: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="text-inner-shadow-opacity">Opacity <span>{selectedObject.innerShadowOpacity ?? 55}%</span></label><input id="text-inner-shadow-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.innerShadowOpacity ?? 55} onPointerDown={saveHistory} onChange={(event) => updateSelected({ innerShadowOpacity: Number(event.target.value) })} />
                </>}
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="effects">
                <summary>Glow</summary>
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.glowEnabled)} onChange={(event) => updateSelected({ glowEnabled: event.target.checked })} />Enable glow</label>
                {selectedObject.glowEnabled && <>
                  <label className="field-label color-label">Glow color<input type="color" value={selectedObject.glowColor ?? "#f5ca65"} onChange={(event) => updateSelected({ glowColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="glow-blur">Glow size <span>{selectedObject.glowBlur ?? 18}px</span></label><input id="glow-blur" className="size-range" type="range" min="0" max="50" value={selectedObject.glowBlur ?? 18} onChange={(event) => updateSelected({ glowBlur: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="glow-opacity">Glow opacity <span>{selectedObject.glowOpacity ?? 75}%</span></label><input id="glow-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.glowOpacity ?? 75} onChange={(event) => updateSelected({ glowOpacity: Number(event.target.value) })} />
                </>}
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="text">
                <summary>Spacing</summary>
                <label className="field-label" htmlFor="word-spacing">Word spacing <span>{selectedObject.wordSpacing ?? 0}px</span></label>
                <div className="font-size-controls"><input id="word-spacing" className="size-range" type="range" min="-20" max="50" step="1" value={selectedObject.wordSpacing ?? 0} onPointerDown={saveHistory} onChange={(event) => updateSelected({ wordSpacing: Number(event.target.value) })} /><input aria-label="Word spacing in pixels" className="number-input" type="number" min="-100" max="200" value={selectedObject.wordSpacing ?? 0} onFocus={saveHistory} onChange={(event) => updateSelected({ wordSpacing: Number(event.target.value) || 0 })} /><button type="button" onClick={() => { saveHistory(); updateSelected({ wordSpacing: 0 }); }}>Reset</button></div>
                <label className="field-label" htmlFor="letter-spacing">Letter spacing <span>{selectedObject.letterSpacing ?? 0}px</span></label>
                <div className="font-size-controls"><input id="letter-spacing" className="size-range" type="range" min="-5" max="20" step="0.5" value={selectedObject.letterSpacing ?? 0} onPointerDown={saveHistory} onChange={(event) => updateSelected({ letterSpacing: Number(event.target.value) })} /><input aria-label="Letter spacing in pixels" className="number-input" type="number" min="-50" max="100" step="0.5" value={selectedObject.letterSpacing ?? 0} onFocus={saveHistory} onChange={(event) => updateSelected({ letterSpacing: Number(event.target.value) || 0 })} /><button type="button" onClick={() => { saveHistory(); updateSelected({ letterSpacing: 0 }); }}>Reset</button></div>
                {!((typeof CanvasRenderingContext2D !== "undefined") && ("letterSpacing" in CanvasRenderingContext2D.prototype) && ("wordSpacing" in CanvasRenderingContext2D.prototype)) && <p className="panel-hint">This browser lacks canvas spacing support. CSS preview spacing is available; exports may use default spacing.</p>}
                <label className="field-label" htmlFor="line-height">Line height <span>{(selectedObject.lineHeight ?? 1.25).toFixed(2)}×</span></label>
                <input id="line-height" className="size-range" type="range" min="0.8" max="3" step="0.05" value={selectedObject.lineHeight ?? 1.25} onPointerDown={saveHistory} onChange={(event) => updateSelected({ lineHeight: Number(event.target.value) })} />
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="properties">
                <summary>Position</summary>
                <label className="field-label" htmlFor="text-position-x">X position (%)</label>
                <input id="text-position-x" className="number-input" type="number" step="0.1" value={selectedObject.x} onChange={(event) => updateSelected({ x: Number(event.target.value) || 0 })} />
                <label className="field-label" htmlFor="text-position-y">Y position (%)</label>
                <input id="text-position-y" className="number-input" type="number" step="0.1" value={selectedObject.y} onChange={(event) => updateSelected({ y: Number(event.target.value) || 0 })} />
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="layers">
                <summary>Layer</summary>
                <div className="text-layer-actions">
                  <button disabled={selectedLayerIndex >= objects.length - 1} onClick={() => moveSelectedLayer(1)}>Bring Forward</button>
                  <button disabled={selectedLayerIndex <= 0} onClick={() => moveSelectedLayer(-1)}>Send Backward</button>
                  <button disabled={selectedLayerIndex >= objects.length - 1} onClick={() => moveSelectedLayer("front")}>Bring to Front</button>
                  <button disabled={selectedLayerIndex <= 0} onClick={() => moveSelectedLayer("back")}>Send to Back</button>
                </div>
              </details>
            </>}
            {selectedObject?.type === "shape" && <>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="shape">
                <summary>Shape</summary>
              <label className="field-label color-label">Shape color<input type="color" value={selectedObject.color ?? "#d5ad62"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ color: event.target.value })} /></label>
              {renderNativeCmykFields("color")}
              {(selectedObject.shape === "custom" || primitiveVectorShapes.includes(selectedObject.shape)) && <>
                <label className="effect-toggle"><input type="checkbox" checked={selectedObject.fillEnabled !== false} onChange={(event) => updateSelected({ fillEnabled: event.target.checked })} />Fill enabled</label>
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.strokeEnabled)} onChange={(event) => updateSelected({ strokeEnabled: event.target.checked })} />Stroke enabled</label>
                <label className="field-label color-label">Stroke color<input type="color" value={selectedObject.strokeColor ?? "#17352c"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ strokeColor: event.target.value })} /></label>
                {renderNativeCmykFields("strokeColor")}
                <label className="field-label" htmlFor="custom-stroke-width">Stroke width <span>{selectedObject.strokeWidth ?? 1}</span></label>
                <input id="custom-stroke-width" className="size-range" type="range" min="0.5" max="12" step="0.5" value={selectedObject.strokeWidth ?? 1} onChange={(event) => updateSelected({ strokeWidth: Number(event.target.value) })} />
                <label className="field-label" htmlFor="vector-fill-opacity">Fill opacity <span>{selectedObject.fillOpacity == null ? 100 : Math.round(selectedObject.svgImported ? selectedObject.fillOpacity * 100 : selectedObject.fillOpacity)}%</span></label>
                <input id="vector-fill-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.fillOpacity == null ? 100 : selectedObject.svgImported ? selectedObject.fillOpacity * 100 : selectedObject.fillOpacity} onPointerDown={saveHistory} onChange={(event) => updateSelected({ fillOpacity: selectedObject.svgImported ? Number(event.target.value) / 100 : Number(event.target.value) })} />
                <label className="field-label" htmlFor="vector-stroke-opacity">Stroke opacity <span>{selectedObject.strokeOpacity == null ? 100 : Math.round(selectedObject.svgImported ? selectedObject.strokeOpacity * 100 : selectedObject.strokeOpacity)}%</span></label>
                <input id="vector-stroke-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.strokeOpacity == null ? 100 : selectedObject.svgImported ? selectedObject.strokeOpacity * 100 : selectedObject.strokeOpacity} onPointerDown={saveHistory} onChange={(event) => updateSelected({ strokeOpacity: selectedObject.svgImported ? Number(event.target.value) / 100 : Number(event.target.value) })} />
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.effectStrokeEnabled)} onChange={(event) => { saveHistory(); updateSelected({ effectStrokeEnabled: event.target.checked }); }} />Effects stroke enabled</label>
                {selectedObject.effectStrokeEnabled && <>
                  <label className="field-label color-label">Effects stroke color<input type="color" value={selectedObject.effectStrokeColor ?? "#17352c"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ effectStrokeColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="effect-stroke-width">Effects stroke width <span>{selectedObject.effectStrokeWidth ?? 2}</span></label>
                  <input id="effect-stroke-width" className="size-range" type="range" min="0.5" max="12" step="0.5" value={selectedObject.effectStrokeWidth ?? 2} onPointerDown={(event) => beginEffectRangeHistory("effectStrokeWidth", event)} onPointerUp={(event) => endEffectRangeHistory("effectStrokeWidth", event)} onKeyDown={(event) => beginEffectRangeHistory("effectStrokeWidth", event)} onBlur={() => endEffectRangeHistory("effectStrokeWidth")} onChange={(event) => updateSelected({ effectStrokeWidth: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="effect-stroke-opacity">Effects stroke opacity <span>{selectedObject.effectStrokeOpacity ?? 100}%</span></label>
                  <input id="effect-stroke-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.effectStrokeOpacity ?? 100} onPointerDown={(event) => beginEffectRangeHistory("effectStrokeOpacity", event)} onPointerUp={(event) => endEffectRangeHistory("effectStrokeOpacity", event)} onKeyDown={(event) => beginEffectRangeHistory("effectStrokeOpacity", event)} onBlur={() => endEffectRangeHistory("effectStrokeOpacity")} onChange={(event) => updateSelected({ effectStrokeOpacity: Number(event.target.value) })} />
                </>}
                {selectedObject.shape === "custom" && <>
                <label className="effect-toggle"><input type="checkbox" checked={activeTool === "node"} onChange={(event) => { setActiveTool(event.target.checked ? "node" : "select"); setSelectedNodeIndex(null); }} />Edit vector nodes</label>
                <div className="editor-menu-actions">
                  <button type="button" onClick={addNodeToSelectedPath}>Add node</button>
                  <button type="button" disabled={selectedNodeIndex == null} onClick={removeSelectedNode}>Delete node</button>
                </div>
                <button type="button" disabled={selectedNodeIndex == null} onClick={toggleSelectedNodeType}>Toggle corner / smooth</button>
                </>}
              </>}
              {primitiveVectorShapes.includes(selectedObject.shape) && <button type="button" className="replace-image-btn" onClick={convertSelectedToCurves}>Convert to Curves</button>}
              <label className="effect-toggle"><input type="checkbox" checked={selectedObject.keepAspectRatio ?? proportionalShapeIds.has(selectedObject.shape)} onChange={(event) => updateSelected({ keepAspectRatio: event.target.checked })} />Keep proportions</label>
              <label className="field-label" htmlFor="shape-width">Width <span>{selectedObject.width ?? (selectedShapeIsVector ? 38 : 140)}{selectedShapeIsVector ? "%" : "px"}</span></label>
              <input id="shape-width" className="size-range" type="range" min={selectedShapeIsVector ? 8 : 16} max={selectedShapeIsVector ? 92 : 500} value={selectedObject.width ?? (selectedShapeIsVector ? 38 : 140)} onChange={(event) => updateSelected({ width: Number(event.target.value) })} />
              <label className="field-label" htmlFor="shape-height">Height <span>{selectedObject.height ?? (selectedShapeIsVector ? 38 : 16)}{selectedShapeIsVector ? "%" : "px"}</span></label>
              <input id="shape-height" className="size-range" type="range" min={selectedShapeIsVector ? 8 : 1} max={selectedShapeIsVector ? 92 : 500} value={selectedObject.height ?? (selectedShapeIsVector ? 38 : 16)} onChange={(event) => updateSelected({ height: Number(event.target.value) })} />
              <div className="shape-layer-actions">
                <button onClick={duplicateSelected}>Duplicate</button>
                <button disabled={selectedLayerIndex === objects.length - 1} onClick={() => moveSelectedLayer(1)}>Bring Forward</button>
                <button disabled={selectedLayerIndex <= 0} onClick={() => moveSelectedLayer(-1)}>Send Backward</button>
              </div>
              <p className="panel-hint">Drag the shape on the canvas to position it.</p>
              </details>
            </>}
            {selectedObject?.type === "image" && <>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="image">
                <summary>Image</summary>
              <button className="replace-image-btn" type="button" onClick={beginImageCrop}>Crop image</button>
              <button className="replace-image-btn" type="button" onClick={() => openImageTrace(selectedObject)}>Trace Bitmap / Vector Trace</button>
              <button className="replace-image-btn" type="button" onClick={() => setEditingImageId(selectedObject.id)}>Edit image / Remove background</button>
              <button className="replace-image-btn" onClick={() => uploadRef.current?.click()}>Replace image</button>
              <label className="field-label" htmlFor="image-size">Image width <span>{selectedObject.width ?? 36}%</span></label>
              <input id="image-size" className="size-range" type="range" min="3" max={Math.max(100, Math.ceil((selectedObject.width ?? 36) * 2))} value={selectedObject.width ?? 36} onChange={(event) => updateSelected({ width: Number(event.target.value) })} />
              <label className="field-label" htmlFor="image-rotation">Rotation <span>{selectedObject.rotation ?? 0}°</span></label>
              <input id="image-rotation" className="size-range" type="range" min="-180" max="180" value={selectedObject.rotation ?? 0} onPointerDown={saveHistory} onChange={(event) => updateSelected({ rotation: Number(event.target.value) })} />
              <label className="field-label" htmlFor="image-opacity">Transparency <span>{100 - (selectedObject.opacity ?? 100)}%</span></label>
              <input id="image-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.opacity ?? 100} onPointerDown={saveHistory} onChange={(event) => updateSelected({ opacity: Number(event.target.value) })} />
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section image-filters-section" data-docker-section="image">
                <summary>Image Filters</summary>
                <div className="image-filter-presets" aria-label="Image filter presets">
                  {Object.entries(IMAGE_FILTER_PRESETS).map(([name, filters]) => <button key={name} type="button" onClick={() => { saveHistory(); updateSelected({ imageFilters: { ...filters } }); }}>{name}</button>)}
                </div>
                {[
                  ["brightness", "Brightness", 0, 200, "%", 100], ["contrast", "Contrast", 0, 200, "%", 100],
                  ["saturation", "Saturation", 0, 200, "%", 100], ["exposure", "Exposure", -2, 2, " EV", 0],
                  ["warmth", "Warmth", -100, 100, "", 0], ["hue", "Hue", -180, 180, "°", 0],
                  ["blur", "Blur", 0, 20, "px", 0], ["grayscale", "Grayscale", 0, 100, "%", 0], ["sepia", "Sepia", 0, 100, "%", 0],
                ].map(([key, label, min, max, unit, fallback]) => {
                  const value = normalizeImageFilters(selectedObject.imageFilters)[key] ?? fallback;
                  return <div className="image-filter-control" key={key}><label className="field-label" htmlFor={`image-filter-${key}`}>{label}<span>{value}{unit}</span></label><input id={`image-filter-${key}`} aria-label={`${label} adjustment`} className="size-range" type="range" min={min} max={max} step={key === "exposure" ? 0.05 : 1} value={value} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageFilters: { ...normalizeImageFilters(selectedObject.imageFilters), [key]: Number(event.target.value) } })} /></div>;
                })}
                <button type="button" className="replace-image-btn" onClick={() => { saveHistory(); updateSelected({ imageFilters: { ...DEFAULT_IMAGE_FILTERS } }); }}>Reset Filters</button>
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section image-effects-section" data-docker-section="effects">
                <summary>Image Effects</summary>
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.imageOutlineEnabled)} onChange={(event) => { saveHistory(); updateSelected({ imageOutlineEnabled: event.target.checked }); }} />Enable outline</label>
                {selectedObject.imageOutlineEnabled && <>
                  <label className="field-label color-label">Outline color<input type="color" value={selectedObject.imageOutlineColor ?? "#ffffff"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageOutlineColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="image-outline-width">Outline thickness <span>{selectedObject.imageOutlineWidth ?? 2}px</span></label><input id="image-outline-width" className="size-range" type="range" min="0.5" max="20" step="0.5" value={selectedObject.imageOutlineWidth ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageOutlineWidth: Number(event.target.value) })} />
                </>}
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.imageShadowEnabled)} onChange={(event) => { saveHistory(); updateSelected({ imageShadowEnabled: event.target.checked }); }} />Enable outer shadow</label>
                {selectedObject.imageShadowEnabled && <>
                  <label className="field-label color-label">Shadow color<input type="color" value={selectedObject.imageShadowColor ?? "#000000"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageShadowColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="image-shadow-x">Horizontal offset <span>{selectedObject.imageShadowOffsetX ?? 2}px</span></label><input id="image-shadow-x" className="size-range" type="range" min="-40" max="40" value={selectedObject.imageShadowOffsetX ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageShadowOffsetX: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="image-shadow-y">Vertical offset <span>{selectedObject.imageShadowOffsetY ?? 3}px</span></label><input id="image-shadow-y" className="size-range" type="range" min="-40" max="40" value={selectedObject.imageShadowOffsetY ?? 3} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageShadowOffsetY: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="image-shadow-blur">Blur <span>{selectedObject.imageShadowBlur ?? 8}px</span></label><input id="image-shadow-blur" className="size-range" type="range" min="0" max="40" value={selectedObject.imageShadowBlur ?? 8} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageShadowBlur: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="image-shadow-opacity">Opacity <span>{selectedObject.imageShadowOpacity ?? 55}%</span></label><input id="image-shadow-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.imageShadowOpacity ?? 55} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageShadowOpacity: Number(event.target.value) })} />
                </>}
                <label className="effect-toggle"><input type="checkbox" checked={Boolean(selectedObject.imageInnerShadowEnabled)} onChange={(event) => { saveHistory(); updateSelected({ imageInnerShadowEnabled: event.target.checked }); }} />Enable inner shadow</label>
                {selectedObject.imageInnerShadowEnabled && <>
                  <label className="field-label color-label">Inner shadow color<input type="color" value={selectedObject.imageInnerShadowColor ?? "#000000"} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageInnerShadowColor: event.target.value })} /></label>
                  <label className="field-label" htmlFor="image-inner-shadow-x">Horizontal offset <span>{selectedObject.imageInnerShadowOffsetX ?? 2}px</span></label><input id="image-inner-shadow-x" className="size-range" type="range" min="-30" max="30" value={selectedObject.imageInnerShadowOffsetX ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageInnerShadowOffsetX: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="image-inner-shadow-y">Vertical offset <span>{selectedObject.imageInnerShadowOffsetY ?? 2}px</span></label><input id="image-inner-shadow-y" className="size-range" type="range" min="-30" max="30" value={selectedObject.imageInnerShadowOffsetY ?? 2} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageInnerShadowOffsetY: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="image-inner-shadow-blur">Blur <span>{selectedObject.imageInnerShadowBlur ?? 6}px</span></label><input id="image-inner-shadow-blur" className="size-range" type="range" min="0" max="30" value={selectedObject.imageInnerShadowBlur ?? 6} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageInnerShadowBlur: Number(event.target.value) })} />
                  <label className="field-label" htmlFor="image-inner-shadow-opacity">Opacity <span>{selectedObject.imageInnerShadowOpacity ?? 55}%</span></label><input id="image-inner-shadow-opacity" className="size-range" type="range" min="0" max="100" value={selectedObject.imageInnerShadowOpacity ?? 55} onPointerDown={saveHistory} onChange={(event) => updateSelected({ imageInnerShadowOpacity: Number(event.target.value) })} />
                </>}
              </details>
              <details open={!window.matchMedia(COMPACT_EDITOR_QUERY).matches} className="text-section" data-docker-section="image">
                <summary>Position</summary>
                <label className="field-label" htmlFor="image-position-x">X position (%)</label>
                <input id="image-position-x" className="number-input" type="number" step="0.1" value={selectedObject.x} onChange={(event) => updateSelected({ x: Number(event.target.value) || 0 })} />
                <label className="field-label" htmlFor="image-position-y">Y position (%)</label>
                <input id="image-position-y" className="number-input" type="number" step="0.1" value={selectedObject.y} onChange={(event) => updateSelected({ y: Number(event.target.value) || 0 })} />
              </details>
              <p className="panel-hint">Drag the image on the canvas to position it.</p>
            </>}
            {dockerTab === "contour" && <section className="docker-tool-settings"><h3>Contour</h3><label className="field-label">Distance ({sizeUnit})</label><input className="number-input" aria-label="Contour distance" type="number" min="0.01" value={contourDistanceDisplay} onChange={(event) => { const next = toCssPixels(event.target.value, sizeUnit); if (next) setContourDistance(Math.max(1, Math.min(200, next))); }} /><label className="field-label">Steps</label><input className="number-input" aria-label="Contour steps" type="number" min="1" max="10" value={contourSteps} onChange={(event) => setContourSteps(Math.max(1, Math.min(10, Number(event.target.value) || 1)))} /><label className="field-label">Direction</label><select aria-label="Contour direction" className="font-select" value={contourDirection} onChange={(event) => setContourDirection(event.target.value)}><option value="outward">Outside</option><option value="inward">Inside</option></select><button type="button" onClick={createContours} disabled={!selectedIds.length}>Create Contour</button>{selectedIds.some((id) => Boolean(findContourRoot(objects,id))) && <><button type="button" onClick={releaseContour}>Release</button><button type="button" onClick={expandContour}>Expand</button><button type="button" onClick={breakApartContour}>Break Apart</button></>}</section>}
            {dockerTab === "blend" && <section className="docker-tool-settings"><h3>Blend</h3>
              <label className="field-label">Steps<input className="number-input" aria-label="Docker Blend steps" type="number" min="1" max="64" value={blendSteps} onChange={(event) => setBlendSteps(Math.max(1, Math.min(64, Number(event.target.value) || 1)))} /></label>
              <label className="field-label">Spacing<select aria-label="Docker Blend spacing mode" className="font-select" value={blendSpacingMode} onChange={(event) => setBlendSpacingMode(event.target.value)}><option value="steps">Steps</option><option value="equal-gap">Equal visual gap</option><option value="distance">Path distance</option></select></label>
              {blendSpacingMode === "distance" && <label className="field-label">Distance<input aria-label="Docker Blend distance" className="number-input" type="number" min="0.1" value={blendDistance} onChange={(event) => setBlendDistance(Math.max(.1, Number(event.target.value) || .1))} /></label>}
              <label className="field-label">Rotation<input className="number-input" aria-label="Docker Blend rotation" type="number" step="0.1" value={blendRotation} onChange={(event) => setBlendRotation(Number(event.target.value) || 0)} /></label>
              <label className="field-label">Orientation<select aria-label="Docker Blend orientation" className="font-select" value={blendOrientation} onChange={(event) => setBlendOrientation(event.target.value)}><option value="fixed">Fixed</option><option value="along-path">Along Path</option></select></label>
              <label className="field-label">Object acceleration<input className="number-input" aria-label="Docker Blend object acceleration" type="number" min="-100" max="100" value={blendObjectAcceleration} onChange={(event) => setBlendObjectAcceleration(Math.max(-100, Math.min(100, Number(event.target.value) || 0)))} /></label>
              <label className="field-label">Color acceleration<input className="number-input" aria-label="Docker Blend color acceleration" type="number" min="-100" max="100" value={blendColorAcceleration} onChange={(event) => setBlendColorAcceleration(Math.max(-100, Math.min(100, Number(event.target.value) || 0)))} /></label>
              <label className="field-label">Color progression<select className="font-select" aria-label="Docker Blend color progression" value={blendColorProgression} onChange={(event) => setBlendColorProgression(event.target.value)}><option value="direct">Direct</option><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label>
              <label className="field-label">Node mapping<input className="number-input" aria-label="Docker Blend node mapping" type="number" min="-128" max="128" value={blendNodeOffset} onChange={(event) => setBlendNodeOffset(Number(event.target.value) || 0)} /></label>
              <button type="button" disabled={selectedIds.length !== 2} onClick={() => createBlend()}>Create Blend</button>{selectedBlendRoot && <button type="button" onClick={breakApartBlend}>Break Apart Blend</button>}
            </section>}
            {dockerTab === "image" && selectedObject?.type !== "image" && <section className="docker-tool-settings"><h3>Image</h3><p className="panel-hint">Select an image object to edit its dimensions, filters, and effects.</p></section>}
            {dockerTab === "envelope" && <section className="docker-tool-settings"><h3>Envelope</h3>{selectedObject?.shape === "custom" ? <><p className="panel-hint">Drag the four corner handles on the selected vector to reshape it.</p><button type="button" onClick={activateEnvelopeTool}>Edit Envelope</button></> : <p className="panel-hint">Convert a shape to curves, then select it to edit its envelope.</p>}</section>}
            {!selectedObject && dockerTab === "properties" && <p className="panel-empty">Choose a tool to add an element to your poster.</p>}
          </aside>
          </aside>
          {flyoutPortal}
          <aside className="desktop-color-rail" aria-label="Desktop color palette">
            {renderColorPalette()}
          </aside>
        </div>
        <div className="editor-workspace-footer">
          <div className="workspace-page-tabs">{renderPageTabs()}</div>
          <div className="mobile-persistent-color-palette" aria-label="Color palette">{renderColorPalette(true)}</div>
          <section className="document-used-colors" aria-label="Document used colors"><span>Used colors</span><div className="document-used-colors-list">{collectArtworkColors(pages.flatMap((page) => String(page.id) === String(currentPageId) ? objects : page.objects ?? []), [background, ...backgroundGradientColors]).map((color) => <button key={color} type="button" aria-label={`Apply ${color} to ${paletteTarget}`} title={`${color} · Apply ${paletteTarget}`} style={{ "--swatch-color": getDisplayColor(color) }} onClick={() => applyPaletteColor(color)} />)}</div></section>
        </div>
        {helpDialogOpen && <div className="document-size-backdrop" role="presentation" onClick={() => setHelpDialogOpen(false)}>
          <section className="document-size-dialog help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-dialog-title" onClick={(event) => event.stopPropagation()}>
            <header className="document-size-header"><div><span>HELP</span><h2 id="help-dialog-title"><ToolIcon name="help" />Qadri Poster Maker Help</h2><p>Keyboard shortcuts, about, and tool reference</p></div><button type="button" aria-label="Close Help" title="Close Help" onClick={() => setHelpDialogOpen(false)}>×</button></header>
            <div className="help-dialog-tabs" role="tablist" aria-label="Help sections">
              <button type="button" role="tab" aria-selected={helpDialogSection === "shortcuts"} className={helpDialogSection === "shortcuts" ? "is-current" : ""} onClick={() => setHelpDialogSection("shortcuts")}>Keyboard Shortcuts</button>
              <button type="button" role="tab" aria-selected={helpDialogSection === "tools"} className={helpDialogSection === "tools" ? "is-current" : ""} onClick={() => setHelpDialogSection("tools")}>Tool Reference</button>
              <button type="button" role="tab" aria-selected={helpDialogSection === "guide"} className={helpDialogSection === "guide" ? "is-current" : ""} onClick={() => setHelpDialogSection("guide")}>User Guide</button>
              <button type="button" role="tab" aria-selected={helpDialogSection === "about"} className={helpDialogSection === "about" ? "is-current" : ""} onClick={() => setHelpDialogSection("about")}>About</button>
            </div>
            <div className="help-dialog-body">
              {helpDialogSection === "guide" && <>
                <p className="editor-menu-help"><strong>Getting started</strong><br />Open or create a poster, draw with the left toolbox, select an object, and edit it in the right properties panel or the context bar. Use the top menus for file, edit, view, object, arrange, vector, text, and effects commands.</p>
                <p className="editor-menu-help"><strong>Import and export</strong><br />Use File &rarr; Import for SVG / PNG / JPG / EPS, and File &rarr; Export or Export As&hellip; for PNG / SVG / PDF through the export dialog. Projects save and open as QPM, with automatic recovery.</p>
                <p className="editor-menu-help"><strong>Reference documentation</strong><br />See docs/MOBILE_UI_REDESIGN.md, docs/MOBILE_UI_IMPLEMENTATION.md, and MANUAL_TEST_CHECKLIST.md in the project for detailed design and testing notes.</p>
              </>}
              {helpDialogSection === "shortcuts" && <>
                <p className="editor-menu-help"><strong>Editing</strong><br />Ctrl/Cmd + Z: Undo<br />Ctrl/Cmd + Shift + Z: Redo<br />Delete / Backspace: Remove selection<br />Ctrl/Cmd + C / X / V: Copy / Cut / Paste<br />Ctrl/Cmd + A: Select all<br />Ctrl/Cmd + D: Duplicate</p>
                <p className="editor-menu-help"><strong>View and navigation</strong><br />+ / =: Zoom in &nbsp;·&nbsp; -: Zoom out &nbsp;·&nbsp; 0: Fit page &nbsp;·&nbsp; 1: Actual size<br />Ctrl/Cmd + Shift + F: Fit selection &nbsp;·&nbsp; Ctrl/Cmd + Shift + A: Fit drawing<br />Ctrl/Cmd + Shift + D: Toggle properties docker</p>
                <p className="editor-menu-help"><strong>Drawing and escaping</strong><br />Esc: Cancel drawing / deselect / close menu<br />Enter: Finish a Bézier or pen path</p>
              </>}
              {helpDialogSection === "tools" && <>
                <p className="editor-menu-help"><strong>Selection and shapes</strong>: Pick / Selection, Multi-select, Rectangle, Ellipse, Polygon, Pen, Bézier, Freehand, and Shape / Node editing.</p>
                <p className="editor-menu-help"><strong>Vector operations</strong>: Convert to Curves, Weld, Trim, Intersect, Combine, Break Apart, Contour, Blend, PowerClip, and Smart Fill / Interactive Fill.</p>
                <p className="editor-menu-help"><strong>Arrangement</strong>: Group / Ungroup, Lock / Unlock, Bring Forward / Send Backward, Bring to Front / Send to Back, and alignment.</p>
                <p className="editor-menu-help"><strong>Text</strong>: Font family and size, bold / italic / underline, alignment, direction (LTR / RTL), and text color. Urdu and Arabic use Noto Nastaliq and other existing fonts with right-to-left behavior preserved.</p>
              </>}
              {helpDialogSection === "about" && <>
                <p className="editor-menu-help"><strong>Qadri Poster Maker</strong> is a desktop vector-design inspired poster editor for Islamic and general graphic design. It supports SVG / PNG / JPG / EPS import, QPM project save / open, PNG / JPG / SVG / PDF export, Smart Fill, Blend, Contour, PowerClip, Eyedropper, and full undo / redo.</p>
                <p className="editor-menu-help">Text is stored and rendered as UTF-8, preserving Urdu, Arabic, and Nastaliq script and right-to-left behavior.</p>
              </>}
            </div>
          </section>
        </div>}
        {documentSizeOpen && <div className="document-size-backdrop" role="presentation">
          <section className="document-size-dialog" role="dialog" aria-modal="true" aria-labelledby="document-size-title">
            <header className="document-size-header"><div><span>DOCUMENT</span><h2 id="document-size-title"><ToolIcon name="settings" />Page Setup</h2><p>Page size, print resolution, units, color, and background</p></div><button type="button" aria-label="Close Page Setup" title="Close Page Setup" onClick={closePageSetup}>×</button></header>
            <div className="size-picker mobile-size-picker">
              <label htmlFor="mobile-canvas-size"><span className="page-setup-field-label"><ToolIcon name="rectangle" />Canvas size</span><select id="mobile-canvas-size" value={canvasSize} onChange={(event) => { changeCanvasSize(event.target.value); if (window.matchMedia(COMPACT_EDITOR_QUERY).matches && event.target.value !== "Custom") setDocumentSizeOpen(false); }}>{Object.keys(canvasSizes).map((size) => <option key={size}>{size}</option>)}<option value="Custom">Custom dimensions</option></select></label>
              <label htmlFor="page-orientation"><span className="page-setup-field-label"><ToolIcon name="rotate" />Orientation</span><select id="page-orientation" aria-label="Page orientation" value={pageOrientation} onChange={(event) => updatePageOrientation(event.target.value)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option><option value="square">Square</option></select></label>
              <label htmlFor="mobile-canvas-unit"><span className="page-setup-field-label"><ToolIcon name="settings" />Units</span><select id="mobile-canvas-unit" aria-label="Page measurement units" value={sizeUnit} onChange={(event) => { setSizeUnit(event.target.value); setDimensionError(""); }}><option value="mm">Millimeters (mm)</option><option value="cm">Centimeters (cm)</option><option value="in">Inches (in)</option><option value="ft">Feet (ft)</option><option value="px">Pixels (px)</option></select></label>
              {canvasSize === "Custom" && <div className="custom-size-fields"><label>Width<input aria-label={`Custom width in ${sizeUnit}`} type="number" min="0.01" max={formatUnitValue(50_000, sizeUnit)} step={({ px: 1, mm: 0.01, cm: 0.001, in: 0.0001, ft: 0.00001 })[sizeUnit]} value={formatUnitValue(customWidth, sizeUnit)} onChange={(event) => updateCustomDimension("width", event.target.value)} /></label><label>Height<input aria-label={`Custom height in ${sizeUnit}`} type="number" min="0.01" max={formatUnitValue(50_000, sizeUnit)} step={({ px: 1, mm: 0.01, cm: 0.001, in: 0.0001, ft: 0.00001 })[sizeUnit]} value={formatUnitValue(customHeight, sizeUnit)} onChange={(event) => updateCustomDimension("height", event.target.value)} /></label></div>}
              <span className="size-picker-physical" aria-live="polite">{pageSizeSummary}</span>
              <label htmlFor="mobile-print-dpi"><span className="page-setup-field-label"><ToolIcon name="settings" />Print resolution</span><select id="mobile-print-dpi" value={printDpi} onChange={(event) => setPrintDpi(Number(event.target.value))}><option value="150">150 DPI</option><option value="300">300 DPI</option><option value="600">600 DPI</option></select></label>
              <span className="size-picker-print">Print export: {previewExportDimensions.width} × {previewExportDimensions.height} px at {Math.round(previewExportDimensions.effectiveDpi)} DPI{previewExportDimensions.wasLimited ? " (memory limit applied)" : ""}</span><small className="size-picker-help">Editor dimensions use 96 CSS pixels per inch. Print resolution changes export pixels, not the editor canvas.</small>{dimensionError && <span className="size-picker-error" role="alert">{dimensionError}</span>}
            </div>
            <section className="page-setup-color">
              <h3>Color &amp; Soft Proof</h3>
              <div className="page-setup-color-fields">
                <label htmlFor="document-color-mode">Color mode<select id="document-color-mode" value={colorSettings.mode} onChange={(event) => changeDocumentColorMode(event.target.value)}><option value="rgb">RGB</option><option value="cmyk">CMYK soft proof</option></select></label>
                {colorSettings.mode === "cmyk" && <>
                  <label htmlFor="cmyk-icc-profile">CMYK ICC profile<select id="cmyk-icc-profile" value={colorSettings.profileId ?? ""} onChange={(event) => { const profileId = event.target.value || null; rememberIccProfile(profileId); setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), profileId })); }}>{iccProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}{profile.isDefault ? " · built-in default" : ""}</option>)}</select></label>
                  <label htmlFor="cmyk-rendering-intent">Rendering intent<select id="cmyk-rendering-intent" value={colorSettings.renderingIntent} onChange={(event) => setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), renderingIntent: event.target.value }))}>{[["relative", "Relative colorimetric"], ["perceptual", "Perceptual"], ["saturation", "Saturation"], ["absolute", "Absolute colorimetric"]].map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
                  <label htmlFor="cmyk-proofing-intent">Proofing intent<select id="cmyk-proofing-intent" value={colorSettings.proofingIntent} onChange={(event) => setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), proofingIntent: event.target.value }))}>{[["relative", "Relative colorimetric"], ["perceptual", "Perceptual"], ["saturation", "Saturation"], ["absolute", "Absolute colorimetric"]].map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
                  <label className="effect-toggle"><input type="checkbox" checked={colorSettings.blackPointCompensation !== false} onChange={(event) => setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), blackPointCompensation: event.target.checked }))} />Black point compensation</label>
                  <button type="button" className="page-setup-color-import" onClick={() => cmykProfileInputRef.current?.click()}>Import CMYK ICC profile</button>
                  <input ref={cmykProfileInputRef} type="file" accept=".icc,.icm" hidden aria-label="Import CMYK ICC profile" onChange={importCmykProfile} />
                </>}
              </div>
              <small className="page-setup-color-status" role="status">{profileImportError || proofStatus}{!profileImportError && colorSettings.mode === "cmyk" && proofMetrics ? ` · proof ${proofMetrics.elapsedMs.toFixed(1)} ms · cache ${proofMetrics.cacheSize}` : ""}</small>
              <small className="size-picker-help">CMYK soft proof changes the editor preview only. Original HEX artwork colors and PDF export are unchanged; switch back to RGB to restore the exact screen colors.</small>
            </section>
            <section className="page-setup-background">
            <details
              className="text-section background-properties"
              open={backgroundPanelOpen}
              onToggle={(event) => setBackgroundPanelOpen(event.currentTarget.open)}
            >
              <summary>Background</summary>
              <label className="field-label" htmlFor="background-mode">Type</label>
              <select id="background-mode" className="font-select" value={backgroundMode} onChange={(event) => setBackgroundMode(event.target.value)}>
                <option value="solid">Solid Color</option>
                <option value="gradient">Gradient</option>
                <option value="upload">Upload Image</option>
                <option value="islamic">Islamic Backgrounds</option>
              </select>
              {backgroundMode === "solid" && <>
                <label className="field-label color-label">Background color<input aria-label="Background color picker" type="color" value={background} onChange={(event) => setBackground(event.target.value)} /></label>
                <label className="field-label" htmlFor="background-hex">HEX</label>
                <input id="background-hex" className="hex-input" type="text" value={background} maxLength="7" pattern="^#[0-9a-fA-F]{6}$" onChange={(event) => { if (/^#[0-9a-fA-F]{6}$/.test(event.target.value)) setBackground(event.target.value); }} />
              </>}
              {backgroundMode === "gradient" && <>
                {[0, 1].map((index) => <label key={index} className="field-label color-label">Color {index + 1}<input aria-label={`Background gradient color ${index + 1}`} type="color" value={backgroundGradientColors[index]} onChange={(event) => setBackgroundGradientColors((current) => current.map((color, colorIndex) => colorIndex === index ? event.target.value : color))} /></label>)}
                <label className="effect-toggle"><input type="checkbox" checked={backgroundGradientThirdEnabled} onChange={(event) => setBackgroundGradientThirdEnabled(event.target.checked)} />Use Color 3</label>
                {backgroundGradientThirdEnabled && <label className="field-label color-label">Color 3<input aria-label="Background gradient color 3" type="color" value={backgroundGradientColors[2]} onChange={(event) => setBackgroundGradientColors((current) => current.map((color, index) => index === 2 ? event.target.value : color))} /></label>}
                <label className="field-label" htmlFor="background-gradient-angle">Gradient angle <span>{backgroundGradientAngle}°</span></label>
                <input id="background-gradient-angle" className="size-range" type="range" min="-180" max="180" value={backgroundGradientAngle} onChange={(event) => setBackgroundGradientAngle(Number(event.target.value))} />
                <div className="field-label">Quick gradients</div>
                <div className="background-gradient-grid">{backgroundGradientPresets.map((preset) => <button key={preset.label} type="button" aria-label={`Apply ${preset.label} background gradient`} style={{ backgroundImage: getCssBackgroundGradient(preset.colors, 35) }} onClick={() => { setBackgroundGradientColors([preset.colors[0], preset.colors[1], preset.colors[2] ?? preset.colors[1]]); setBackgroundGradientThirdEnabled(preset.colors.length > 2); setBackgroundGradientAngle(35); }}><span>{preset.label}</span></button>)}</div>
              </>}
              {backgroundMode === "upload" && <button className="background-upload-btn" type="button" onClick={() => backgroundUploadRef.current?.click()}>{backgroundImage ? "Replace Background Image" : "Upload Background Image"}</button>}
              {backgroundMode === "islamic" && <div className="islamic-background-grid">{islamicBackgrounds.map((design) => <button key={design.id} type="button" className={`islamic-background-card${selectedIslamicBackgroundId === design.id ? " is-selected" : ""}`} aria-pressed={selectedIslamicBackgroundId === design.id} aria-label={`Apply ${design.label} background`} style={{ backgroundImage: `url("${getIslamicBackgroundSvg(design)}")` }} onClick={() => { setSelectedIslamicBackgroundId(design.id); setBackgroundMode("islamic"); }}><span>{design.label}</span></button>)}</div>}
              {backgroundMode !== "solid" && <>
                <label className="effect-toggle"><input type="checkbox" checked={backgroundOverlayEnabled} onChange={(event) => setBackgroundOverlayEnabled(event.target.checked)} />Dark overlay</label>
                {backgroundOverlayEnabled && <label className="field-label" htmlFor="background-overlay-opacity">Overlay opacity <span>{backgroundOverlayOpacity}%</span></label>}
                {backgroundOverlayEnabled && <input id="background-overlay-opacity" className="size-range" type="range" min="0" max="80" value={backgroundOverlayOpacity} onChange={(event) => setBackgroundOverlayOpacity(Number(event.target.value))} />}
              </>}
              <button className="reset-background-btn" type="button" onClick={resetBackground}>Reset Background</button>
            </details>

            </section>
            <footer className="document-size-footer"><button type="button" onClick={closePageSetup}>Apply & Close</button></footer>
          </section>
        </div>}
        {shapePickerOpen && <div className="shape-picker-backdrop" onClick={() => setShapePickerOpen(false)}>
          <section className="shape-picker" role="dialog" aria-modal="true" aria-labelledby="shape-picker-title" onClick={(event) => event.stopPropagation()}>
            <header className="shape-picker-header"><div><span>VECTOR COLLECTION</span><h2 id="shape-picker-title">Choose an Islamic shape</h2></div><button aria-label="Close shapes" onClick={() => setShapePickerOpen(false)}>×</button></header>
            <div className="shape-picker-grid">
              {islamicShapes.map((shape) => <button key={shape.id} className="shape-picker-option" onClick={() => { addShape(shape.id); setShapePickerOpen(false); }}>
                <span className="shape-picker-art"><ShapeArtwork shape={shape.id} color="#ae8a4b" className="shape-picker-svg" /></span>
                <span>{shape.label}</span>
              </button>)}
            </div>
          </section>
        </div>}
        {flowerPickerOpen && (
          <div className="flower-picker-backdrop" onClick={() => setFlowerPickerOpen(false)}>
            <section
              className="flower-picker"
              role="dialog"
              aria-modal="true"
              aria-labelledby="flower-picker-title"
              onClick={(event) => event.stopPropagation()}
            >
              <header className="flower-picker-header">
                <div>
                  <span>DESIGN ELEMENTS</span>
                  <h2 id="flower-picker-title">🌸 Flower Collection</h2>
                  <p>Choose a flower to add it to your poster</p>
                </div>
                <button type="button" aria-label="Close flowers" onClick={() => setFlowerPickerOpen(false)}>×</button>
              </header>
              <FlowerPanel onAddFlower={addFlower} />
            </section>
          </div>
        )}        {editingImageId != null && objects.find((object) => object.id === editingImageId)?.type === "image" && (
          <BackgroundRemover
            imageSrc={resolveImageSource(objects.find((object) => object.id === editingImageId).src)}
            onApply={applyImageEdit}
            onCancel={() => setEditingImageId(null)}
          />
        )}
        {projectDialogOpen && (
          <ProjectManager
            projects={savedProjects}
            activeProjectId={activeProjectId}
            initialName={activeProjectName || templateName}
            initialError={projectStorageError}
            onClose={() => setProjectDialogOpen(false)}
            onSave={persistProject}
            onOpen={async (project) => { if (!confirmProjectReplacement(hasUnsavedProjectChanges)) return; try { await applyProject(project.project, project.id, project.name); } catch (error) { setProjectFileMessage(error.message || "This saved project could not be opened."); return; } setProjectFileHandle(null); setProjectFileMessage(""); setProjectFileBaseline(undefined); baselinePendingRef.current = true; }}
            onUpdate={updateProject}
            onRename={renameProject}
            onDelete={deleteProject}
            onDownloadBackup={downloadProjectBackup}
          />
        )}
        {templateSaveOpen && canEditTemplates && (
          <TemplateSaveDialog
            preview={templatePreview}
            categories={[...new Set(savedTemplates.map((template) => template.category))]}
            initialName={templateName}
            onSave={persistTemplate}
            shared={templateSaveTarget === "online"}
            uploadProgress={templateUploadProgress}
            onClose={() => setTemplateSaveOpen(false)}
          />
        )}
        {templateManagerOpen && (canEditTemplates || savedTemplates.some((template) => template.source !== "online")) && (
          <TemplateManager
            templates={canEditTemplates ? savedTemplates : savedTemplates.filter((template) => template.source !== "online")}
            onClose={() => setTemplateManagerOpen(false)}
            onMetadataChange={updateTemplateMetadata}
            onMove={moveTemplate}
            onReplace={replaceTemplate}
            onDelete={removeTemplate}
          />
        )}
        {exportDialogOpen && (
          <ExportSettings
            initialFormat={exportInitialFormat}
            onExport={downloadPoster}
            onCmykPreview={encodeCmykPreview}
            onProfileChange={(profileId) => { rememberIccProfile(profileId); setColorSettings((current) => ({ ...ensureDocumentColorSettings(current), profileId })); }}
            iccProfiles={iccProfiles}
            iccProfilesLoading={iccProfilesLoading}
            iccProfilesError={iccProfilesError}
            selectedProfileId={colorSettings.profileId ?? ""}
            printResolution={Math.round(previewExportDimensions.effectiveDpi)}
            documentWidthCss={dimensions.width}
            documentHeightCss={dimensions.height}
            onClose={() => setExportDialogOpen(false)}
          />
        )}
        {cropImageId && findObject(objects, cropImageId)?.type === "image" && (
          <ImageCropEditor
            src={resolveImageSource(findObject(objects, cropImageId).src)}
            initialCrop={findObject(objects, cropImageId).crop}
            onApply={applyImageCrop}
            onCancel={() => setCropImageId(null)}
          />
        )}
        {imageTraceSource && <ImageTraceDialog
          source={imageTraceSource.source}
          sourceUrl={imageTraceSource.sourceUrl}
          sourceName={imageTraceSource.sourceName}
          sourceType={imageTraceSource.sourceType}
          sourceWidth={imageTraceSource.sourceWidth}
          sourceHeight={imageTraceSource.sourceHeight}
          cropRect={imageTraceSource.object.crop ? normalizeCropRect(imageTraceSource.object.crop) : null}
          onApply={applyImageTrace}
          onClose={() => setImageTraceSource(null)}
        />}
      </div>
    );
  }

 return (
  <div className="app">
<header className="header">
  <div className="home-brand">
    <button type="button" className="home-logo-trigger" aria-label="Qadri Poster Maker home" onClick={handleLogoClick}><img className="logo" src="/qadri-master-icon.png" alt="Qadri Poster Maker logo" /></button>
    <div><strong>Qadri Poster Maker</strong><span>Design Studio</span></div>
  </div>

</header>
    <main>
        <section className="hero">
          <h2>اپنا خوبصورت اسلامی پوسٹر بنائیں</h2>

          <p>Design and save editable posters with your own text, images and artwork.</p>

          <button
            className="create-btn"
            onClick={startBlankPoster}
          >
            ＋ Create New Poster
          </button>
        </section>

        {canEditTemplates && <section className="local-admin-controls" aria-label="Template administration">
          <div><strong>Template administrator signed in</strong><p>Shared template changes are checked by the Cloudflare API.</p></div>
          <div><button type="button" onClick={() => setTemplateManagerOpen(true)}>Manage Templates</button><button type="button" onClick={handleAdminSignOut}>Admin Sign Out</button></div>
        </section>}
        {!canEditTemplates && adminLoginEntryVisible && <button type="button" className="admin-login-reveal" disabled={!onlineTemplatesConfigured} onClick={() => setAdminLoginOpen(true)}>Admin Login</button>}
        {!canEditTemplates && savedTemplates.some((template) => template.source !== "online") && <button type="button" onClick={() => setTemplateManagerOpen(true)}>Manage Browser Templates</button>}
        {!onlineTemplatesConfigured && <p className="template-storage-status">Online template gallery is not configured. Set VITE_TEMPLATE_API_URL to enable shared templates.</p>}
        {adminLoginOpen && <div className="template-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAdminLoginOpen(false); }}>
          <form className="template-modal template-save-modal" onSubmit={handleAdminLogin}>
            <header className="template-modal-header"><div><span>SECURE ADMIN ACCESS</span><h2>Admin Login</h2></div><button type="button" onClick={() => setAdminLoginOpen(false)}>×</button></header>
            <div className="template-save-content">
              <label>Email<input type="email" autoComplete="username" required value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} /></label>
              <label>Admin access key<input type="password" autoComplete="current-password" required value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} /></label>
              {adminLoginError && <p className="template-error" role="alert">{adminLoginError}</p>}
            </div>
            <footer className="template-modal-footer"><button type="button" onClick={() => setAdminLoginOpen(false)}>Cancel</button><button className="template-primary" type="submit" disabled={adminLoginBusy}>{adminLoginBusy ? "Signing in…" : "Sign In"}</button></footer>
          </form>
        </div>}
        {templateStorageLoading && <p className="template-storage-status">Loading local templates…</p>}
        {onlineTemplatesLoading && <p className="template-storage-status" role="status">Loading shared templates…</p>}
        {templateStorageError && <div className="template-storage-error" role="alert"><span>{templateStorageError}</span><button type="button" disabled={!onlineTemplatesConfigured} onClick={() => refreshTemplateList().catch((error) => setTemplateStorageError(error.message || "Templates could not be refreshed."))}>Retry</button></div>}

        <h2 className="section-title">Published Templates</h2>
        <TemplateGallery
          templates={publicGalleryTemplates}
          onSelect={selectTemplate}
          loadingTemplateId={openingTemplateId}
        />
      </main>

      {templateManagerOpen && (canEditTemplates || savedTemplates.some((template) => template.source !== "online")) && (
        <TemplateManager
          templates={canEditTemplates ? savedTemplates : savedTemplates.filter((template) => template.source !== "online")}
          onClose={() => setTemplateManagerOpen(false)}
          onMetadataChange={updateTemplateMetadata}
          onMove={moveTemplate}
          onReplace={replaceTemplate}
          onDelete={removeTemplate}
          onCleanup={canEditTemplates ? cleanupSharedAssets : undefined}
        />
      )}

      <footer>
        <p>© 2026 Qadri Poster Maker</p>
      </footer>
    </div>
  );
}

export default App;
