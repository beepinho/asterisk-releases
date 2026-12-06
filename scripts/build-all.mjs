// Builds the app for the installers, with the portable (USB) app tucked inside it, so
// "Set up a USB stick" can copy it onto a stick without ever going online.
//   1. check the code and run the tests   2. build the portable single file   3. build the app   4. put 2 inside 3
import { execSync } from "node:child_process";
import fs from "node:fs";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });

run("npx tsc --noEmit");
// the automatic tests (scripts/test.mjs): a failure stops everything here
run("node scripts/test.mjs");
run("npx vite build", { VITE_PORTABLE: "1" });
run("npx vite build");
// (.txt on purpose: the installer builder rewrites .html files, and this one must stay exactly as built)
fs.copyFileSync("dist-portable/index.html", "dist/asterisk-portable.txt");
console.log("portable app embedded:", Math.round(fs.statSync("dist/asterisk-portable.txt").size / 1024), "kB");
