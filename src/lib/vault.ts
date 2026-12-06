import { useSyncExternalStore } from "react";
import { PORTABLE } from "@/system";
import { ARGON, decryptBytes, decryptJSON, deriveKey, deriveKeyArgon2, fastArgon, encryptBytes, encryptJSON, KDF_ITERATIONS, newDocKey, randomBytes, toB64, fromB64 } from "@/crypto";
import { readDoc, removeAllDocs, removeDoc, writeDoc } from "@/docstore";
import { readVaultText, writeVaultText, removeVault, keepBeforeRestore } from "@/vaultfile";
import { getState, restoreProfile, subscribeState, type Profile } from "@/store";
import { provideDocFiles, provideKeyFile, syncStick } from "@/usb";

// The vault: your accounts, encrypted on disk, decrypted in memory only while unlocked.

// kind "totp": the value is a 2FA setup key; the app shows the 6-digit code worked out from it
// prev: the passwords this field had before (newest first), so a change the website didn't
// accept can be undone. Kept inside the encrypted vault like everything else.
export type Field = { id: string; label: string; value: string; secret: boolean; kind?: "totp"; prev?: { value: string; until: number }[] };
export const HISTORY_MAX = 5;

// A document in the safe. Its contents are a separate encrypted file (see docstore.ts);
// the name, size and dates live here, inside the encrypted vault.
export type Doc = { id: string; file: string; name: string; type: string; size: number; addedAt: number; updatedAt: number; deletedAt?: number };
export const MAX_DOC_BYTES = 20 * 1024 * 1024;
export type Entry = {
  id: string;
  platform: string; // catalog id, e.g. "apple", or "custom"
  name: string; // what the user sees, e.g. "Apple ID" or "Work Gmail"
  icon?: string; // optional custom icon the user set (small data URL), stored encrypted
  fields: Field[];
  notes: string;
  fav: boolean;
  createdAt: number;
  updatedAt: number;
  pwAt?: number; // when a password of this account last changed (for the Security tab's "old passwords")
  deletedAt?: number; // in Recently deleted since then (only on accounts in the bin)
};

// platformIcons: left over from an earlier version; kept as-is so no saved file changes shape
// bin: Recently deleted, kept apart from the accounts so nothing else in the app sees them
type Payload = { entries: Entry[]; bin?: Entry[]; docBin?: Doc[]; platformIcons?: Record<string, string>; documents?: Doc[]; docKey?: string };

// How the key is made from the master password. Argon2id is the strong default;
// PBKDF2 is kept so older vaults (and very old browsers) still open.
type Kdf =
  | { kdf: "argon2id"; iterations: number; memoryKiB: number; parallelism: number }
  | { kdf: "PBKDF2-SHA256"; iterations: number };

// What sits on disk: salt + iv + ciphertext. No password, no key, nothing readable.
type VaultFile = Kdf & {
  v: 1;
  salt: string;
  iv: string;
  data: string; // encrypted Payload
  prefs?: Partial<Profile>; // portable only: your theme and options (not secret) travel with the file
  kf?: 1; // this vault also needs its key file to open (see "the key file" below)
};

// "pick" = portable build, no vault file chosen yet
export type Status = "loading" | "pick" | "empty" | "locked" | "unlocked";

type State = { status: Status; entries: Entry[]; bin: Entry[]; docBin: Doc[]; platformIcons: Record<string, string>; documents: Doc[]; keyFile: boolean };
let state: State = { status: "loading", entries: [], bin: [], docBin: [], platformIcons: {}, documents: [], keyFile: false };

// These live ONLY in memory, and only while unlocked:
let key: CryptoKey | null = null;
let docKey: string | null = null; // the key for documents (it is stored inside the encrypted vault)
let salt: Uint8Array | null = null;
let keyFile: string | null = null; // the key file's secret, while a vault that needs one is open
let kdf: Kdf = { kdf: "argon2id", iterations: ARGON.iterations, memoryKiB: ARGON.memoryKiB, parallelism: ARGON.parallelism };

const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (n: Partial<State>) => { state = { ...state, ...n }; emit(); };

export function useVault<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb); },
    () => select(state),
    () => select(state),
  );
}
export const getVault = () => state;

