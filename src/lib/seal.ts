import { actions, getState } from "@/store";
import { isDesktopApp, PORTABLE } from "@/system";
import pkg from "../../package.json";

// "Check Asterisk at start" (Security tab). The app remembers the fingerprint of its own
// program file once per version. If the file is different at a later start although the
// version is the same, something other than an update changed it, and the app says so
// before you type your master password. (What it can't catch is explained in seal.rs.)

export const DOWNLOAD_PAGE = "https://github.com/beepinho/asterisk-releases/releases/latest";

async function fingerprint(): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");
  return (await invoke<string>("app_seal")) || "";
}

const usable = isDesktopApp && !PORTABLE && !(import.meta as any).env?.DEV;

export async function checkSeal(): Promise<"ok" | "changed"> {
  if (!usable || !getState().profile.selfCheck) return "ok";
  try {
    const hash = await fingerprint();
    if (!hash) return "ok";
    const seal = getState().profile.appSeal;
    if (!seal || seal.version !== pkg.version) {
      actions.updateProfile({ appSeal: { version: pkg.version, hash } });
      return "ok";
    }
    return seal.hash === hash ? "ok" : "changed";
  } catch {
    return "ok"; // a check that can't run must not lock anyone out
  }
}

// Remember the program file as it is now (you reinstalled it yourself, or switched the check on)
export async function rememberSeal() {
  if (!usable) return;
  try {
    const hash = await fingerprint();
    if (hash) actions.updateProfile({ appSeal: { version: pkg.version, hash } });
  } catch {}
}
