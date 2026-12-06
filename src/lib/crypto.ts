// The security of Asterisk lives here.
//
// Your accounts are encrypted with AES-256-GCM. The key is never stored —
// it's derived from your master password every time you unlock, using Argon2id, so
// guessing the password is slow and expensive. Where the fast Argon2 can't run
// (macOS Catalina), PBKDF2 with two million rounds is used instead.
// Without the master password, the file on disk is just unreadable noise.
//
// We use the platform's built-in Web Crypto (crypto.subtle) and never roll our
// own cipher. Nothing here ever touches the network.

const enc = new TextEncoder();
const dec = new TextDecoder();

// Web Crypto wants BufferSource; TS is fussy about Uint8Array's buffer type. This keeps it happy.
const buf = (x: Uint8Array): BufferSource => x as unknown as BufferSource;

// PBKDF2 is used where the fast Argon2 can't run (macOS Catalina). Deliberately slow:
// every guess of the master password costs this many rounds.
export const KDF_ITERATIONS = 2_000_000;

// ---- base64 helpers (store bytes safely as text) ----
export function toB64(bytes: Uint8Array): string {
  // in pieces, so a document of several megabytes doesn't take seconds
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x8000) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]));
  }
  return btoa(parts.join(""));
}
export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
}

// Turn the master password + salt into an AES-256 key (slowly, on purpose)
export async function deriveKey(password: string, salt: Uint8Array, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", buf(enc.encode(password)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: buf(salt), iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// Argon2id: the strongest way to turn a password into a key. It needs a lot of memory
// for every single guess, which makes cracking with graphics cards very expensive.
export const ARGON = { iterations: 3, memoryKiB: 65536, parallelism: 1 }; // 64 MB per guess
// Can this computer run the fast (WebAssembly) Argon2? Checked once, with a tiny job.
let fast: Promise<boolean> | null = null;
export function fastArgon(): Promise<boolean> {
  if (!fast) {
    fast = (async () => {
      try {
        const { argon2id } = await import("hash-wasm");
        await argon2id({ password: "x", salt: new Uint8Array(8), iterations: 1, memorySize: 8, parallelism: 1, hashLength: 16, outputType: "binary" });
        return true;
      } catch {
        return false;
      }
    })();
  }
  return fast;
}

// The same Argon2id in plain JavaScript: the exact same key, but many times slower.
// Only used to OPEN a vault made on another computer; it runs in the background so the
// window stays responsive.
function slowArgon(password: string, salt: Uint8Array, p: typeof ARGON): Promise<Uint8Array> {
  const job = { pw: enc.encode(password), salt, t: p.iterations, m: p.memoryKiB, p: p.parallelism };
  const here = async () => {
    const { argon2idAsync } = await import("./vendor/noble/argon2.js");
    return argon2idAsync(job.pw, job.salt, { t: job.t, m: job.m, p: job.p, dkLen: 32, asyncTick: 30 });
  };
  if (PORTABLE_BUILD || typeof Worker === "undefined") return here();
  return new Promise<Uint8Array>((resolve) => {
    let w: Worker;
    try {
      w = new Worker(new URL("./argon-worker.ts", import.meta.url));
    } catch {
      return resolve(here());
    }
    w.onmessage = (e) => { w.terminate(); resolve(e.data as Uint8Array); };
    w.onerror = () => { w.terminate(); resolve(here()); };
    w.postMessage(job);
  });
}
const PORTABLE_BUILD: boolean = (import.meta as any).env?.VITE_PORTABLE === "1";

export async function deriveKeyArgon2(password: string, salt: Uint8Array, p = ARGON): Promise<CryptoKey> {
  let raw: Uint8Array;
  if (await fastArgon()) {
    const { argon2id } = await import("hash-wasm");
    raw = await argon2id({
      password, salt, iterations: p.iterations, memorySize: p.memoryKiB, parallelism: p.parallelism,
      hashLength: 32, outputType: "binary",
    });
  } else raw = await slowArgon(password, salt, p);
  return crypto.subtle.importKey("raw", buf(raw), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

// Encrypt any object -> { iv, data } as base64 text
export async function encryptJSON(key: CryptoKey, obj: unknown): Promise<{ iv: string; data: string }> {
  const iv = randomBytes(12);
  const plain = buf(enc.encode(JSON.stringify(obj)));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, key, plain);
  return { iv: toB64(iv), data: toB64(new Uint8Array(cipher)) };
}

// Decrypt back to an object. Throws if the password (key) is wrong — the GCM
// authentication tag won't match, which is exactly how we know "wrong password".
export async function decryptJSON<T>(key: CryptoKey, iv: string, data: string): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(fromB64(iv)) }, key, buf(fromB64(data)));
  return JSON.parse(dec.decode(plain)) as T;
}

// ---- documents: each file is encrypted with its own random key material ----
// The document key is 32 random bytes kept INSIDE the encrypted vault, so documents open
// only after the vault is unlocked, and changing the master password doesn't touch them.
export const newDocKey = () => toB64(randomBytes(32));
const docKey = (b64: string) => crypto.subtle.importKey("raw", buf(fromB64(b64)), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);

export async function encryptBytes(keyB64: string, bytes: Uint8Array): Promise<string> {
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, await docKey(keyB64), buf(bytes));
  return JSON.stringify({ v: 1, iv: toB64(iv), data: toB64(new Uint8Array(cipher)) });
}

// Throws if the file is damaged, or belongs to a different vault
export async function decryptBytes(keyB64: string, fileText: string): Promise<Uint8Array> {
  const file = JSON.parse(fileText) as { v: number; iv: string; data: string };
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(fromB64(file.iv)) }, await docKey(keyB64), buf(fromB64(file.data)));
  return new Uint8Array(plain);
}

// A strong random password, for the built-in generator
const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "23456789",
  symbols: "!@#$%^&*-_=+?",
};
// A whole number from 0 to n-1 where every value is exactly as likely as the others.
// (Taking a random byte "modulo n" favours the low values slightly; this throws away the
// few bytes that would cause that and draws again.)
export function randomBelow(n: number): number {
  if (n <= 1) return 0;
  const limit = 256 - (256 % n);
  for (;;) {
    const b = randomBytes(1)[0];
    if (b < limit) return b % n;
  }
}

export type GenOptions = { length: number; lower: boolean; upper: boolean; digits: boolean; symbols: boolean };

export function generatePassword(o: GenOptions): string {
  let pool = "";
  const required: string[] = [];
  if (o.lower) { pool += SETS.lower; required.push(SETS.lower); }
  if (o.upper) { pool += SETS.upper; required.push(SETS.upper); }
  if (o.digits) { pool += SETS.digits; required.push(SETS.digits); }
  if (o.symbols) { pool += SETS.symbols; required.push(SETS.symbols); }
  if (!pool) pool = SETS.lower;
  const len = Math.max(required.length, o.length);
  const pick = (set: string) => set[randomBelow(set.length)];
  const chars: string[] = required.map(pick); // guarantee one of each chosen set
  while (chars.length < len) chars.push(pick(pool));
  // shuffle (Fisher–Yates with crypto randomness)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// Rough strength 0..4 for the meter
export function strength(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds >= 2) score++;
  if (kinds >= 3 && pw.length >= 12) score++;
  return Math.min(4, score);
}
