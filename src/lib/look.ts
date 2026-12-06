import { useEffect, useSyncExternalStore } from "react";
import { ACCENTS, CUSTOM_ID, MONO_ID, customAccent, gradient, luminance, monoColors, shade, withAlpha, type Accent } from "@/theme";
import { useApp } from "@/store";
import { findSkin, SKINS } from "@/skins";
import { diskWrite, isDesktopApp, PORTABLE } from "@/system";

// Light or dark, the theme colors, and the glow: applied to the whole window as CSS variables.

const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
// Newer browsers use addEventListener; older Macs (Safari 13) only have addListener
const subscribe = (cb: () => void) => {
  if (!media) return () => {};
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", cb);
    return () => media.removeEventListener("change", cb);
  }
  media.addListener(cb);
  return () => media.removeListener(cb);
};
const systemDark = () => media?.matches ?? false;

export function useLook() {
  const profile = useApp((s) => s.profile);
  const sysDark = useSyncExternalStore(subscribe, systemDark);
  const skin = findSkin(profile.skin);
  // a special theme is always dark, whatever Light / Dark says (Rainbow has a light look too)
  const isDark = skin && !skin.light ? true : profile.appearance === "system" ? sysDark : profile.appearance === "dark";
  const chosen: Accent =
    profile.accentId === CUSTOM_ID
      ? customAccent(profile.customHues, profile.customColors)
      : (ACCENTS.find((a) => a.id === profile.accentId) ?? ACCENTS[0]);
  // Black & white follows the window: white on dark, black on light
  const accent: Accent = chosen.id === MONO_ID ? { ...chosen, colors: monoColors(isDark) } : chosen;
  // The colour of icons and links. A black or white custom colour would vanish on a dark or
  // light window, so then the other colour is used, or a plain grey if both would vanish.
  let accentText = isDark ? accent.colors[0] : shade(accent.colors[1], 0.22);
  if (isDark && luminance(accentText) < 0.2) accentText = luminance(accent.colors[1]) < 0.2 ? "#D6D6DE" : accent.colors[1];
  if (!isDark && luminance(accentText) > 0.6) { const other = shade(accent.colors[0], 0.22); accentText = luminance(other) > 0.6 ? "#4A4A55" : other; }
  return { isDark, accent, accentText, profile, skin };
}

export function useApplyLook() {
  const { isDark, accent, accentText, profile, skin } = useLook();
  useEffect(() => {
    const r = document.documentElement;
    r.classList.toggle("dark", isDark);
    r.classList.toggle("light", !isDark);
    const c = accent.colors;
    const many = c.length > 2;
    r.style.setProperty("--a1", c[0]);
    r.style.setProperty("--a2", c[1]);
    r.style.setProperty("--agrad", gradient(c, many ? 90 : 135));
    r.style.setProperty("--agrad-d", gradient(c, 135));
    r.style.setProperty("--atext", accentText);
    r.style.setProperty("--atint", withAlpha(many ? c[0] : c[1], isDark ? 0.22 : 0.14));
    r.style.setProperty("--atint-strong", withAlpha(many ? c[0] : c[1], isDark ? 0.32 : 0.22));
    // background glows: Rainbow cycles through more of its colors
    // (Black & white glows in soft greys, so the window doesn't turn foggy or muddy)
    const glows = accent.id === MONO_ID
      ? (isDark ? ["#8C8C96", "#55555E", "#70707A", "#55555E", "#8C8C96"] : ["#C4C4CC", "#A2A2AC", "#B4B4BE", "#A2A2AC", "#C4C4CC"])
      : many ? [c[0], c[1], c[c.length - 1], c[2], c[4]] : [c[0], c[1], c[0], c[1], c[0]];
    glows.forEach((g, i) => r.style.setProperty(`--g${i}`, g));
    const strength = profile.glow === "off" ? 0 : (isDark ? 0.34 : 0.42) * (profile.glow === "soft" ? 0.5 : 1);
    r.style.setProperty("--glow", String(strength));
    r.classList.toggle("moving", profile.movingGlow);
    r.classList.toggle("solid", profile.solidGlass);
    // A special theme brings its own colours and background; the normal glow steps aside
    for (const s of SKINS) r.classList.toggle(`skin-${s.id}`, skin?.id === s.id);
    r.classList.toggle("skinned", !!skin);
    if (skin) {
      r.style.setProperty("--a1", skin.colors[0]);
      r.style.setProperty("--a2", skin.colors[1]);
      r.style.setProperty("--agrad", skin.gradient);
      r.style.setProperty("--agrad-d", skin.gradient);
      const lit = !isDark && skin.light ? skin.light : null;
      r.style.setProperty("--atext", lit ? lit.text : skin.text);
      r.style.setProperty("--atint", withAlpha(skin.colors[1], lit ? 0.16 : 0.22));
      r.style.setProperty("--atint-strong", withAlpha(skin.colors[1], lit ? 0.26 : 0.34));
      r.style.setProperty("--on-accent", skin.onAccent);
      r.style.setProperty("--bg", lit ? lit.bg : skin.bg);
      r.style.setProperty("--glow", "0");
      r.style.removeProperty("--knob-on");
    } else {
      // text on the coloured buttons: white when the colours are dark (a black custom colour).
      // Only your own colours (Custom): white text unless they are pale (yellow, green, cyan),
      // so it doesn't flip between white and black while you move the sliders.
      const avg = (luminance(c[0]) + luminance(c[c.length - 1])) / 2;
      const dark = avg < (accent.id === CUSTOM_ID ? 0.5 : 0.2);
      if (dark) r.style.setProperty("--on-accent", "#ffffff"); else r.style.removeProperty("--on-accent");
      // a switch that is on has a white knob; on a white theme colour it needs a dark one
      const pale = (luminance(c[0]) + luminance(c[c.length - 1])) / 2 > 0.7;
      if (pale) r.style.setProperty("--knob-on", "#18181B"); else r.style.removeProperty("--knob-on");
      r.style.removeProperty("--bg");
    }
    rememberWindowColour();
  }, [isDark, accent, accentText, profile.glow, profile.movingGlow, profile.solidGlass, skin]);
}

// The window's background colour, kept in asterisk-window.json: the next time Asterisk starts,
// the window is painted in it from the very first moment (lib.rs), so it never shows white.
let lastColour = "";
function rememberWindowColour() {
  if (!isDesktopApp || PORTABLE) return;
  requestAnimationFrame(() => {
    const rgb = getComputedStyle(document.body).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
    if (!rgb || rgb.length < 3) return;
    const text = JSON.stringify({ bg: rgb });
    if (text === lastColour) return;
    lastColour = text;
    diskWrite("asterisk-window.json", text).catch(() => {});
  });
}
