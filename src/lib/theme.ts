// Themes, the same as the iPhone app. Each theme is a gradient (Rainbow has seven colors).
export type Accent = { id: string; name: string; colors: string[] };

// "Black & white" is the theme a new install starts with. It has no colour of its own:
// white buttons in dark mode, black buttons in light mode (see monoColors).
export const MONO_ID = "mono";
export const monoColors = (isDark: boolean): string[] => (isDark ? ["#FFFFFF", "#D4D4DA"] : ["#2C2C30", "#0E0E10"]);

export const ACCENTS: Accent[] = [
  { id: MONO_ID, name: "Black & white", colors: ["#FFFFFF", "#0E0E10"] },
  { id: "sunset", name: "Sunset", colors: ["#FDBA74", "#F472B6"] },
  { id: "rose", name: "Rose", colors: ["#F9A8D4", "#EC4899"] },
  { id: "blossom", name: "Blossom", colors: ["#F5D0FE", "#D946EF"] },
  { id: "lavender", name: "Lavender", colors: ["#C4B5FD", "#8B5CF6"] },
  { id: "midnight", name: "Midnight", colors: ["#A5B4FC", "#6366F1"] },
  { id: "sky", name: "Sky", colors: ["#93C5FD", "#3B82F6"] },
  { id: "ice", name: "Ice", colors: ["#A5F3FC", "#06B6D4"] },
  { id: "mint", name: "Mint", colors: ["#A7F3D0", "#10B981"] },
  { id: "candy", name: "Candy", colors: ["#F9A8D4", "#60A5FA"] },
  { id: "mocha", name: "Mocha", colors: ["#E7C9A9", "#A47551"] },
];
// (Rainbow used to be a colour circle here. It is a special theme now: see skins.ts.)

export const CUSTOM_ID = "custom";

// A vivid, friendly color from a hue (0 to 360), used by the custom theme
// The custom sliders cover the rainbow only (Black & white has its own colour circle).
export const HUE_MIN = 0;
export const HUE_MAX = 359;

// How light a colour looks, 0 (black) to 1 (white)
export function luminance(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

export function hueColor(hue: number, lightness = 64) {
  // (0.3.3 and 0.3.4 let the sliders go past both ends for black and white: such a value lands on the nearest end)
  const h = Math.min(HUE_MAX, Math.max(HUE_MIN, hue));
  const sat = 0.85;
  const l = lightness / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`.toUpperCase();
}

export function customAccent(hues: [number, number], picked?: [string, string] | null): Accent {
  return { id: CUSTOM_ID, name: "Custom", colors: picked ?? [hueColor(hues[0]), hueColor(hues[1])] };
}

export function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v * (1 - amount));
  return `#${((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
}

// Lighter version of a color (mixed with white), for icon sheens
export function tint(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * amount);
  return `#${((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
}

export function withAlpha(hex: string, alpha: number) {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, "0");
  return `${hex}${a}`;
}

export const gradient = (colors: string[], angle = 135) =>
  `linear-gradient(${angle}deg, ${colors.join(", ")})`;

// Apple's system colors, for icons that carry meaning (red = events, blue = tasks...)
export const SYSTEM = {
  blue: "#0A84FF",
  red: "#FF453A",
  orange: "#FF9F0A",
  green: "#30D158",
  indigo: "#5E5CE6",
  purple: "#BF5AF2",
  pink: "#FF375F",
  teal: "#40C8E0",
  gray: "#8E8E93",
  graphite: "#636366",
} as const;

// Colors for task lists, like Apple's Reminders
export const LIST_COLORS = [
  "#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#00C7BE", "#30B0C7",
  "#007AFF", "#5856D6", "#AF52DE", "#FF2D55", "#A2845E", "#8E8E93",
];
