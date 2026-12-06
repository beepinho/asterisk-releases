import { useSyncExternalStore } from "react";
import { isDesktopApp, PORTABLE } from "@/system";

// Account icons that arrive after install (see src-tauri/src/icons.rs for how they are
// fetched and checked). The installed app reads the stored set from its own folder; the
// stick app reads the set that was baked into Asterisk.html when the stick was last synced.
// An icon set by the user on an account always wins over these.

export type CatalogIcon = { id: string; name: string; aliases: string[]; data: string };
export type Catalog = { version: string; icons: CatalogIcon[] };

let catalog: Catalog | null = null;
let byId = new Map<string, CatalogIcon>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function take(c: Catalog | null) {
  catalog = c && Array.isArray(c.icons) ? c : null;
  byId = new Map((catalog?.icons ?? []).map((i) => [i.id, i]));
  emit();
}

export const useCatalog = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => catalog, () => catalog);

export const catalogVersion = () => catalog?.version ?? "";
export const catalogIcons = (): CatalogIcon[] => catalog?.icons ?? [];
export const catalogIcon = (id: string): CatalogIcon | undefined => byId.get(id);

// the id a file name becomes (same rule as scripts/icons-catalog.mjs)
export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const EMBED_ID = "asterisk-icons";

async function bundled(): Promise<Catalog | null> {
  try {
    const res = await fetch("/icons-bundled.json");
    return res.ok ? ((await res.json()) as Catalog | null) : null;
  } catch {
    return null;
  }
}

// Installed app: from the app's folder. Stick: from the page itself.
export async function loadCatalog() {
  try {
    if (PORTABLE) {
      // (a template keeps its text in .content, not in .textContent)
      const el = document.getElementById(EMBED_ID) as HTMLTemplateElement | null;
      const text = el?.content?.textContent ?? el?.textContent ?? "";
      take(text ? (JSON.parse(text) as Catalog) : null);
      return;
    }
    if (!isDesktopApp) return;
    const { invoke } = await import("@tauri-apps/api/core");
    const downloaded = await invoke<Catalog | null>("icons_current");
    // nothing downloaded yet: the set that was packed into the app when it was built
    take(downloaded ?? (await bundled()));
  } catch {
    take(null);
  }
}

// Ask for new icons (only called when update checks are allowed). True if something changed.
export async function refreshCatalog(): Promise<boolean> {
  if (!isDesktopApp) return false;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const changed = await invoke<string | null>("icons_refresh");
    if (changed) await loadCatalog();
    return !!changed;
  } catch {
    return false;
  }
}

// The current set, written into the stick's Asterisk.html so the stick shows the same icons
export function embedCatalog(html: string): string {
  if (!catalog) return html;
  // inside <template> nothing runs; "<" is escaped so no tag can end the block early
  const json = JSON.stringify(catalog).replace(/</g, "\\u003c");
  const tag = `<template id="${EMBED_ID}">${json}</template>`;
  const at = html.lastIndexOf("</body>");
  return at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at);
}
