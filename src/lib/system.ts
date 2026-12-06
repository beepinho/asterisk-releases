// Talking to the computer: notifications, saving files, and opening links.
// In the installed app (Tauri) we use the system's own features; in a browser we fall back.

export const isDesktopApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
// The portable build: one HTML file on a USB stick. No install, no internet, nothing saved on the computer.
export const PORTABLE: boolean = (import.meta as any).env?.VITE_PORTABLE === "1";
export const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent);

// ---------- notifications ----------

export async function notificationsAllowed(): Promise<boolean> {
  if (isDesktopApp) {
    const n = await import("@tauri-apps/plugin-notification");
    return n.isPermissionGranted();
  }
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

export async function askNotifications(): Promise<boolean> {
  if (isDesktopApp) {
    const n = await import("@tauri-apps/plugin-notification");
    if (await n.isPermissionGranted()) return true;
    return (await n.requestPermission()) === "granted";
  }
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  return (await Notification.requestPermission()) === "granted";
}

export async function notify(title: string, body?: string) {
  try {
    if (isDesktopApp) {
      const n = await import("@tauri-apps/plugin-notification");
      n.sendNotification({ title, body });
    } else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body, icon: "/favicon.png" });
    }
  } catch {}
}

// ---------- files ----------

export async function saveTextFile(fileName: string, text: string): Promise<boolean> {
  if (isDesktopApp) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    const csv = /\.csv$/i.test(fileName);
    const path = await save({ defaultPath: fileName, filters: [csv ? { name: "CSV", extensions: ["csv"] } : { name: "Asterisk backup", extensions: ["json"] }] });
    if (!path) return false;
    await writeTextFile(path, text);
    return true;
  }
  const url = URL.createObjectURL(new Blob([text], { type: /\.csv$/i.test(fileName) ? "text/csv" : "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

// Save a readable copy of a document where the person chooses (only when they ask to)
export async function saveBlobFile(fileName: string, blob: Blob): Promise<boolean> {
  if (isDesktopApp) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const path = await save({ defaultPath: fileName });
    if (!path) return false;
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export function pickTextFile(accept = ".json,application/json"): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? await f.text() : null);
    };
    input.click();
  });
}

// ---------- links ----------

export async function openLink(url: string) {
  if (isDesktopApp) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    return openUrl(url);
  }
  window.open(url, "_blank", "noopener");
}

// ---------- saving to the computer's app folder (installed app only) ----------
// Mac: ~/Library/Application Support/com.beepinho.asterisk
// Windows: %APPDATA%\com.beepinho.asterisk
// More reliable than browser storage, which older Macs can clear when the app is replaced.

let folderReady: Promise<void> | null = null;
async function fsApi() {
  const fs = await import("@tauri-apps/plugin-fs");
  if (!folderReady)
    folderReady = fs.mkdir("docs", { baseDir: fs.BaseDirectory.AppData, recursive: true }).catch(() => {});
  await folderReady;
  return fs;
}

export async function diskRead(name: string): Promise<string | null> {
  try {
    const fs = await fsApi();
    const opt = { baseDir: fs.BaseDirectory.AppData };
    if (!(await fs.exists(name, opt))) return null;
    return await fs.readTextFile(name, opt);
  } catch {
    return null;
  }
}

// Writes a copy first, then swaps it in, so a crash can never leave a half-written file
// Returns false if the file could not be saved (disk full, no permission...).
export async function diskWrite(name: string, text: string): Promise<boolean> {
  try {
    const fs = await fsApi();
    const opt = { baseDir: fs.BaseDirectory.AppData };
    await fs.writeTextFile(`${name}.tmp`, text, opt);
    await fs.rename(`${name}.tmp`, name, { oldPathBaseDir: fs.BaseDirectory.AppData, newPathBaseDir: fs.BaseDirectory.AppData });
    return true;
  } catch {
    return false;
  }
}

export async function diskRemove(name: string, recursive = false) {
  try {
    const fs = await fsApi();
    const opt = { baseDir: fs.BaseDirectory.AppData };
    if (await fs.exists(name, opt)) await fs.remove(name, { ...opt, recursive });
  } catch {}
}

export function diskResetFolders() {
  folderReady = null;
}

// Hide the window from screen recorders, screen sharing and remote-access tools: they get a
// black rectangle instead of your passwords. (Windows and macOS; nothing to do elsewhere.)
export async function hideFromCapture(on: boolean) {
  if (!isDesktopApp) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setContentProtected(on);
  } catch {}
}
