import { slug } from "@/catalog";
import { t } from "@/i18n";
import { allPlatforms } from "@/platforms";
import { makeEntry, makeField, type Entry } from "@/vault";

// Bringing accounts in from another password manager (Settings → Backup). Every manager can
// save its accounts as a CSV file: one line per account, with a first line that names the
// columns. The names differ from one manager to the next, so the columns are recognised by
// what they are called. Everything happens on this computer; the file is only read.

export type Found = { name: string; url: string; username: string; password: string; totp: string; notes: string; fav: boolean };

// ---- reading the file: commas (or ; or tabs), quotes, and line breaks inside quotes ----
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => first.split(ch).length - 1;
  const sep = count("\t") > count(",") && count("\t") >= count(";") ? "\t" : count(";") > count(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

// ---- which column is which (Chrome, Edge, Firefox, Safari, Bitwarden, 1Password, LastPass,
// KeePass, KeePassXC, Dashlane, NordPass, Proton Pass and others name them like this) ----
const COLUMNS: Record<keyof Omit<Found, "fav"> | "fav" | "type", string[]> = {
  name: ["name", "title", "account", "entry", "item name", "item"],
  url: ["url", "website", "web site", "login uri", "login url", "uri", "site", "address", "origin", "urls"],
  username: ["username", "user name", "login username", "login name", "login", "user", "email", "e-mail", "userid", "user id"],
  password: ["password", "login password", "pass", "pwd"],
  totp: ["totp", "otpauth", "login totp", "otp", "otp secret", "totp secret", "two factor code", "authenticator key", "otp auth", "otpurl", "otp url"],
  notes: ["notes", "note", "comments", "comment", "extra", "description"],
  fav: ["favorite", "favourite", "fav"],
  type: ["type"],
};
const plain = (s: string) => s.toLowerCase().replace(/[_\-.()]+/g, " ").replace(/\s+/g, " ").trim();

function hostOf(url: string): string {
  const u = url.trim();
  if (!u) return "";
  try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ""); }
  catch { return ""; }
}

// null = this isn't a list of accounts (no password column was found)
export function readExport(text: string): Found[] | null {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;
  const head = rows[0].map(plain);
  const col = (key: keyof typeof COLUMNS) => {
    for (const want of COLUMNS[key]) { const i = head.indexOf(want); if (i >= 0) return i; }
    return -1;
  };
  const at = { name: col("name"), url: col("url"), username: col("username"), password: col("password"), totp: col("totp"), notes: col("notes"), fav: col("fav"), type: col("type") };
  if (at.password < 0) return null;
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const out: Found[] = [];
  for (const r of rows.slice(1)) {
    // Bitwarden and others also list cards, notes and identities: only sign-ins come along
    const type = plain(get(r, at.type));
    if (type && !["login", "password", "website", "web"].includes(type)) continue;
    const f: Found = {
      name: get(r, at.name), url: get(r, at.url), username: get(r, at.username), password: r[at.password] ?? "",
      totp: get(r, at.totp), notes: at.notes >= 0 ? (r[at.notes] ?? "").trim() : "", fav: ["1", "true", "yes"].includes(get(r, at.fav).toLowerCase()),
    };
    if (!f.password && !f.username && !f.totp) continue;
    // a web address in place of a name ("https://accounts.google.com/…") becomes "accounts.google.com"
    if (!f.name || /^[a-z][a-z0-9+.-]*:\/\//i.test(f.name)) f.name = hostOf(f.name || f.url) || f.username || t("Account");
    out.push(f);
  }
  return out;
}

// ---- turning what was found into accounts ----
const GENERAL = new Set(["email", "bank", "wifi", "custom"]);
const same = (a: string, b: string) => a.replace(/-/g, "") === b.replace(/-/g, "");
// the platform whose name the account carries exactly ("Netflix", or netflix.com): it gets
// that platform's picture. Anything else is a plain account.
function platformFor(f: Found): string {
  const host = hostOf(f.url);
  const parts = host.split(".");
  const brand = parts.length >= 2 ? parts[parts.length - 2] : "";
  const wanted = [slug(f.name), slug(brand)].filter(Boolean);
  if (!wanted.length) return "custom";
  const hit = allPlatforms().find((p) => !GENERAL.has(p.id) && wanted.some((w) => same(p.id, w) || same(slug(p.name), w)));
  return hit?.id ?? "custom";
}

export function toEntry(f: Found): Entry {
  const fields = [];
  if (f.username) fields.push(makeField(f.username.includes("@") ? t("Email") : t("Username"), false, f.username));
  fields.push(makeField(t("Password"), true, f.password));
  if (f.totp) fields.push(makeField(t("2FA code"), true, f.totp, "totp"));
  if (f.url) fields.push(makeField(t("Website"), false, f.url));
  return { ...makeEntry(platformFor(f), f.name, fields), notes: f.notes, fav: f.fav };
}

// An account that is already in the vault (same name, same sign-in, same password) isn't
// brought in a second time, so importing the same file twice changes nothing.
const print = (name: string, username: string, password: string) => `${name.trim().toLowerCase()}\u0000${username.trim().toLowerCase()}\u0000${password}`;
export function splitNew(found: Found[], existing: Entry[]): { fresh: Found[]; known: number } {
  const have = new Set<string>();
  for (const e of existing) {
    const users = e.fields.filter((x) => !x.secret).map((x) => x.value);
    const passwords = e.fields.filter((x) => x.secret && x.kind !== "totp").map((x) => x.value);
    for (const u of users.length ? users : [""]) for (const p of passwords.length ? passwords : [""]) have.add(print(e.name, u, p));
  }
  const fresh: Found[] = [];
  let known = 0;
  for (const f of found) {
    const id = print(f.name, f.username, f.password);
    if (have.has(id)) known++; else { have.add(id); fresh.push(f); }
  }
  return { fresh, known };
}

// ---- the other way round: every account as a CSV file other password managers can read ----
// The columns are the ones Chrome uses (name, url, username, password, note), plus the 2FA
// setup key. Fields that have no column of their own go into the note, one per line.
const looksLikeUrl = (v: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(v.trim());
const cell = (v: string) => (/[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function toCsv(entries: Entry[]): string {
  const lines = ["name,url,username,password,note,totp"];
  for (const e of entries) {
    const filled = e.fields.filter((f) => f.value);
    const url = filled.find((f) => !f.secret && looksLikeUrl(f.value));
    const username = filled.find((f) => !f.secret && f !== url);
    const password = filled.find((f) => f.secret && f.kind !== "totp");
    const totp = filled.find((f) => f.kind === "totp");
    const rest = filled.filter((f) => f !== url && f !== username && f !== password && f !== totp).map((f) => `${f.label}: ${f.value}`);
    const note = [e.notes.trim(), ...rest].filter(Boolean).join("\n");
    lines.push([e.name, url?.value ?? "", username?.value ?? "", password?.value ?? "", note, totp?.value ?? ""].map(cell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
