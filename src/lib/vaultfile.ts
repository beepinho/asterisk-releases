import { useSyncExternalStore } from "react";
import { diskRead, diskWrite, diskRemove, isDesktopApp, PORTABLE } from "@/system";

// Where the encrypted vault lives.
//  • Installed app: a file in the app's own folder on this computer.
//  • Portable (USB): a file YOU choose, normally on the USB stick. Nothing is ever
//    written to the computer's own storage (no localStorage, no app folder).

const VAULT_FILE = "asterisk-vault.json";
export const DEFAULT_NAME = "asterisk-vault.json";

type PState = { hasFile: boolean; direct: boolean; dirty: boolean; name: string };
let ps: PState = { hasFile: false, direct: false, dirty: false, name: DEFAULT_NAME };
let handle: any = null; // FileSystemFileHandle when the browser can save straight to the stick
let text: string | null = null; // the encrypted file's text, in memory

const subs = new Set<() => void>();
const set = (n: Partial<PState>) => { ps = { ...ps, ...n }; subs.forEach((f) => f()); };
export const usePortable = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => ps, () => ps);

// Chrome and Edge can save straight back to the file; Safari and Firefox download a new copy
export const canSaveDirect = () => typeof (window as any).showSaveFilePicker === "function";

export async function readVaultText(): Promise<string | null> {
  return PORTABLE ? text : diskRead(VAULT_FILE);
}

export async function writeVaultText(next: string) {
  if (!PORTABLE) {
    // In the installed app a failed save must never look like a success
    if (!(await diskWrite(VAULT_FILE, next)) && isDesktopApp) throw new Error("save-failed");
    return;
  }
  text = next;
  if (handle) {
    try {
      const w = await handle.createWritable();
      await w.write(next);
      await w.close();
      set({ dirty: false });
      return;
    } catch {
      // the stick was removed or permission was lost: fall back to "save a copy"
    }
  }
  set({ dirty: true });
}

export async function removeVault() {
  if (!PORTABLE) return diskRemove(VAULT_FILE);
  text = null; handle = null;
  set({ hasFile: false, dirty: false, direct: false });
}

const TYPES = [{ description: "Asterisk vault", accept: { "application/json": [".json"] } }];

// Open an existing vault file from the stick. Returns false if cancelled or not a vault.
export async function openVaultFile(fallbackFile?: File): Promise<boolean> {
  try {
    let content: string;
    let name = DEFAULT_NAME;
    if (fallbackFile) {
      content = await fallbackFile.text();
      name = fallbackFile.name;
      handle = null;
    } else {
      const [h] = await (window as any).showOpenFilePicker({ types: TYPES });
      // ask for permission to save changes back to this same file
      if (h.requestPermission) await h.requestPermission({ mode: "readwrite" }).catch(() => {});
      content = await (await h.getFile()).text();
      name = h.name;
      handle = h;
    }
    const j = JSON.parse(content);
    if (j?.v !== 1 || !j.salt || !j.data) return false;
    text = content;
    set({ hasFile: true, direct: !!handle, dirty: false, name });
    return true;
  } catch {
    return false;
  }
}

// Choose where the new vault file will be saved (on the stick)
export async function chooseNewVaultFile(): Promise<boolean> {
  text = null;
  if (canSaveDirect()) {
    try {
      handle = await (window as any).showSaveFilePicker({ suggestedName: DEFAULT_NAME, types: TYPES });
      set({ hasFile: true, direct: true, dirty: false, name: handle.name });
      return true;
    } catch {
      return false; // cancelled
    }
  }
  handle = null;
  set({ hasFile: true, direct: false, dirty: false, name: DEFAULT_NAME });
  return true;
}

// Safari / Firefox: download the encrypted file, to put (back) on the stick
export function downloadVault() {
  if (!text) return;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = ps.name || DEFAULT_NAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  set({ dirty: false });
}

export const hasUnsaved = () => PORTABLE && ps.dirty;

// Before a backup replaces the vault, the vault it replaces is kept next to it once,
// so a restore of the wrong file can be undone by hand.
export async function keepBeforeRestore(current: string) {
  if (!PORTABLE) await diskWrite("asterisk-vault.before-restore.json", current);
}
