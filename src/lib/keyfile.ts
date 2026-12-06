import { isDesktopApp, PORTABLE } from "@/system";
import { KEY_FILE_NAME, readKeyFile } from "@/vault";

// Getting the key file from a USB stick, putting it on one, and saving the spare copy.
// (What the key file is: see "the key file" in vault.ts. The stick side: keyfile.rs.)

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

// The secret from the key file on a plugged-in stick; null if no stick has one
export async function findKeyFile(): Promise<string | null> {
  if (!isDesktopApp || PORTABLE) return null;
  try { return readKeyFile(await call<string | null>("keyfile_read")); } catch { return null; }
}

// Write the key file onto a stick. True only if it could be read back from the stick.
export async function putKeyFile(driveId: string, text: string): Promise<boolean> {
  try { return (await call<boolean>("keyfile_write", { id: driveId, content: text })) === true; } catch { return false; }
}

// Choose a key file by hand (the spare copy, or the stick app in a browser)
export function pickKeyFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,.json,text/plain,application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f && f.size <= 4096 ? readKeyFile(await f.text()) : null);
    };
    input.click();
  });
}

// Save the spare copy where you choose
export async function saveSpareKey(text: string): Promise<boolean> {
  try {
    if (isDesktopApp) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeTextFile } = await import("@tauri-apps/plugin-fs");
      const path = await save({ defaultPath: KEY_FILE_NAME, filters: [{ name: "Asterisk key file", extensions: ["txt"] }] });
      if (!path) return false;
      await writeTextFile(path, text);
      return true;
    }
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = KEY_FILE_NAME; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}
