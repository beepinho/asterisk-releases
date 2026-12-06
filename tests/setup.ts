// The tests run Asterisk's real vault code in Node, with a pretend disk: everything the app
// would save in its folder lands in this map instead. No real vault is ever touched.
export const disk = new Map<string, string>();

const g = globalThis as any;
g.window = g;
if (typeof g.navigator === "undefined") g.navigator = { userAgent: "node", platform: "node", language: "en" };
const enc = new TextEncoder(), dec = new TextDecoder();
let callbacks = 0;
g.__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
  transformCallback: (f: unknown) => { const id = ++callbacks; g[`_${id}`] = f; return id; },
  convertFileSrc: (x: string) => x,
  invoke: async (cmd: string, args: any, opts: any) => {
    if (cmd === "plugin:fs|exists") return disk.has(args.path);
    if (cmd === "plugin:fs|read_text_file") return Array.from(enc.encode(disk.get(args.path) ?? ""));
    if (cmd === "plugin:fs|write_text_file") { disk.set(decodeURIComponent(opts.headers.path), dec.decode(args)); return null; }
    if (cmd === "plugin:fs|rename") { disk.set(args.newPath, disk.get(args.oldPath)!); disk.delete(args.oldPath); return null; }
    if (cmd === "plugin:fs|remove") { disk.delete(args.path); return null; }
    if (cmd === "usb_drives") return [];
    return null;
  },
};