// Decide at startup whether a vault already exists
export async function loadVault() {
  if (PORTABLE) return set({ status: "pick" });
  const raw = await readVaultText();
  set({ status: raw ? "locked" : "empty" });
}

// Portable: after the user picked (or created) a vault file
export async function vaultFileChosen() {
  const raw = await readVaultText();
  if (raw) {
    try {
      const prefs = (JSON.parse(raw) as VaultFile).prefs;
      if (prefs) restoreProfile(prefs);
    } catch {}
  }
  set({ status: raw ? "locked" : "empty" });
}

function newId() {
  return (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2));
}

// ---- the key file ----
// A vault can ask for a second thing besides the master password: a file with 32 random
// bytes, kept on a USB stick. The two are joined before the slow key-making step, so the
// password alone (or the file alone) gives a key that opens nothing. A vault that needs
// its key file says so in the open ("kf": 1): that is no secret, and it lets the lock
// screen ask for the stick instead of saying "wrong password".
export const KEY_FILE_NAME = "asterisk-key.txt";
export const newKeyFile = () => JSON.stringify({ "asterisk-key": 1, key: toB64(randomBytes(32)) });
// The secret inside a key file's text; null if it isn't one
export function readKeyFile(text: string | null | undefined): string | null {
  try {
    const j = JSON.parse(text || "");
    return j && j["asterisk-key"] === 1 && typeof j.key === "string" && fromB64(j.key).length === 32 ? j.key : null;
  } catch {
    return null;
  }
}
const joined = (password: string, kf: string | null) => (kf ? `${password}\u0000${kf}` : password);

function keyFor(password: string, s: Uint8Array, k: Kdf, kf: string | null = null): Promise<CryptoKey> {
  const secret = joined(password, kf);
  return k.kdf === "argon2id"
    ? deriveKeyArgon2(secret, s, { iterations: k.iterations, memoryKiB: k.memoryKiB, parallelism: k.parallelism })
    : deriveKey(secret, s, k.iterations);
}

// The strongest method this computer can run at a sensible speed
const ARGON_KDF: Kdf = { kdf: "argon2id", iterations: ARGON.iterations, memoryKiB: ARGON.memoryKiB, parallelism: ARGON.parallelism };
const PBKDF_KDF: Kdf = { kdf: "PBKDF2-SHA256", iterations: KDF_ITERATIONS };
// "Stronger lock" (Security tab): every guess of the master password costs four times the
// memory (256 MB), or three times the rounds where the fast Argon2 can't run.
const ARGON_STRONG: Kdf = { kdf: "argon2id", iterations: ARGON.iterations, memoryKiB: ARGON.memoryKiB * 4, parallelism: ARGON.parallelism };
const PBKDF_STRONG: Kdf = { kdf: "PBKDF2-SHA256", iterations: KDF_ITERATIONS * 3 };
const wantStrong = () => !PORTABLE && getState().profile.strongLock;
const normalKdf = async (): Promise<Kdf> => ((await fastArgon()) ? ARGON_KDF : PBKDF_KDF);
const bestKdf = async (): Promise<Kdf> => {
  const fast = await fastArgon();
  return wantStrong() ? (fast ? ARGON_STRONG : PBKDF_STRONG) : (fast ? ARGON_KDF : PBKDF_KDF);
};
const sameKdf = (a: Kdf, b: Kdf) =>
  a.kdf === b.kdf && a.iterations === b.iterations && (a.kdf !== "argon2id" || (b.kdf === "argon2id" && a.memoryKiB === b.memoryKiB && a.parallelism === b.parallelism));

// A fresh key for a new password. Worked out completely first and switched over in one
// step, so a save that happens meanwhile never mixes the old key with the new salt.
async function freshKey(password: string) {
  const s = randomBytes(16);
  let k = await bestKdf();
  let ck: CryptoKey | null = null;
  // (a computer that can't spare the memory for the stronger lock gets the normal one)
  for (const tryK of [k, await normalKdf()]) {
    try { ck = await keyFor(password, s, tryK, keyFile); k = tryK; break; } catch {}
  }
  if (!ck) {
    k = PBKDF_KDF;
    ck = await keyFor(password, s, k, keyFile);
  }
  salt = s; kdf = k; key = ck;
}

