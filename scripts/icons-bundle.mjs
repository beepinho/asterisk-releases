// Packs the icon catalog into the app itself, so a fresh install already shows the
// published icons before its first download (useful offline). Run at build time after
// icons-catalog.mjs; reads out/icons/ and writes public/icons-bundled.json.
// Without a catalog it writes "null", and the app simply starts with its built-in badges.
import fs from "node:fs";
import path from "node:path";

const IN = path.join("out", "icons");
const OUT = path.join("public", "icons-bundled.json");
fs.mkdirSync("public", { recursive: true });

const catalogPath = path.join(IN, "catalog.json");
if (!fs.existsSync(catalogPath)) {
  fs.writeFileSync(OUT, "null\n");
  console.log("No icon catalog to bundle.");
  process.exit(0);
}
const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
const icons = catalog.icons.map((i) => ({
  id: i.id, name: i.name, aliases: i.aliases ?? [],
  data: "data:image/png;base64," + fs.readFileSync(path.join(IN, i.file)).toString("base64"),
}));
fs.writeFileSync(OUT, JSON.stringify({ version: catalog.version, icons }));
console.log(`${icons.length} icons bundled into ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
