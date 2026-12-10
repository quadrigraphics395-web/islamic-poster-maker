export const QADRI_COLOR_PALETTE = [
  { name: "White", hex: "#ffffff" }, { name: "Black", hex: "#111111" },
  { name: "Charcoal", hex: "#343a40" }, { name: "Grey", hex: "#808080" },
  { name: "Light Grey", hex: "#d9dedb" }, { name: "Cream", hex: "#fff4dc" },
  { name: "Red", hex: "#e53935" }, { name: "Dark Red", hex: "#9f2020" },
  { name: "Coral", hex: "#ff725e" }, { name: "Orange", hex: "#f28c28" },
  { name: "Amber", hex: "#f5b82e" }, { name: "Yellow", hex: "#ffdf35" },
  { name: "Lime", hex: "#a8c936" }, { name: "Green", hex: "#23844a" },
  { name: "Forest Green", hex: "#174d37" }, { name: "Teal", hex: "#168c8c" },
  { name: "Cyan", hex: "#29c6d1" }, { name: "Sky Blue", hex: "#55a9ed" },
  { name: "Blue", hex: "#2875d2" }, { name: "Navy", hex: "#173b6c" },
  { name: "Indigo", hex: "#5147b8" }, { name: "Purple", hex: "#854cb8" },
  { name: "Violet", hex: "#bd65d4" }, { name: "Pink", hex: "#ed6ca2" },
  { name: "Rose", hex: "#bd4967" }, { name: "Brown", hex: "#79543a" },
  { name: "Gold", hex: "#c49a45" }, { name: "Sand", hex: "#d8bf91" },
  { name: "Sage", hex: "#a4b7a2" }, { name: "Mint", hex: "#9ed8ba" },
  { name: "Pale Blue", hex: "#b8d8ef" }, { name: "Lavender", hex: "#d5c6ed" },
];

export function normalizeHexColor(color) {
  if (typeof color !== "string") return null;
  const match = color.trim().match(/^#?([\da-f]{3}|[\da-f]{6})$/i);
  if (!match) return null;
  const value = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join("") : match[1];
  return `#${value.toLowerCase()}`;
}

export function interpolateHexColor(from, to, amount) {
  const first = normalizeHexColor(from);
  const second = normalizeHexColor(to);
  const t = Math.max(0, Math.min(1, Number(amount)));
  if (!first || !second || !Number.isFinite(t)) return first ?? second ?? "#000000";
  const start = first.slice(1).match(/../g).map((part) => Number.parseInt(part, 16));
  const end = second.slice(1).match(/../g).map((part) => Number.parseInt(part, 16));
  return `#${start.map((value, index) => Math.round(value + (end[index] - value) * t).toString(16).padStart(2, "0")).join("")}`;
}

export const COLOR_FAMILIES = [
  { id: "neutrals", label: "Neutrals", colors: ["White", "Black", "Charcoal", "Grey", "Light Grey", "Cream"] },
  { id: "reds", label: "Reds", colors: ["Red", "Dark Red", "Coral", "Rose"] },
  { id: "oranges", label: "Oranges", colors: ["Orange", "Amber"] },
  { id: "yellows", label: "Yellows", colors: ["Yellow", "Gold", "Sand"] },
  { id: "greens", label: "Greens", colors: ["Lime", "Green", "Forest Green", "Sage", "Mint"] },
  { id: "teals", label: "Teals", colors: ["Teal", "Cyan"] },
  { id: "blues", label: "Blues", colors: ["Sky Blue", "Blue", "Navy", "Pale Blue"] },
  { id: "purples", label: "Purples", colors: ["Indigo", "Purple", "Violet", "Lavender"] },
  { id: "pinks", label: "Pinks", colors: ["Pink"] },
  { id: "browns", label: "Browns", colors: ["Brown"] },
];

export function getColorFamily(colorName) {
  for (const family of COLOR_FAMILIES) {
    if (family.colors.includes(colorName)) return family.id;
  }
  return "neutrals";
}

export const BASE_COLOR_NAMES = QADRI_COLOR_PALETTE.map((c) => c.name);

export const BASE_COLORS = QADRI_COLOR_PALETTE.filter((c) =>
  BASE_COLOR_NAMES.includes(c.name)
);

export function generateShades(baseHex, count = 30) {
  const normalized = normalizeHexColor(baseHex);
  if (!normalized) return [];
  const [r, g, b] = normalized.slice(1).match(/../g).map((v) => Number.parseInt(v, 16));

  // Convert to HSL for better color progression
  const toHSL = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
  };

  const toRGB = (h, s, l) => {
    h /= 360; s /= 100; l /= 100;
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1/6) return p + (q - p) * 6 * t;
      if (t < 1/2) return q;
      if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
      return p;
    };
    let r, g, b;
    if (s === 0) { r = g = b = l; }
    else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    return {
      r: Math.round(r * 255),
      g: Math.round(g * 255),
      b: Math.round(b * 255)
    };
  };

  const baseHSL = toHSL(r, g, b);
  const isNeutral = baseHSL.s < 10;
  const baseLightness = baseHSL.l;

  // For 30 shades in 6 rows × 5 columns:
  // Row 1 (very light): lightness 95-85
  // Row 2 (light): lightness 80-70
  // Row 3 (light-medium): lightness 65-55 (base color region)
  // Row 4 (medium): lightness 50-40
  // Row 5 (dark): lightness 35-25
  // Row 6 (very dark): lightness 20-10

  const rowTargets = [
    { min: 95, max: 85 },  // Row 1: very light
    { min: 80, max: 70 },  // Row 2: light
    { min: 65, max: 55 },  // Row 3: light-medium (includes base)
    { min: 50, max: 40 },  // Row 4: medium
    { min: 35, max: 25 },  // Row 5: dark
    { min: 20, max: 10 },  // Row 6: very dark
  ];

  const shades = [];
  for (let row = 0; row < 6; row++) {
    const { min: lMax, max: lMin } = rowTargets[row];
    for (let col = 0; col < 5; col++) {
      // Interpolate lightness within the row range
      const t = col / 4;
      const lightness = lMax - (lMax - lMin) * t;

      // For neutral colors, desaturate completely
      const saturation = isNeutral ? 0 : baseHSL.s;

      // Ensure the base color appears in row 3 (adjust if needed)
      let finalLightness = lightness;
      if (row === 2 && col === 2) {
        // Center of row 3 - place base color here
        finalLightness = baseLightness;
      }

      const { r: nr, g: ng, b: nb } = toRGB(baseHSL.h, saturation, finalLightness);
      const hex = `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
      shades.push({ name: `${normalized} shade ${shades.length + 1}`, hex });
    }
  }

  return shades;
}
