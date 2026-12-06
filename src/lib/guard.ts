import { isDesktopApp, PORTABLE } from "@/system";

// "This computer" on the Security tab: whether the protection that comes with the computer
// is switched on (see guard.rs). Asterisk doesn't look for viruses itself; it shows what the
// system reports, and "couldn't check" when the system doesn't say.
export type GuardItem = { id: "antivirus" | "firewall" | "gatekeeper" | "filevault"; state: "on" | "off" | "stale" | "unknown"; detail: string };

export const canCheckComputer = isDesktopApp && !PORTABLE;

export async function checkComputer(): Promise<GuardItem[]> {
  if (!canCheckComputer) return [];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return (await invoke<GuardItem[]>("computer_guard")) ?? [];
  } catch {
    return [];
  }
}

// Opens the system's own security settings (Windows Security, or Privacy & Security on a Mac)
export async function openComputerSecurity() {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("computer_guard_open");
  } catch {}
}
