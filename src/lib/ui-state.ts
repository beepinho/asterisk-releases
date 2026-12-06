import { useSyncExternalStore } from "react";

// Which page is showing, plus a little signal to open the "add account" sheet
// from the sidebar button.

export type Page = "vault" | "documents" | "generator" | "security" | "settings";

type UI = { page: Page; addNonce: number };
let ui: UI = { page: "vault", addNonce: 0 };
const subs = new Set<() => void>();
const set = (u: Partial<UI>) => { ui = { ...ui, ...u }; subs.forEach((f) => f()); };

export const useUI = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => ui, () => ui);

export const go = (page: Page) => set({ page });
let addWaiting = false;
export const requestAdd = () => { addWaiting = true; set({ page: "vault", addNonce: ui.addNonce + 1 }); };
// The accounts page asks this once per press: true only for a press it hasn't opened yet.
// (So the button works from any tab, and coming back to Accounts later doesn't reopen the sheet.)
export const takeAddRequest = () => { const was = addWaiting; addWaiting = false; return was; };

// The Security tab points at an account: go to Accounts and open it there
let openWaiting: string | null = null;
export const requestOpen = (id: string) => { openWaiting = id; set({ page: "vault", addNonce: ui.addNonce + 1 }); };
export const takeOpenRequest = () => { const id = openWaiting; openWaiting = null; return id; };
