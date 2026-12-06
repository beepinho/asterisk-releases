import { useSyncExternalStore } from "react";
import { diskRead, diskRemove, diskWrite, isDesktopApp, PORTABLE } from "@/system";

// Where the encrypted documents live. Each document is its own small file that is
// unreadable without the vault, named so that nothing about it shows from outside.
//  • Installed app: the "docs" folder inside the app's own folder on this computer.
//  • Portable (USB): the "Documents" folder on the stick, read-only.
// This file only moves encrypted text around; it never sees a key or a readable document.

export const DOC_DIR = "docs";
export const isDocFile = (name: string) => /^doc-[a-f0-9]{16}\.asterisk$/.test(name);

export async function writeDoc(file: string, text: string): Promise<boolean> {
  if (PORTABLE || !isDocFile(file)) return false;
  return diskWrite(`${DOC_DIR}/${file}`, text);
}

export async function removeDoc(file: string) {
  if (!PORTABLE && isDocFile(file)) await diskRemove(`${DOC_DIR}/${file}`);
}

export async function removeAllDocs() {
  if (!PORTABLE) await diskRemove(DOC_DIR, true);
}

// ---- portable: the Documents folder on the stick ----
let folder: any = null; // a folder the browser was allowed to read (Chrome, Edge)
const subs = new Set<() => void>();
export const useDocFolder = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => !!folder, () => !!folder);
export const canPickFolder = () => PORTABLE && typeof (window as any).showDirectoryPicker === "function";

// Ask once for the stick's "Documents" folder; afterwards every document opens with one click.
export async function chooseDocFolder(): Promise<boolean> {
  try {
    folder = await (window as any).showDirectoryPicker({ mode: "read" });
    subs.forEach((f) => f());
    return true;
  } catch {
    return false; // cancelled
  }
}

// The encrypted text of one document, or null if it can't be found.
// (In the portable app without folder access, `picked` is the file the person chose by hand.)
export async function readDoc(file: string, picked?: File): Promise<string | null> {
  if (!isDocFile(file)) return null;
  if (!PORTABLE) return isDesktopApp ? diskRead(`${DOC_DIR}/${file}`) : null;
  try {
    if (picked) return await picked.text();
    if (!folder) return null;
    // the folder they chose may be the stick itself or its Documents folder
    let dir = folder;
    try { dir = await folder.getDirectoryHandle("Documents"); } catch {}
    const handle = await dir.getFileHandle(file);
    return await (await handle.getFile()).text();
  } catch {
    return null;
  }
}