// Saves happen strictly one after another, each with the key that was current when it started
let saving: Promise<void> = Promise.resolve();
function persist(): Promise<void> {
  const run = saving.then(persistNow, persistNow);
  saving = run.catch(() => {});
  return run;
}
async function persistNow() {
  if (!key || !salt) throw new Error("locked");
  const k = key, s = salt, how = kdf;
  const payload: Payload = { entries: state.entries, bin: state.bin.length ? state.bin : undefined, docBin: state.docBin.length ? state.docBin : undefined, platformIcons: state.platformIcons, documents: state.documents, docKey: docKey ?? undefined };
  const { iv, data } = await encryptJSON(k, payload);
  const file: VaultFile = { v: 1, ...how, salt: toB64(s), iv, data };
  if (keyFile) file.kf = 1;
  if (PORTABLE) {
    const { appearance, accentId, customHues, customColors, glow, skin, movingGlow, solidGlass, autoLockMinutes, clearClipboardSeconds, holdToShow } = getState().profile;
    file.prefs = { appearance, accentId, customHues, customColors, glow, skin, movingGlow, solidGlass, autoLockMinutes, clearClipboardSeconds, holdToShow };
  }
  const text = JSON.stringify(file);
  await writeVaultText(text);
  if (!PORTABLE) syncStick(text); // keeps your USB stick up to date, if you set one up
}

// Portable: when you change a setting while unlocked, it is saved into the vault file
if (PORTABLE) {
  let t: number | undefined;
  subscribeState(() => {
    if (!key) return;
    window.clearTimeout(t);
    t = window.setTimeout(() => { if (key) persist().catch(() => {}); }, 400);
  });
}

// First run: choose a master password and create an empty encrypted vault
export async function createVault(password: string) {
  keyFile = null;
  await freshKey(password);
  docKey = null;
  state = { status: "unlocked", entries: [], bin: [], docBin: [], platformIcons: {}, documents: [], keyFile: false };
  await persist();
  emit();
}

// Does the vault on disk ask for its key file?
export async function needsKeyFile(): Promise<boolean> {
  try { return (JSON.parse((await readVaultText()) || "{}") as VaultFile).kf === 1; } catch { return false; }
}

// Unlock an existing vault. Wrong password -> throws (we never say "close").
// kf: the key file's secret, for a vault that needs one ("need-key" is thrown without it)
export async function unlock(password: string, kf: string | null = null) {
  const raw = await readVaultText();
  if (!raw) { set({ status: PORTABLE ? "pick" : "empty" }); throw new Error("no-vault"); }
  let file: VaultFile;
  let s: Uint8Array;
  try {
    file = JSON.parse(raw) as VaultFile;
    s = fromB64(file.salt);
    if (!file.iv || !file.data) throw new Error("incomplete");
  } catch {
    throw new Error("damaged"); // not a wrong password: the file itself can't be read
  }
  const needs = file.kf === 1;
  if (needs && !kf) throw new Error("need-key");
  const k = await keyFor(password, s, file, needs ? kf : null);
  // this throws if the password (or the key file) is wrong:
  const payload = await decryptJSON<Payload>(k, file.iv, file.data);
  key = k; salt = s; keyFile = needs ? kf : null;
  kdf = file.kdf === "argon2id"
    ? { kdf: "argon2id", iterations: file.iterations, memoryKiB: file.memoryKiB, parallelism: file.parallelism }
    : { kdf: "PBKDF2-SHA256", iterations: file.iterations };
  docKey = payload.docKey ?? null;
  // accounts in Recently deleted for longer than BIN_DAYS are gone for good (saved the next time anything is saved)
  const binCut = Date.now() - BIN_DAYS * 864e5;
  const kept = (x: { deletedAt?: number }) => (x.deletedAt ?? 0) > binCut;
  const docsGone = (payload.docBin ?? []).filter((d) => !kept(d));
  state = { status: "unlocked", entries: payload.entries ?? [], bin: (payload.bin ?? []).filter(kept), docBin: (payload.docBin ?? []).filter(kept), platformIcons: payload.platformIcons ?? {}, documents: payload.documents ?? [], keyFile: needs };
  emit();
  // a document's file is only removed once the vault that no longer lists it is saved
  if (!PORTABLE && docsGone.length) commit().then((ok) => { if (ok) for (const d of docsGone) removeDoc(d.file); });
  if (!PORTABLE) syncStick(raw); // catch the stick up on anything it missed while unplugged
  if (!PORTABLE) strengthen(password);
}

