import { fromB64, strength } from "@/crypto";
import type { Entry } from "@/vault";

// The check-up on the Security tab. Everything here runs on this computer: your passwords
// are compared with each other and with a list that ships inside the app. Nothing is sent
// anywhere, and nothing is written down.

export type Health = { leaked: Entry[]; reused: Entry[]; weak: Entry[]; old: Entry[] };
export const OLD_AFTER_MS = 365 * 24 * 60 * 60 * 1000;

// The passwords of an account: its hidden fields, without 2FA setup keys and without card
// PINs and security codes (a 4-digit PIN can't be made longer, so it isn't judged like a
// password). A short number counts as a PIN when its label says so, or when the account
// has another hidden field next to it; an account whose only secret is "123456" is checked.
const shortNumber = (v: string) => v.length <= 6 && /^\d+$/.test(v);
const pinLabel = /\b(pin|cvv|cvc|code)\b/i;
export function passwordsOf(e: Entry): string[] {
  const secrets = e.fields.filter((f) => f.secret && f.kind !== "totp" && f.value);
  return secrets.filter((f) => !(shortNumber(f.value) && (secrets.length > 1 || pinLabel.test(f.label)))).map((f) => f.value);
}

// When the account's password was last changed (older accounts only know their last edit)
export const passwordDate = (e: Entry): number => e.pwAt || e.updatedAt || e.createdAt || 0;

// ---- the leaked list: the first 5 bytes of each password's SHA-256, sorted (leaked-data.ts) ----
const WIDTH = 5;
let list: Promise<Uint8Array | null> | null = null;
function leakedList(): Promise<Uint8Array | null> {
  if (!list) list = import("./leaked-data").then((m) => fromB64(m.LEAKED_B64)).catch(() => null);
  return list;
}

async function sha256(text: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(text);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data as unknown as BufferSource));
}

function inList(l: Uint8Array, h: Uint8Array): boolean {
  let lo = 0, hi = l.length / WIDTH - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    let cmp = 0;
    for (let i = 0; i < WIDTH && cmp === 0; i++) cmp = l[mid * WIDTH + i] - h[i];
    if (cmp === 0) return true;
    if (cmp < 0) lo = mid + 1; else hi = mid - 1;
  }
  return false;
}

export async function isLeaked(password: string): Promise<boolean> {
  const l = await leakedList();
  if (!l) return false;
  try { return inList(l, await sha256(password)); } catch { return false; }
}

export async function checkVault(entries: Entry[], now = Date.now()): Promise<Health> {
  const byName = (a: Entry, b: Entry) => a.name.localeCompare(b.name);
  const withPw = entries.map((e) => ({ e, pws: passwordsOf(e) })).filter((x) => x.pws.length);

  // the same password on more than one account
  const users = new Map<string, Set<string>>();
  for (const { e, pws } of withPw) for (const p of pws) {
    if (!users.has(p)) users.set(p, new Set());
    users.get(p)!.add(e.id);
  }
  const shared = new Set<string>();
  users.forEach((ids) => { if (ids.size > 1) ids.forEach((id) => shared.add(id)); });

  const leaked: Entry[] = [];
  const verdict = new Map<string, boolean>(); // each different password is looked up once
  for (const { e, pws } of withPw) {
    let hit = false;
    for (const p of pws) {
      if (!verdict.has(p)) verdict.set(p, await isLeaked(p));
      if (verdict.get(p)) { hit = true; break; }
    }
    if (hit) leaked.push(e);
  }

  return {
    leaked: leaked.sort(byName),
    reused: withPw.filter((x) => shared.has(x.e.id)).map((x) => x.e).sort(byName),
    weak: withPw.filter((x) => x.pws.some((p) => strength(p) <= 2)).map((x) => x.e).sort(byName),
    old: withPw.filter((x) => { const d = passwordDate(x.e); return d > 0 && now - d > OLD_AFTER_MS; }).map((x) => x.e).sort(byName),
  };
}
