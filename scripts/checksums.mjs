// Writes the fingerprint (SHA-256) of each installer this build made, so anyone can check
// that a file they downloaded is exactly the one GitHub built.
//
// Run by the workflow after the build:
//   ARTIFACTS='["path/to/setup.exe", ...]'  node scripts/checksums.mjs SHA256SUMS-windows.txt
// ARTIFACTS is the list the build step hands over. Only the files people download and open
// (.exe and .dmg) are listed. To check one by hand:
//   Windows:  certutil -hashfile Asterisk_x.x.x_x64-setup.exe SHA256
//   Mac:      shasum -a 256 Asterisk_x.x.x_universal.dmg
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2] || "SHA256SUMS.txt";
let files = [];
try { files = JSON.parse(process.env.ARTIFACTS || "[]"); } catch {}
const lines = [];
for (const f of files) {
  if (!/\.(exe|dmg)$/i.test(f)) continue;
  try {
    if (!fs.statSync(f).isFile()) continue;
    const hash = createHash("sha256").update(fs.readFileSync(f)).digest("hex");
    lines.push(`${hash}  ${path.basename(f)}`);
  } catch {}
}
if (!lines.length) { console.log("No installers found: nothing written."); process.exit(0); }
fs.writeFileSync(out, lines.join("\n") + "\n");
console.log(`${out}:\n${lines.join("\n")}`);