// After unlocking, quietly move the vault to the strongest method this computer runs well:
// Argon2id where the fast version works, otherwise PBKDF2 with two million rounds (an
// older vault had 650,000). Nothing is written unless the new key is ready, and if
// anything goes wrong the vault simply stays as it was.
let strengthening = false;
async function strengthen(password: string) {
  if (strengthening) return;
  const want = await bestKdf();
  if (!key || sameKdf(kdf, want)) return;
  // never step down from Argon2id with larger settings than ours
  if (want.kdf === "argon2id" && kdf.kdf === "argon2id" && kdf.memoryKiB >= want.memoryKiB && kdf.iterations >= want.iterations) return;
  if (want.kdf === "PBKDF2-SHA256" && kdf.kdf === "PBKDF2-SHA256" && kdf.iterations >= want.iterations) return;
  strengthening = true;
  const before = { key, salt, kdf };
  try {
    const s = randomBytes(16);
    const ck = await keyFor(password, s, want, keyFile);
    if (key !== before.key) return; // locked or changed meanwhile
    salt = s; kdf = want; key = ck;
    try { await persist(); emit(); }
    catch { if (key === ck) { key = before.key; salt = before.salt; kdf = before.kdf; } }
  } catch {
    // couldn't be worked out here: the vault stays as it was
  } finally {
    strengthening = false;
  }
}

// Is this the master password? (asked again before printing everything on paper)
export async function isMasterPassword(password: string): Promise<boolean> {
  try {
    const raw = await readVaultText();
    if (!raw) return false;
    const file = JSON.parse(raw) as VaultFile;
    await decryptJSON<Payload>(await keyFor(password, fromB64(file.salt), file, file.kf === 1 ? keyFile : null), file.iv, file.data);
    return true;
  } catch {
    return false;
  }
}

// Lock: wipe the key and the decrypted accounts from memory
export function lock() {
  key = null; salt = null; docKey = null; keyFile = null;
  state = { status: "locked", entries: [], bin: [], docBin: [], platformIcons: {}, documents: [], keyFile: false };
  emit();
}

export const isUnlocked = () => key !== null;
// resolves once every save that was under way has reached the disk
export const savesSettled = (): Promise<void> => saving;

// Save after an edit. If the disk refuses, say so: the change stays in this window and is
// written with the next successful save, but it must not look saved when it isn't.
let onSaveProblem: (() => void) | null = null;
export const whenSavingFails = (fn: () => void) => { onSaveProblem = fn; };
async function commit(): Promise<boolean> {
  try { await persist(); return true; }
  catch { onSaveProblem?.(); return false; }
}

