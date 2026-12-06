import { useSyncExternalStore } from "react";
import { isDesktopApp, PORTABLE } from "@/system";
import { actions, getState } from "@/store";
import { readVaultText } from "@/vaultfile";
import { readDoc } from "@/docstore";
import { catalogVersion, embedCatalog } from "@/catalog";
import pkg from "../../package.json";

const APP_VERSION: string = pkg.version;

// The USB stick: this computer sets it up (erase, install) and then keeps its copy of the
// vault fresh. One direction only, computer -> stick, so a change can never be lost in a merge.
//
// This file knows nothing about your accounts: it only ever handles the
// vault file as it sits on disk, which is already encrypted.

export type Drive = { id: string; name: string; mount: string; size: number; stick: string | null; readable: boolean };
export const usbAvailable = isDesktopApp && !PORTABLE;

// The vault tells us which document files belong on a stick (null while it is locked).
// A hook instead of an import, so this file still never touches the vault itself.
let docFiles: () => string[] | null = () => null;
export const provideDocFiles = (fn: () => string[] | null) => { docFiles = fn; };
// The open vault's key file, if it uses one: a stick that is erased for set-up gets it back,
// so setting up the stick that carries your key file can't lock you out.
let keyFileText: () => string | null = () => null;
export const provideKeyFile = (fn: () => string | null) => { keyFileText = fn; };

// What we last saw of each stick, by its id. Nothing here means "not checked yet".
export type StickState = { state: "synced" | "absent" | "error"; at: number | null; problem?: string };
let states: Record<string, StickState> = {};
const subs = new Set<() => void>();
const setStates = (n: Record<string, StickState>) => { states = n; subs.forEach((f) => f()); };
export const useUsbSync = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => states, () => states);

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export const listDrives = () => (usbAvailable ? call<Drive[]>("usb_drives") : Promise.resolve([]));

// The copy on the stick also carries your look (theme, colours, lock timer), which isn't
// secret, so the portable app opens the way you set it up here.
function stickCopy(vaultText: string): string {
  try {
    const file = JSON.parse(vaultText);
    const { appearance, accentId, customHues, customColors, glow, skin, movingGlow, autoLockMinutes, clearClipboardSeconds } = getState().profile;
    file.prefs = { appearance, accentId, customHues, customColors, glow, skin, movingGlow, autoLockMinutes, clearClipboardSeconds };
    return JSON.stringify(file);
  } catch {
    return vaultText;
  }
}

function newStickId() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// A stick name every system accepts: capital letters, digits, "-" and "_", up to 11
export const cleanLabel = (text: string) => text.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 11);

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Called when a stick that was plugged in and synced is no longer there (the app may lock)
let onStickRemoved: (() => void) | null = null;
export const setOnStickRemoved = (fn: (() => void) | null) => { onStickRemoved = fn; };

let appHtml: string | null = null;
async function portableApp(): Promise<string> {
  if (!appHtml) {
    const res = await fetch("/asterisk-portable.txt");
    if (!res.ok) throw new Error("The portable app is missing from this install.");
    appHtml = await res.text();
  }
  return embedCatalog(appHtml); // with the account icons this computer has
}

// The fingerprint (SHA-256) of the clean app file this computer would put on a stick now
let hashOf: { html: string; hash: string } | null = null;
async function cleanApp(): Promise<{ html: string; hash: string }> {
  const html = await portableApp();
  if (hashOf?.html !== html) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html));
    hashOf = { html, hash: Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("") };
  }
  return hashOf;
}
const rememberApp = (stickId: string, appHash: string) => {
  const sticks = getState().profile.usbSticks;
  if (sticks.some((s) => s.id === stickId && s.appHash !== appHash))
    actions.updateProfile({ usbSticks: sticks.map((s) => (s.id === stickId ? { ...s, appHash } : s)) });
};

// Called when the app file on a stick was not the one this computer put there: someone or
// something changed it. "restored" says whether the clean copy could be written back.
let onStickChanged: ((stick: { name: string; restored: boolean }) => void) | null = null;
export const setOnStickChanged = (fn: typeof onStickChanged) => { onStickChanged = fn; };
// sticks whose app file was rewritten (or couldn't be) since they last showed the clean file
const rewrote = new Set<string>();
const failed = new Set<string>();

// What is written to the stick's version marker: the app version, plus which icon set is
// inside it, so the stick is refreshed when either changes. (Letters and dashes are allowed.)
const stickVersion = () => (catalogVersion() ? `${APP_VERSION}+${catalogVersion()}` : APP_VERSION);

