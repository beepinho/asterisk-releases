// Turns the icons/ folder into the catalog Asterisk downloads.
//
// Once a catalog exists, it IS the Add account list: a built-in platform (Riot Games, say)
// only stays if a picture for it is in the folder. Email account, Bank / Finance, Wi-Fi and
// "Something else" are always kept.
//
// You only put PNG files in icons/. The file name is the name people see:
//   icons/Starbucks.png        -> "Starbucks"
//   icons/Epic Games.png       -> "Epic Games"
// To replace a built-in logo, use its name: PlayStation.png, Xbox.png, Apple ID.png, ...
//
// Optional icons/list.txt adds search words or a different display name, one line per icon:
//   Starbucks.png | Starbucks | coffee, rewards
//   PlayStation.png | PlayStation | psn, ps5, sony
// (the name and the words are optional; a line starting with # is a comment)
//
// Rules, checked here so a bad file never reaches anyone: PNG only, at most 100 KB,
// at most 1024 × 1024 pixels. The workflow then signs catalog.json with the update key.
//
// Run by .github/workflows/icons.yml; to try locally: node scripts/icons-catalog.mjs

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// (the workflow first shrinks the pictures into out/icons-src and points this at it)
const SRC = process.env.ICONS_SRC || "icons";
const OUT = path.join("out", "icons");
const MAX_BYTES = 100 * 1024;
const MAX_PIXELS = 1024;

const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const pretty = (base) => base.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

if (!fs.existsSync(SRC)) { console.error(`No ${SRC}/ folder.`); process.exit(1); }

// list.txt: extra names and search words
const extra = new Map();
const listPath = path.join(SRC, "list.txt");
if (fs.existsSync(listPath)) {
  for (const raw of fs.readFileSync(listPath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [file, name, words] = line.split("|").map((x) => (x ?? "").trim());
    if (!file) continue;
    extra.set(file.toLowerCase(), {
      name: name || undefined,
      aliases: words ? words.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean).slice(0, 20) : [],
    });
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const problems = [];
const icons = [];
const seen = new Set();
for (const file of fs.readdirSync(SRC).sort()) {
  if (file === "list.txt" || file.startsWith(".")) continue;
  if (!/\.png$/i.test(file)) { problems.push(`${file}: only PNG files are used`); continue; }
  const bytes = fs.readFileSync(path.join(SRC, file));
  if (bytes.length > MAX_BYTES) { problems.push(`${file}: ${Math.round(bytes.length / 1024)} KB, the limit is 100 KB`); continue; }
  if (bytes.length < 33 || bytes.subarray(0, 8).toString("latin1") !== "\x89PNG\r\n\x1a\n" || bytes.subarray(12, 16).toString() !== "IHDR") {
    problems.push(`${file}: not a PNG file inside`); continue;
  }
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
  if (w > MAX_PIXELS || h > MAX_PIXELS) { problems.push(`${file}: ${w} × ${h} pixels, the limit is ${MAX_PIXELS}`); continue; }
  const base = file.replace(/\.png$/i, "");
  const id = slug(base);
  if (!id) { problems.push(`${file}: can't make a name from this file name`); continue; }
  if (seen.has(id)) { problems.push(`${file}: same name as another file`); continue; }
  seen.add(id);
  const more = extra.get(file.toLowerCase()) ?? {};
  const name = (more.name || pretty(base)).slice(0, 60);
  fs.writeFileSync(path.join(OUT, `${id}.png`), bytes);
  icons.push({ id, name, aliases: more.aliases ?? [], file: `${id}.png`, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length });
}

if (problems.length) {
  // shown as warnings on the workflow page; the good files are still published
  for (const p of problems) console.log(`::warning::Skipped ${p}`);
  console.error("These files were skipped:\n  " + problems.join("\n  "));
}
if (!icons.length) { console.error("No usable icons."); process.exit(1); }

let commit = "local";
try { commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch {}
const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15).replace("T", "-");
const catalog = { v: 1, version: `${stamp}-${commit}`, icons };
fs.writeFileSync(path.join(OUT, "catalog.json"), JSON.stringify(catalog));
console.log(`${icons.length} icons -> ${OUT}/catalog.json (version ${catalog.version})`);
