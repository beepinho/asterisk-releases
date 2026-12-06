import { getState } from "@/store";
import { isDesktopApp, PORTABLE } from "@/system";

// Copy a secret, then wipe the clipboard after a while so passwords don't linger.
let clearTimer: number | undefined;
let lastSecret: string | null = null;

// True when a copied secret will be wiped by itself (so the message can say so)
export const clipboardClears = () => getState().profile.clearClipboardSeconds > 0;

// Windows keeps a clipboard history (Win+V) and can sync the clipboard to your Microsoft
// account. A password copied the usual way would stay there after the wipe below, so the
// installed app copies it marked "don't keep, don't upload" (see clip.rs).
const WINDOWS = isDesktopApp && !PORTABLE && typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);

async function wipe(text: string): Promise<unknown> {
  // Windows: the app itself looks at the clipboard and empties it if our text is still there
  // (clip.rs). Asking from the window would make Windows show a "wants to see text and
  // images copied to the clipboard" question.
  if (WINDOWS) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      if ((await invoke<boolean>("wipe_secret", { text })) === true) return;
    } catch {}
    // (not available: empty the clipboard without looking, which needs no permission)
    return navigator.clipboard.writeText("").catch(() => {});
  }
  // elsewhere: only clear if it still holds our text, so we don't wipe something else
  return navigator.clipboard.readText().then((cur) => {
    if (cur === text) return navigator.clipboard.writeText("").catch(() => {});
  }).catch(() => navigator.clipboard.writeText("").catch(() => {}));
}

// Locking the vault also takes a copied password off the clipboard
export function wipeCopiedSecret(): Promise<unknown> {
  window.clearTimeout(clearTimer);
  if (lastSecret !== null) { const text = lastSecret; lastSecret = null; try { return wipe(text); } catch {} }
  return Promise.resolve();
}

async function copyMarked(text: string): Promise<boolean> {
  if (!WINDOWS) return false;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return (await invoke<boolean>("copy_secret", { text })) === true;
  } catch {
    return false; // copy the usual way instead
  }
}

export async function copySecret(text: string): Promise<boolean> {
  if (!(await copyMarked(text))) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return false;
    }
  }
  window.clearTimeout(clearTimer);
  lastSecret = text;
  const secs = getState().profile.clearClipboardSeconds;
  if (secs > 0) {
    clearTimer = window.setTimeout(() => { if (lastSecret === text) lastSecret = null; wipe(text); }, secs * 1000);
  }
  return true;
}

export async function copyPlain(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
