import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import path from "node:path";

// `npm run build` makes the app Tauri packages into the Windows and Mac installers.
// `npm run build:portable` makes ONE html file (dist-portable/index.html) for a USB stick:
// it opens in any browser, works offline, and is locked so it can never go online.
const PORTABLE = process.env.VITE_PORTABLE === "1";
const SINGLE = !!process.env.SINGLE || PORTABLE;

// Portable: remove the outside files, and add a rule that blocks every network connection
const portableHtml = (): Plugin => ({
  name: "asterisk-portable-html",
  transformIndexHtml: { order: "post", handler(html: string) {
    return html
      .replace(/\s*<script src="\.?\/boot\.js"><\/script>/, "")
      .replace(/\s*<link rel="icon"[^>]*>/, "")
      .replace(
        "<title>",
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'" />\n    <title>`,
      )
      .replace("<title>Asterisk</title>", "<title>Asterisk Portable</title>");
  } },
});

export default defineConfig({
  plugins: [react(), ...(SINGLE ? [viteSingleFile()] : []), ...(PORTABLE ? [portableHtml()] : [])],
  resolve: { alias: { "@": path.resolve(__dirname, "src/lib"), "~": path.resolve(__dirname, "src") } },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: {
    // Safari 13 = the oldest WebKit on Catalina, so the Mac app runs on macOS 10.15 too
    target: ["es2019", "safari13"],
    outDir: PORTABLE ? "dist-portable" : SINGLE ? "dist-single" : "dist",
    assetsInlineLimit: SINGLE ? 100_000_000 : 4096,
  },
});
