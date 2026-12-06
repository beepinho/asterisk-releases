import { useSyncExternalStore } from "react";
import { diskRead, diskWrite, PORTABLE } from "@/system";
import { ACCENTS, CUSTOM_ID, HUE_MAX, HUE_MIN } from "@/theme";

// Non-sensitive settings only: look, language, auto-lock, update prefs.
// Your accounts and passwords live encrypted in the vault (see vault.ts), never here.

export type Profile = {
  appearance: "system" | "light" | "dark";
  accentId: string;
  customHues: [number, number];
  customColors: [string, string] | null;
  glow: "vivid" | "soft" | "off";
  // a special theme (painted background + its own colours); "" = the normal look
  skin: "" | "hacker" | "space" | "gold" | "rainbow";
  movingGlow: boolean;
  // security behaviour
  autoLockMinutes: number; // lock the vault after this long idle (0 = never)
  clearClipboardSeconds: number; // wipe a copied password after this long (0 = never)
  lockOnMinimize: boolean;
  // language override ("" = follow the computer)
  language: string;
  // the USB sticks this computer keeps up to date (set up in Settings)
  // appHash: the fingerprint of the app file this computer last put on the stick
  usbSticks: { id: string; name: string; appHash?: string }[];
  // off = Asterisk never connects to the internet by itself
  autoUpdate: boolean;
  // security
  hideFromCapture: boolean; // the window is black for screen recorders and screen sharing
  lockOnSleep: boolean; // lock when the computer sleeps or the screen locks
  lockOnStickRemoved: boolean; // lock when a set-up USB stick is unplugged
  // the last version whose "what's new" was shown ("" = fresh install)
  seenVersion: string;
  // ---- Security tab ----
  selfCheck: boolean; // at start, compare Asterisk's own program file with the one remembered
  appSeal: { version: string; hash: string } | null; // that remembered fingerprint
  strongLock: boolean; // the master password is turned into the key with heavier settings
  slowGuesses: boolean; // wrong master passwords make the next try wait
  panicKey: boolean; // a shortcut that locks and hides Asterisk from any app
  holdToShow: boolean; // a password shows only while its eye button is held
  keepDeleted: boolean; // Recently deleted: deleted accounts and documents wait 30 days before they're gone
  solidGlass: boolean; // Appearance → Transparency off: panels are solid, nothing shows through them
  protectedTyping: boolean; // other programs can't read the master password while it is typed (protected.ts)
  // facts shown on the Security tab (times in ms; 0 = never)
  lastBackupAt: number;
  lastUnlockAt: number; // this unlock
  prevUnlockAt: number; // the unlock before it
  lastWrongTries: number; // wrong master passwords typed between those two
};

export const DEFAULT_PROFILE: Profile = {
  appearance: "system",
  accentId: ACCENTS[0].id,
  customHues: [280, 330],
  customColors: null,
  glow: "vivid",
  skin: "",
  movingGlow: true,
  autoLockMinutes: 5,
  clearClipboardSeconds: 20,
  lockOnMinimize: false,
  language: "",
  usbSticks: [],
  autoUpdate: true,
  hideFromCapture: true,
  lockOnSleep: true,
  lockOnStickRemoved: true,
  seenVersion: "",
  selfCheck: true,
  appSeal: null,
  strongLock: false,
  slowGuesses: true,
  panicKey: false,
  holdToShow: false,
  keepDeleted: true,
  solidGlass: false,
  protectedTyping: false,
  lastBackupAt: 0,
  lastUnlockAt: 0,
  prevUnlockAt: 0,
  lastWrongTries: 0,
};

// Rainbow was a colour circle until 0.3.2 and is a special theme since: someone who had it
// chosen keeps a rainbow, in its new form.
function moveRainbow(p: Partial<Profile>) {
  moveBlackWhite(p);
  if (p.accentId !== "rainbow") return;
  p.accentId = ACCENTS[0].id;
  if (!p.skin) p.skin = "rainbow";
}

// 0.3.3 and 0.3.4 let the custom sliders go past the rainbow for black (below 0) and white (above 359).
// Now the sliders are the rainbow only: a custom theme that was black and white becomes the
// Black & white circle, and any other such value moves to the nearest end of the rainbow.
function moveBlackWhite(p: Partial<Profile>) {
  const h = p.customHues;
  if (!Array.isArray(h) || h.length !== 2) return;
  const out = (v: number) => v < HUE_MIN || v > HUE_MAX;
  if (!out(h[0]) && !out(h[1])) return;
  if (p.accentId === CUSTOM_ID && out(h[0]) && out(h[1]) && !p.customColors) p.accentId = ACCENTS[0].id;
  p.customHues = [Math.min(HUE_MAX, Math.max(HUE_MIN, h[0])), Math.min(HUE_MAX, Math.max(HUE_MIN, h[1]))];
}

export type AppState = { profile: Profile };
let state: AppState = { profile: { ...DEFAULT_PROFILE } };

const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

const SETTINGS_FILE = "asterisk-settings.json";
let saveTimer: number | undefined;
function save() {
  if (PORTABLE) return; // portable: settings travel inside the vault file, nothing is written to this computer
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(writeNow, 150);
}
let lastWrite: Promise<unknown> = Promise.resolve();
function writeNow() {
  saveTimer = undefined;
  lastWrite = diskWrite(SETTINGS_FILE, JSON.stringify(state.profile)).catch(() => false);
}
// resolves once the settings are on the disk (a write that was still waiting is done now)
export function settingsSettled(): Promise<unknown> {
  if (saveTimer !== undefined) { window.clearTimeout(saveTimer); writeNow(); }
  return lastWrite;
}

export async function loadSettings() {
  if (PORTABLE) return;
  const raw = await diskRead(SETTINGS_FILE);
  if (raw) {
    try {
      const saved = JSON.parse(raw);
      // 0.1.8 and earlier remembered a single stick
      if (!saved.usbSticks && saved.usbStick) saved.usbSticks = [saved.usbStick];
      delete saved.usbStick;
      moveRainbow(saved);
      state = { profile: { ...DEFAULT_PROFILE, ...saved } };
    } catch {}
  }
  emit();
}

export function getState() { return state; }
export function subscribeState(fn: () => void) { subs.add(fn); return () => subs.delete(fn); }

export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb); },
    () => select(state),
    () => select(state),
  );
}

// Used by the portable vault file to restore your look when you open it
export function restoreProfile(p: Partial<Profile>) {
  p = { ...p };
  moveRainbow(p);
  state = { profile: { ...DEFAULT_PROFILE, ...p, usbSticks: [] } };
  emit();
}

export const actions = {
  updateProfile(patch: Partial<Profile>) {
    state = { profile: { ...state.profile, ...patch } };
    emit();
    save();
  },
};