// ---- editing (each change re-encrypts and saves) ----
// the hidden values of an account (not 2FA keys), to notice when a password changed
const secretsOf = (e: Entry) => e.fields.filter((f) => f.secret && f.kind !== "totp").map((f) => f.value).join("\u0000");
export async function saveEntry(entry: Entry): Promise<boolean> {
  const now = Date.now();
  const before = state.entries.find((e) => e.id === entry.id);
  const exists = !!before;
  // a password that changed gets today's date; an edit of anything else keeps the old one
  const pwAt = !before || secretsOf(before) !== secretsOf(entry) ? now : (before.pwAt || before.updatedAt || before.createdAt || now);
  // a password that was replaced moves into that field's history
  if (before) {
    entry = { ...entry, fields: entry.fields.map((f) => {
      const was = before.fields.find((b) => b.id === f.id);
      if (!was || !f.secret || f.kind === "totp" || !was.value || was.value === f.value) return f;
      const prev = [{ value: was.value, until: now }, ...(was.prev ?? []).filter((p) => p.value !== was.value && p.value !== f.value)].slice(0, HISTORY_MAX);
      return { ...f, prev };
    }) };
  }
  const next = exists
    ? state.entries.map((e) => (e.id === entry.id ? { ...entry, updatedAt: now, pwAt } : e))
    : [...state.entries, { ...entry, createdAt: now, updatedAt: now, pwAt }];
  set({ entries: next });
  return commit();
}
// Many new accounts at once (Settings → Import): one save for all of them
export async function addEntries(list: Entry[]): Promise<boolean> {
  if (!list.length) return true;
  const now = Date.now();
  const before = state.entries;
  set({ entries: [...before, ...list.map((e) => ({ ...e, createdAt: now, updatedAt: now, pwAt: now }))] });
  if (await commit()) return true;
  set({ entries: before }); // not saved: nothing is kept, so trying again can't double them
  return false;
}
// Deleting moves an account to Recently deleted, where it stays BIN_DAYS days and can be put
// back. Deleting it from there (or emptying the bin) is final.
export const BIN_DAYS = 30;
// (the "Recently deleted" setting; off = deleting is final straight away, as before)
const keepDeleted = () => getState().profile.keepDeleted;
export async function deleteEntry(id: string) {
  const gone = state.entries.find((e) => e.id === id);
  if (!gone) return;
  set({ entries: state.entries.filter((e) => e.id !== id), bin: keepDeleted() ? [{ ...gone, deletedAt: Date.now() }, ...state.bin] : state.bin });
  await commit();
}
export async function restoreEntry(id: string) {
  const back = state.bin.find((e) => e.id === id);
  if (!back) return;
  const { deletedAt: _, ...entry } = back;
  set({ bin: state.bin.filter((e) => e.id !== id), entries: [...state.entries, entry] });
  await commit();
}
export async function purgeEntry(id: string) {
  set({ bin: state.bin.filter((e) => e.id !== id) });
  await commit();
}
export async function emptyBin() {
  const files = state.docBin.map((d) => d.file);
  set({ bin: [], docBin: [] });
  if (await commit()) for (const f of files) await removeDoc(f);
}
export async function restoreDocument(id: string) {
  const back = state.docBin.find((d) => d.id === id);
  if (!back) return;
  const { deletedAt: _, ...doc } = back;
  set({ docBin: state.docBin.filter((d) => d.id !== id), documents: [...state.documents, doc] });
  await commit();
}
export async function toggleFav(id: string) {
  set({ entries: state.entries.map((e) => (e.id === id ? { ...e, fav: !e.fav } : e)) });
  await commit();
}

// ---- documents ----
// Which encrypted document files belong on a USB stick (only known while unlocked)
provideDocFiles(() => (key ? [...state.documents, ...state.docBin].map((d) => d.file) : null)); // (a deleted one can still be put back)

export async function addDocument(file: File): Promise<"ok" | "too-big" | "failed"> {
  if (!key) return "failed";
  if (file.size > MAX_DOC_BYTES) return "too-big";
  try {
    if (!docKey) docKey = newDocKey();
    const id = Array.from(randomBytes(8), (b) => b.toString(16).padStart(2, "0")).join("");
    const name = `doc-${id}.asterisk`;
    const text = await encryptBytes(docKey, new Uint8Array(await file.arrayBuffer()));
    if (!(await writeDoc(name, text))) return "failed";
    const now = Date.now();
    set({ documents: [...state.documents, { id, file: name, name: file.name || "Document", type: file.type || "", size: file.size, addedAt: now, updatedAt: now }] });
    return (await commit()) ? "ok" : "failed";
  } catch {
    return "failed";
  }
}

export async function renameDocument(id: string, name: string) {
  const clean = name.trim();
  if (!clean) return;
  set({ documents: state.documents.map((d) => (d.id === id ? { ...d, name: clean, updatedAt: Date.now() } : d)) });
  await commit();
}

export async function deleteDocument(id: string) {
  const doc = state.documents.find((d) => d.id === id);
  if (!doc) return;
  if (keepDeleted()) {
    // its encrypted file stays where it is, so it can be put back
    set({ documents: state.documents.filter((d) => d.id !== id), docBin: [{ ...doc, deletedAt: Date.now() }, ...state.docBin] });
    await commit();
    return;
  }
  set({ documents: state.documents.filter((d) => d.id !== id) });
  if (await commit()) await removeDoc(doc.file);
}

