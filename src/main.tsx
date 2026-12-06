import "./polyfills";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./pages.css";
import App from "./App";
import { loadSettings } from "@/store";
import { loadCatalog } from "@/catalog";
import { loadVault } from "@/vault";
import { isDesktopApp } from "@/system";
import { wasFreshStart } from "@/fresh";
import { t } from "@/i18n";

// Nothing in the window can be dragged out of it: pictures (the app icon, account icons)
// would land on the desktop as files, and selected text could be dropped into another app.
// (Dropping a picture INTO the window to use as an account icon still works.)
document.addEventListener("dragstart", (e) => e.preventDefault());

// The installed app is an app, not a web page: no browser menu on right-click (Back, Refresh,
// Save as, Print…), and no browser keys that would reload, print or save the window. Text
// boxes keep their right-click menu, for Copy and Paste.
if (isDesktopApp) {
  document.addEventListener("contextmenu", (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
  });
  document.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const browserKey =
      k === "f5" || k === "f7" || k === "browserback" || k === "browserforward" || k === "browserrefresh" ||
      (mod && (k === "r" || k === "p" || k === "s" || k === "u" || k === "j" || k === "g" || k === "h")) ||
      (e.altKey && (k === "arrowleft" || k === "arrowright"));
    if (browserKey) e.preventDefault();
  }, true);
}

// Caps Lock: a password box that has the cursor says so in a line under it (pages.css). The
// Mac's own little marker is hidden: it sat in the wrong place, on top of the box's corner.
const caps = (e: KeyboardEvent) => {
  const on = !!e.getModifierState?.("CapsLock");
  const root = document.documentElement;
  if (on) root.style.setProperty("--caps-text", JSON.stringify(t("Caps Lock is on")));
  root.classList.toggle("caps", on);
};
document.addEventListener("keydown", caps, true);
document.addEventListener("keyup", caps, true);

// Read settings and decide (empty / locked) before showing anything.
Promise.all([loadSettings(), loadVault(), loadCatalog()]).finally(() => {
  createRoot(document.getElementById("root")!).render(<App />);
  if (isDesktopApp)
    setTimeout(async () => {
      try {
        const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
        const w = getCurrentWebviewWindow();
        const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g)?.map(Number) ?? [243, 241, 246];
        await w.setBackgroundColor([bg[0], bg[1], bg[2], 255]).catch(() => {});
        // wait until the page has really been drawn (two frames), so the window never shows half-painted
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        // a fresh start after locking leaves the window where it is: it may be minimised, or
        // behind the app you are working in, and must not jump to the front
        if (wasFreshStart()) return;
        await w.show();
        await w.setFocus();
      } catch {}
    }, 60);
});
