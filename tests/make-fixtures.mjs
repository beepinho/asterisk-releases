// Makes the vault files in tests/fixtures: one for every way Asterisk has ever locked a
// vault. They are made once and kept, so every later version has to prove it still opens
// them. Run again only to ADD a kind:  node tests/make-fixtures.mjs
import { argon2id } from "hash-wasm";
import fs from "node:fs";
const b64 = (u) => Buffer.from(u).toString("base64");
const PASSWORD = "fixture-Password-123!";
const payload = {
  entries: [
    { id: "e1", platform: "netflix", name: "Netflix", fields: [{ id: "f1", label: "Email", value: "ana@example.com", secret: false }, { id: "f2", label: "Password", value: "old-Format-Secret-1!", secret: true }], notes: "kept", fav: true, createdAt: 1700000000000, updatedAt: 1700000000000 },
    { id: "e2", platform: "custom", name: "Wi-Fi", fields: [{ id: "f3", label: "Password", value: "another-Secret-2?", secret: true }], notes: "", fav: false, createdAt: 1700000000000, updatedAt: 1700000000000 },
  ],
  platformIcons: {},
};
async function seal(rawKey, salt, head) {
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return JSON.stringify({ v: 1, ...head, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) });
}
async function pbkdf(iterations) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(PASSWORD), "PBKDF2", false, ["deriveBits"]);
  const raw = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, base, 256);
  return seal(raw, salt, { kdf: "PBKDF2-SHA256", iterations });
}
async function argon(memoryKiB) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const raw = await argon2id({ password: PASSWORD, salt, iterations: 3, memorySize: memoryKiB, parallelism: 1, hashLength: 32, outputType: "binary" });
  return seal(raw, salt, { kdf: "argon2id", iterations: 3, memoryKiB, parallelism: 1 });
}
const made = { "pbkdf2-650k": await pbkdf(650000), "pbkdf2-2m": await pbkdf(2000000), "argon2id-64mb": await argon(65536) };
for (const [name, text] of Object.entries(made)) {
  const file = `tests/fixtures/${name}.json`;
  if (fs.existsSync(file)) { console.log("kept", file); continue; }
  fs.writeFileSync(file, text);
  console.log("made", file);
}