// The readable document, in memory only. null = its file is missing or can't be opened.
export async function openDocument(doc: Doc, picked?: File): Promise<Blob | null> {
  if (!docKey) return null;
  const text = await readDoc(doc.file, picked);
  if (!text) return null;
  try { return new Blob([(await decryptBytes(docKey, text)) as unknown as BlobPart], { type: doc.type || "application/octet-stream" }); }
  catch { return null; }
}

export function makeEntry(platform: string, name: string, fields: Field[]): Entry {
  return { id: newId(), platform, name, fields, notes: "", fav: false, createdAt: 0, updatedAt: 0 };
}
export const makeField = (label: string, secret = false, value = "", kind?: "totp"): Field => (kind ? { id: newId(), label, value, secret, kind } : { id: newId(), label, value, secret });

// Change the master password: a new key with a fresh salt (and the strongest method), re-encrypt.
export async function changeMasterPassword(current: string, next: string) {
  const raw = await readVaultText();
  if (!raw) throw new Error("no-vault");
  const file = JSON.parse(raw) as VaultFile;
  // verify current is correct by decrypting
  const curKey = await keyFor(current, fromB64(file.salt), file, file.kf === 1 ? keyFile : null);
  await decryptJSON<Payload>(curKey, file.iv, file.data); // throws if wrong
  await freshKey(next);
  await persist();
}

// "Stronger lock" was switched on or off: lock the vault again with the matching settings.
// Needs the master password (the key is made from it). True if the vault now has the
// strength that was asked for.
export async function applyLockStrength(password: string): Promise<boolean> {
  if (!key || !(await isMasterPassword(password))) return false;
  const before = { key, salt, kdf };
  try {
    await freshKey(password);
    await persist();
    emit();
    return sameKdf(kdf, await bestKdf());
  } catch {
    key = before.key; salt = before.salt; kdf = before.kdf;
    return false;
  }
}
// Switch the key file on (kf = its secret) or off (kf = null). Needs the master password.
// The vault is locked again with the new key and only written once that new copy has been
// opened in memory with exactly what the next unlock will have: nobody is left with a vault
// that can't be opened. "wrong" = the password; "failed" = nothing was changed.
export async function setKeyFile(password: string, kf: string | null): Promise<"ok" | "wrong" | "failed"> {
  if (!key || !salt) return "failed";
  if (!(await isMasterPassword(password))) return "wrong";
  const before = { key, salt, kdf, keyFile };
  try {
    keyFile = kf;
    await freshKey(password);
    // a rehearsal of the next unlock, from nothing but the password and the key file
    const probe = await encryptJSON(key!, { ok: 1 });
    const again = await keyFor(password, salt!, kdf, kf);
    await decryptJSON(again, probe.iv, probe.data);
    await persist();
    set({ keyFile: !!kf });
    return "ok";
  } catch {
    key = before.key; salt = before.salt; kdf = before.kdf; keyFile = before.keyFile;
    return "failed";
  }
}
export const currentKeyFile = () => (keyFile ? JSON.stringify({ "asterisk-key": 1, key: keyFile }) : null);
provideKeyFile(currentKeyFile);

export const lockIsStrong = () => (kdf.kdf === "argon2id" ? kdf.memoryKiB >= ARGON_STRONG.memoryKiB : kdf.iterations >= PBKDF_STRONG.iterations);

// Backup = the already-encrypted vault file. Safe to save anywhere; useless without the master password.
export async function exportBackup(): Promise<string | null> {
  return readVaultText();
}
export async function importBackup(text: string) {
  const file = JSON.parse(text) as VaultFile;
  if (file.v !== 1 || !file.salt || !file.iv || !file.data) throw new Error("bad-file");
  const current = await readVaultText();
  if (current && current !== text) await keepBeforeRestore(current);
  await writeVaultText(text);
  lock(); // require the backup's master password to open it
  set({ status: "locked" });
}

export async function eraseVault() {
  await writeVaultText(""); // overwrite, then clear
  await removeVault();
  await removeAllDocs();
  key = null; salt = null; docKey = null; keyFile = null;
  state = { status: PORTABLE ? "pick" : "empty", entries: [], bin: [], docBin: [], platformIcons: {}, documents: [], keyFile: false };
  emit();
}

// Which protection this vault uses, for Settings
export const kdfName = () => (kdf.kdf === "argon2id" ? "Argon2id" : "PBKDF2");
