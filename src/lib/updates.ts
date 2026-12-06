import { useSyncExternalStore } from "react";
import { isDesktopApp } from "@/system";
import { getState } from "@/store";
import { refreshCatalog } from "@/catalog";

// Updates for the installed app: checks GitHub Releases for a newer version.
// Every update is signed with Asterisk's private key, so only real updates install.

export type UpdateState =
  | { status: "idle" | "checking" | "latest" | "error" }
  | { status: "available"; version: string; problem?: string }
  | { status: "downloading"; version: string; progress: number }
  | { status: "restarting"; version: string };

let state: UpdateState = { status: "idle" };
let pending: any = null;
const subs = new Set<() => void>();
const set = (s: UpdateState) => {
  state = s;
  subs.forEach((f) => f());
};

export const useUpdates = () =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );

export async function checkForUpdate(manual = false) {
  if (!isDesktopApp || state.status === "downloading" || state.status === "restarting") return;
  // Switched off in Settings: no connection is made unless you press "Check now"
  if (!manual && !getState().profile.autoUpdate) return;
  if (manual) set({ status: "checking" });
  // the account icons travel with the same check (same switch, same moments)
  refreshCatalog().then((changed) => { if (changed) onIconsChanged?.(); });
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (update) {
      pending = update;
      set({ status: "available", version: update.version });
    } else if (manual || state.status === "checking") set({ status: "latest" });
  } catch {
    // No internet, or no public releases yet: stay quiet unless asked
    if (manual) set({ status: "error" });
  }
}

export async function installUpdate() {
  if (!pending) return;
  const version = pending.version as string;
  let total = 0;
  let done = 0;
  set({ status: "downloading", version, progress: 0 });
  try {
    await pending.downloadAndInstall((e: any) => {
      if (e.event === "Started") total = e.data.contentLength ?? 0;
      if (e.event === "Progress") {
        done += e.data.chunkLength;
        set({ status: "downloading", version, progress: total ? Math.min(1, done / total) : 0 });
      }
    });
    set({ status: "restarting", version });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (e) {
    // Keep the real reason, so it can be shown in Settings and sent for help
    const problem = String((e as any)?.message ?? e ?? "").slice(0, 300) || "unknown";
    set({ status: "available", version, problem });
    throw new Error(problem);
  }
}

// Settings can be told when new icons arrived (to show a short message)
export let onIconsChanged: (() => void) | null = null;
export const setOnIconsChanged = (fn: (() => void) | null) => { onIconsChanged = fn; };

let started = false;
export function startUpdateChecks() {
  if (!isDesktopApp || started) return;
  started = true;
  // On unless switched off in Settings ("Check now" always checks right away)
  setTimeout(() => checkForUpdate(), 5000);
  setInterval(() => checkForUpdate(), 6 * 60 * 60 * 1000);
}