// Erase the stick (unless told not to), then install the app and the encrypted vault on it.
export async function setupStick(drive: Drive, erase: boolean, label: string): Promise<Drive> {
  const vault = await readVaultText();
  if (!vault) throw new Error("There is no vault to copy yet.");
  const stickId = newStickId();
  const clean = await cleanApp();
  const done = await call<Drive>("usb_setup", {
    id: drive.id, erase, label: cleanLabel(label) || "ASTERISK", appHtml: clean.html, version: stickVersion(), vault: stickCopy(vault), stickId,
  });
  const key = keyFileText();
  if (key) await call<boolean>("keyfile_write", { id: done.id, content: key }).catch(() => false);
  // a stick that was set up before gets a fresh id, so its old entry goes
  const others = getState().profile.usbSticks.filter((s) => s.id !== drive.stick);
  actions.updateProfile({ usbSticks: [...others, { id: stickId, name: done.name, appHash: clean.hash }] });
  setStates({ ...states, [stickId]: { state: "synced", at: Date.now() } });
  return done;
}

export function forgetStick(id: string) {
  actions.updateProfile({ usbSticks: getState().profile.usbSticks.filter((s) => s.id !== id) });
  const next = { ...states };
  delete next[id];
  setStates(next);
}

type Synced = { id: string; ok: boolean; app: string; hash?: string; problem: string | null; docs: string[] };

// Bring every plugged-in stick up to date: the vault, and the app file if this Asterisk is
// newer than the one on the stick. Calls made while one is running are folded into a single
// follow-up, so the last change always wins.
let running = false;
let again: string | null | undefined;
export async function syncStick(vaultText?: string | null): Promise<void> {
  if (!usbAvailable) return;
  if (running) { again = vaultText ?? null; return; }
  running = true;
  try {
    const sticks = getState().profile.usbSticks;
    if (!sticks.length) return;
    const text = vaultText ?? (await readVaultText());
    if (!text) return;
    const seen = await call<Synced[]>("usb_sync", { stickIds: sticks.map((s) => s.id), vault: stickCopy(text), day: today() });
    const next: Record<string, StickState> = {};
    let removed = false;
    for (const s of sticks) {
      const hit = seen.find((x) => x.id === s.id);
      if (!hit && states[s.id]?.state === "synced") removed = true;
      next[s.id] = !hit
        ? { state: "absent", at: states[s.id]?.at ?? null }
        : hit.ok
          ? { state: "synced", at: Date.now() }
          : { state: "error", at: states[s.id]?.at ?? null, problem: (hit.problem ?? "").slice(0, 200) };
    }
    setStates(next);
    if (removed) onStickRemoved?.();
    // The app file on the stick must be exactly this computer's clean copy. If it isn't,
    // the clean copy is written back. Usually that just means a newer Asterisk (the file is
    // still the one we put there last time). If it is NOT what we last put there, someone or
    // something changed it while the stick was away: it is replaced the same way, and you are told.
    const clean = await cleanApp().catch(() => null);
    for (const hit of seen) {
      if (!hit.ok || !clean || typeof hit.hash !== "string") continue;
      if (hit.hash === clean.hash) { rewrote.delete(hit.id); failed.delete(hit.id); rememberApp(hit.id, clean.hash); continue; }
      const stick = sticks.find((s) => s.id === hit.id);
      // Safety net: we just wrote the clean file and the stick still reports another
      // fingerprint. Then the two sides work it out differently, and what the stick reports
      // IS our file: remember that, so it is never mistaken for a change or rewritten again.
      if (rewrote.has(hit.id)) { rememberApp(hit.id, hit.hash); continue; }
      if (failed.has(hit.id)) continue; // couldn't be written a moment ago: don't hammer the stick
      const ours = !!stick?.appHash && hit.hash === stick.appHash;
      if (ours && hit.app === stickVersion()) continue; // exactly as we left it, and current
      const changed = !!stick?.appHash && !ours;
      let restored = false;
      try { restored = await call<boolean>("usb_refresh_app", { stickId: hit.id, appHtml: clean.html, version: stickVersion() }); } catch {}
      if (restored) { rememberApp(hit.id, clean.hash); rewrote.add(hit.id); } else failed.add(hit.id);
      if (changed) onStickChanged?.({ name: stick?.name ?? "", restored });
    }
    // ...and so do the encrypted documents: add the ones the stick is missing, take off the deleted ones
    const wanted = docFiles();
    if (wanted) {
      for (const hit of seen) {
        if (!hit.ok) continue;
        const onStick = hit.docs ?? [];
        for (const name of wanted.filter((n) => !onStick.includes(n))) {
          const contents = await readDoc(name);
          if (contents) { try { await call<boolean>("usb_put_doc", { stickId: hit.id, name, contents }); } catch {} }
        }
        for (const name of onStick.filter((n) => !wanted.includes(n))) {
          try { await call<boolean>("usb_remove_doc", { stickId: hit.id, name }); } catch {}
        }
      }
    }
  } catch {
    // the whole check failed (not one stick): leave what we knew, try again next time
  } finally {
    running = false;
    if (again !== undefined) {
      const next = again;
      again = undefined;
      syncStick(next);
    }
  }
}

export const sizeLabel = (bytes: number) =>
  bytes <= 0 ? "" : bytes >= 1e9 ? `${(bytes / 1e9).toFixed(bytes >= 1e10 ? 0 : 1)} GB` : `${Math.round(bytes / 1e6)} MB`;
