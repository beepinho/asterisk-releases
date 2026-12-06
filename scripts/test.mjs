// Asterisk's automatic tests. Run before every build (see build-all.mjs), and by hand with
//   npm test
// They bundle tests/run.ts together with the app's real code and run it in Node.
// A failing test stops the build, so a version that can't open a vault never gets built.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("node_modules/.cache/asterisk-tests/run.cjs");
fs.mkdirSync(path.dirname(out), { recursive: true });
await build({
  entryPoints: ["tests/run.ts"],
  outfile: out,
  bundle: true,
  platform: "node",
  format: "cjs",
  logLevel: "error",
  alias: { "@": path.resolve("src/lib"), "~": path.resolve("src") },
  define: { "import.meta.env": "{}", "import.meta.url": '"file:///tests/"' },
  loader: { ".png": "dataurl" },
});
const r = spawnSync(process.execPath, [out], { stdio: "inherit" });
process.exit(r.status ?? 1);
