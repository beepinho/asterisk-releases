import { isDesktopApp, PORTABLE } from "@/system";

// A fresh start after locking (installed app only).
//
// Locking drops the key and every opened account. But the memory they sat in stays with
// the window until the system gets round to reusing it, and a page can't overwrite text it
// once held. Starting the page again is the one thing that makes the window hand that
// memory back straight away: everything the unlocked vault left behind goes with it.
//
// The page comes back on the lock screen, as after starting Asterisk.
const FLAG = "asterisk-fresh";
const SAY = "asterisk-fresh-say";
const BACK = "asterisk-fresh-bg";
// the look of the window (light or dark, the theme and its colours), so the new page is
// drawn right from its very first moment instead of starting plain and changing
const LOOK = "asterisk-fresh-look";
const VARS = "asterisk-fresh-vars";
// a special theme paints its background itself, which takes a moment on the new page: a
// picture of it as it is now bridges that moment (boot.js shows it, the app fades over it)
const SHOT = "asterisk-fresh-shot";

// The special theme's background as it looks this instant: its painted layers, each where
// it is and as see-through as it is right now (they drift, turn and twinkle).
function shoot(): string | null {
  try {
    const skin = document.querySelector<HTMLElement>(".skin");
    if (!skin) return null;
    const W = window.innerWidth, H = window.innerHeight, r = Math.min(2, window.devicePixelRatio || 1);
    const c = document.createElement("canvas");
    c.width = Math.round(W * r); c.height = Math.round(H * r);
    const x = c.getContext("2d");
    if (!x) return null;
    x.scale(r, r);
    x.fillStyle = getComputedStyle(document.body).backgroundColor; x.fillRect(0, 0, W, H);
    // (.skin-glow is Gold vault's warm light: not a painted layer, so it is painted here the
    // way pages.css describes it)
    skin.querySelectorAll<HTMLElement>("canvas, .skin-glow").forEach((el) => {
      const painted = el instanceof HTMLCanvasElement;
      if (painted && (!el.width || !el.height)) return;
      const cs = getComputedStyle(el);
      const m = /^matrix\(([^)]+)\)$/.exec(cs.transform)?.[1].split(",").map(Number) ?? [1, 0, 0, 1, 0, 0];
      const [ox, oy] = cs.transformOrigin.split(" ").map(parseFloat);
      x.save();
      x.globalAlpha = Math.min(1, Math.max(0, parseFloat(cs.opacity)));
      x.translate(el.offsetLeft + (ox || 0), el.offsetTop + (oy || 0));
      x.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      x.translate(-(ox || 0), -(oy || 0));
      if (painted) x.drawImage(el, 0, 0, el.offsetWidth, el.offsetHeight);
      else {
        const half = el.offsetWidth / 2;
        const g = x.createRadialGradient(half, half, 0, half, half, half);
        g.addColorStop(0, "rgba(240,190,80,0.3)"); g.addColorStop(1, "rgba(240,190,80,0)");
        x.fillStyle = g; x.fillRect(0, 0, el.offsetWidth, el.offsetHeight);
      }
      x.restore();
    });
    return c.toDataURL("image/jpeg", 0.9);
  } catch {
    return null; // no picture: the new page paints its background a moment later, as before
  }
}

// a message shown just before the lock (like "Locked: the USB stick was unplugged") is shown again after
let last: { text: string; at: number } | null = null;
export const noteToast = (text: string) => { last = { text, at: Date.now() }; };

// Read once when the page starts: was this start a fresh start after a lock, and is there
// a message to show again?
let fresh = false;
let say = "";
try {
  fresh = sessionStorage.getItem(FLAG) === "1";
  say = sessionStorage.getItem(SAY) ?? "";
  for (const k of [FLAG, SAY, BACK, LOOK, VARS, SHOT]) sessionStorage.removeItem(k);
} catch {}
export const wasFreshStart = () => fresh;
export const messageAfterFreshStart = () => say;

export const canStartAfresh = isDesktopApp && !PORTABLE;

// Called the moment the vault locks. The window shows its plain background meanwhile (no
// lock screen yet), so the lock screen appears once, on the new page, and nothing flashes.
// settled(): resolves when the saves that were under way have reached the disk
// ready():   false while something must not be interrupted (the vault was opened again,
//            the private screen is open)
// giveUp():  no fresh start this time: show the lock screen on this page after all
export function startAfresh(settled: () => Promise<unknown>, ready: () => boolean, giveUp: () => void) {
  if (!canStartAfresh) return giveUp();
  // the short wait lets a message raised with the lock ("Backup loaded…") be noted first
  window.setTimeout(async () => {
    const inTime = await Promise.race([settled().then(() => true, () => true), new Promise<boolean>((r) => window.setTimeout(() => r(false), 2500))]);
    if (!inTime || !ready()) return giveUp();
    try {
      sessionStorage.setItem(FLAG, "1");
      if (last && Date.now() - last.at < 4000) sessionStorage.setItem(SAY, last.text);
      sessionStorage.setItem(BACK, getComputedStyle(document.body).backgroundColor);
      const root = document.documentElement;
      sessionStorage.setItem(LOOK, root.className.split(/\s+/).filter((c) => c && c !== "leaving" && c !== "shot" && c !== "caps").join(" "));
      root.style.removeProperty("--shot");
      sessionStorage.setItem(VARS, root.style.cssText);
      const shot = shoot();
      try { if (shot) sessionStorage.setItem(SHOT, shot); } catch {} // too big to keep: go without
    } catch { return giveUp(); } // without the note, the window would jump to the front: leave it
    window.setTimeout(giveUp, 3000); // should the page not start again, the lock screen still comes
    window.location.reload();
  }, 60);
}

// Locking by hand or by the timer: what is on screen fades out first (a blink of an eye),
// then the vault locks. Together with the lock screen fading in on the new page, the change
// reads as one soft movement instead of a cut. Where nothing starts afresh, locking is
// immediate as before; so is every lock that must not wait (sleep, panic key, stick pulled).
const FADE_MS = 170;
let fading = false;
export function lockSoftly(lock: () => void) {
  if (!canStartAfresh) return lock();
  if (fading) return;
  fading = true;
  document.documentElement.classList.add("leaving");
  window.setTimeout(() => { fading = false; lock(); }, FADE_MS);
}
// called once the vault is locked: should the page stay after all, nothing is left faded
export const fadeDone = () => document.documentElement.classList.remove("leaving");

// The new page: is the picture of the old background showing (boot.js put it there)?
export const hasShot = () => document.documentElement.classList.contains("shot");
// ...and once the real background has faded in over it, the picture is let go
export function dropShot() {
  document.documentElement.classList.remove("shot");
  document.documentElement.style.removeProperty("--shot");
}
