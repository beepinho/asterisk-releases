// Special themes: Hacker, Deep space, Gold vault and Rainbow. Each one is a painted background plus
// its own colours; the cards, buttons and logo pick those up (see "Special themes" in
// pages.css). They are always dark, except Rainbow, which also has a light look. Everything is drawn here, on the computer: no pictures
// are downloaded and nothing is bundled.
//
// The background can move (falling bits, twinkling stars, a slowly turning dial, drifting colours). That
// follows the "Moving glow" switch, like the normal glow does.

export type SkinId = "hacker" | "space" | "gold" | "rainbow";
export type Skin = {
  id: SkinId;
  name: string; // English; translated where it is shown
  colors: [string, string];
  gradient: string;
  text: string; // the accent colour used for icons and links
  bg: string;
  onAccent: string; // text on the coloured buttons
  // Only Rainbow: it also has a light look, and follows Light / Dark / Auto like a normal theme
  light?: { text: string; bg: string };
};

// Rainbow's buttons carry all seven colours, slanted and evened out so no single one (the
// yellow) stands out. A switch is too small for seven: it shows the first three (pages.css).
export const SKINS: Skin[] = [
  { id: "hacker", name: "Hacker", colors: ["#5dffa6", "#12b862"], gradient: "linear-gradient(135deg,#7dffb8,#1fd873 55%,#0e9a52)", text: "#4dff9c", bg: "#020705", onAccent: "#01180b" },
  { id: "space", name: "Deep space", colors: ["#7fe3ff", "#c58bff"], gradient: "linear-gradient(120deg,#7fe3ff,#8ea2ff 45%,#d58bff)", text: "#a9c4ff", bg: "#03040d", onAccent: "#0a0c26" },
  { id: "gold", name: "Gold vault", colors: ["#f7df9a", "#b8862b"], gradient: "linear-gradient(135deg,#fff0b8,#e9bf5c 30%,#b07f24 62%,#f3d683)", text: "#efcf78", bg: "#070604", onAccent: "#231803" },
  { id: "rainbow", name: "Rainbow", colors: ["#B69CFF", "#FF9A9A"], gradient: "linear-gradient(105deg,#B39DFF 0%,#86C5FF 20%,#80DFBC 40%,#F3DC8C 58%,#FFBD88 74%,#FF9FAA 88%,#F4A7DA 100%)", text: "#C3ADFF", bg: "#07060b", onAccent: "#0a0a0a", light: { text: "#6B4FD8", bg: "#F6F4FA" } },
];
export const findSkin = (id: string | undefined | null): Skin | null => SKINS.find((s) => s.id === id) ?? null;

type Ctx = CanvasRenderingContext2D;

// The same "random" numbers every time, so a background doesn't reshuffle when the window is resized
function seeded(seed: number) {
  let s = seed;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const G = () => (R() + R() + R() + R() - 2) / 2; // bunched around zero
  return { R, G };
}

// ---------- Deep space ----------

// Nebula, the band of small stars, the steady stars and the planet's lit edge
export function paintSpace(x: Ctx, W: number, H: number) {
  const { R, G } = seeded(11);
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#070a22"); g.addColorStop(0.5, "#03040d"); g.addColorStop(1, "#0c0620");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = "screen";
  const cols = ["70,90,255", "190,70,230", "40,190,220", "255,110,170"];
  for (let i = 0; i < 46; i++) {
    const t = R();
    const px = W * (0.02 + t) + G() * 120, py = H * (0.98 - t * 0.95) + G() * 110, r = 120 + R() * 260;
    const n = x.createRadialGradient(px, py, 0, px, py, r);
    n.addColorStop(0, `rgba(${cols[(R() * cols.length) | 0]},${(0.035 + R() * 0.06).toFixed(3)})`);
    n.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = n; x.fillRect(px - r, py - r, 2 * r, 2 * r);
  }
  const dust = Math.round(2600 * Math.min(2.2, (W * H) / (1240 * 800)));
  for (let i = 0; i < dust; i++) {
    const t = R();
    const px = W * t + G() * 150, py = H * (1 - t * 0.97) + G() * 130, big = R() >= 0.85;
    x.fillStyle = `rgba(${(205 + R() * 50) | 0},${(215 + R() * 40) | 0},255,${0.1 + R() * 0.5})`;
    x.fillRect(px, py, big ? 1.2 : 0.7, big ? 1.2 : 0.7);
  }
  for (let i = 0; i < 300; i++) {
    x.fillStyle = `rgba(${(225 + R() * 30) | 0},${(228 + R() * 27) | 0},255,${0.3 + R() * 0.6})`;
    x.beginPath(); x.arc(R() * W, R() * H, 0.4 + R() * 0.8, 0, 7); x.fill();
  }
  x.globalCompositeOperation = "source-over";
  // the planet: a dark disc rising from the bottom-right corner, lit along its edge
  const cx = W * 0.9, cy = H * 1.34, pr = H * 0.74;
  const pg = x.createRadialGradient(cx - pr * 0.3, cy - pr * 0.75, pr * 0.1, cx, cy, pr);
  pg.addColorStop(0, "#1b1f52"); pg.addColorStop(0.5, "#0a0b25"); pg.addColorStop(1, "#04040e");
  x.save();
  x.shadowColor = "rgba(130,170,255,.9)"; x.shadowBlur = 70; x.fillStyle = pg;
  x.beginPath(); x.arc(cx, cy, pr, 0, 7); x.fill();
  x.restore();
  const rim = x.createLinearGradient(cx - pr, cy - pr, cx + pr * 0.2, cy - pr * 0.4);
  rim.addColorStop(0, "rgba(127,227,255,0)"); rim.addColorStop(0.45, "rgba(160,220,255,.95)");
  rim.addColorStop(0.8, "rgba(213,139,255,.75)"); rim.addColorStop(1, "rgba(213,139,255,0)");
  x.save();
  x.strokeStyle = rim; x.lineWidth = 2.2; x.shadowColor = "rgba(150,200,255,1)"; x.shadowBlur = 22;
  x.beginPath(); x.arc(cx, cy, pr, Math.PI * 1.08, Math.PI * 1.72); x.stroke();
  x.restore();
}

// The stars that twinkle, in two groups so they don't all pulse together (which: 0 or 1)
export function paintTwinkle(x: Ctx, W: number, H: number, which: number) {
  const { R } = seeded(which ? 97 : 53);
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `rgba(235,240,255,${0.55 + R() * 0.45})`;
    x.beginPath(); x.arc(R() * W, R() * H, 0.6 + R() * 0.9, 0, 7); x.fill();
  }
  // a few bright ones with a cross of light
  for (let i = 0; i < 5; i++) {
    const px = R() * W, py = R() * H * 0.9, L = 10 + R() * 16;
    const n = x.createRadialGradient(px, py, 0, px, py, L);
    n.addColorStop(0, "rgba(255,255,255,1)"); n.addColorStop(0.18, "rgba(200,215,255,.5)"); n.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = n; x.fillRect(px - L, py - L, 2 * L, 2 * L);
    x.strokeStyle = "rgba(220,230,255,.55)"; x.lineWidth = 0.6;
    x.beginPath(); x.moveTo(px - L * 1.5, py); x.lineTo(px + L * 1.5, py); x.moveTo(px, py - L * 1.5); x.lineTo(px, py + L * 1.5); x.stroke();
  }
}

// ---------- Rainbow ----------

// Soft clouds of the seven colours in a row, on near-black. The picture is two windows wide
// and its second half repeats the first, so it can slide sideways for ever without a seam.
export const RAINBOW = ["182,156,255", "124,200,255", "126,226,176", "255,229,138", "255,190,122", "255,154,154", "247,168,216"];
export function paintRainbow(x: Ctx, W: number, H: number, light = false) {
  const { R } = seeded(5);
  x.fillStyle = light ? "#F6F4FA" : "#07060b"; x.fillRect(0, 0, W * 2, H);
  // on dark the colours add up to light; on white they are simply laid on as pastel clouds
  x.globalCompositeOperation = light ? "source-over" : "screen";
  const clouds: [number, number, number, string, number][] = [];
  for (let i = 0; i < RAINBOW.length; i++) {
    // two clouds per colour: one high, one low, so the bands weave a little
    const cx = ((i + 0.5) / RAINBOW.length) * W;
    clouds.push([cx + (R() - 0.5) * W * 0.05, H * (0.14 + R() * 0.22), W * (0.2 + R() * 0.07), RAINBOW[i], 0.62]);
    clouds.push([cx + W * 0.07 + (R() - 0.5) * W * 0.05, H * (0.66 + R() * 0.26), W * (0.21 + R() * 0.08), RAINBOW[i], 0.55]);
  }
  for (const [cx, cy, r, col, a] of clouds) {
    for (const shift of [-W, 0, W, 2 * W]) { // the copies that make the two halves match
      const px = cx + shift;
      if (px + r < 0 || px - r > W * 2) continue;
      const g = x.createRadialGradient(px, cy, 0, px, cy, r);
      g.addColorStop(0, `rgba(${col},${light ? a * 0.95 : a})`); g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g; x.fillRect(px - r, cy - r, 2 * r, 2 * r);
    }
  }
  x.globalCompositeOperation = "source-over";
}

// ---------- Gold vault ----------

// Where the dial sits and how big it is, for a window of this size
export function dialBox(W: number, H: number) {
  const scale = Math.max(0.7, Math.min(1.5, Math.min(W / 1240, H / 800)));
  const size = Math.round(760 * scale);
  return { size, left: Math.round(W * 0.8 - size / 2), top: Math.round(H * 0.3 - size / 2) };
}

// Brushed black, a warm glow behind the dial and bands of fine gold lines
export function paintGold(x: Ctx, W: number, H: number) {
  const { R } = seeded(11);
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0e0b06"); g.addColorStop(0.5, "#060504"); g.addColorStop(1, "#100c05");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 1.5) { x.fillStyle = `rgba(255,220,150,${R() * 0.022})`; x.fillRect(0, y, W, 0.6); }
  const gl = x.createRadialGradient(W * 0.8, H * 0.3, 0, W * 0.8, H * 0.3, W * 0.5);
  gl.addColorStop(0, "rgba(226,170,60,.16)"); gl.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = gl; x.fillRect(0, 0, W, H);
  x.lineWidth = 0.6;
  for (let k = 0; k < 54; k++) {
    x.strokeStyle = `rgba(236,196,96,${0.035 + 0.06 * Math.sin(k * 0.4) ** 2})`;
    x.beginPath();
    for (let px = 0; px <= W; px += 3) {
      const y = H * 0.86 + Math.sin(px / 190 + k * 0.115) * (H * 0.2) * Math.cos(k * 0.058) + Math.sin(px / 53 + k * 0.26) * 11;
      if (px) x.lineTo(px, y); else x.moveTo(px, y);
    }
    x.stroke();
  }
  const v = x.createRadialGradient(W * 0.55, H * 0.5, H * 0.4, W * 0.55, H * 0.5, W * 0.8);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.6)");
  x.fillStyle = v; x.fillRect(0, 0, W, H);
}

// The safe dial: woven rosettes, rings and tick marks, on a square of the given size
export function paintDial(x: Ctx, size: number) {
  x.clearRect(0, 0, size, size);
  const c = size / 2, k = size / 760;
  const ring = (r: number, a: number, w = 0.7) => { x.strokeStyle = `rgba(240,205,110,${a})`; x.lineWidth = w; x.beginPath(); x.arc(c, c, r * k, 0, 7); x.stroke(); };
  const rosette = (r0: number, amp: number, f: number, n: number, a: number) => {
    x.lineWidth = 0.55; x.strokeStyle = `rgba(240,205,110,${a})`;
    for (let i = 0; i < n; i++) {
      x.beginPath();
      for (let t = 0; t <= 6.2832 + 0.03; t += 0.012) {
        const r = (r0 + amp * Math.sin(f * t + i * (6.2832 / n))) * k;
        const px = c + r * Math.cos(t), py = c + r * Math.sin(t);
        if (t) x.lineTo(px, py); else x.moveTo(px, py);
      }
      x.stroke();
    }
  };
  rosette(250, 46, 14, 30, 0.13); rosette(150, 30, 10, 24, 0.15); rosette(72, 20, 8, 18, 0.17);
  ring(310, 0.34, 1.2); ring(318, 0.14); ring(196, 0.24); ring(104, 0.26); ring(40, 0.4, 1.2);
  for (let i = 0; i < 120; i++) {
    const t = (i / 120) * 6.2832, big = i % 10 === 0, mid = i % 5 === 0;
    const r1 = 326 * k, r2 = (326 + (big ? 20 : mid ? 13 : 7)) * k;
    x.strokeStyle = `rgba(244,214,128,${big ? 0.6 : mid ? 0.38 : 0.22})`; x.lineWidth = big ? 1.4 : 0.8;
    x.beginPath(); x.moveTo(c + r1 * Math.cos(t), c + r1 * Math.sin(t)); x.lineTo(c + r2 * Math.cos(t), c + r2 * Math.sin(t)); x.stroke();
  }
  ring(352, 0.3, 1);
}

// ---------- Hacker ----------

// Falling 0s and 1s in three depths. Each step fades the picture a little and draws only the
// newest character of every column, so the trails come by themselves and a step costs a few
// hundred characters however big the window is.
type Drop = { x: number; y: number; speed: number; last: number };
type Layer = { size: number; step: number; alpha: number; glow: number; drops: Drop[] };
const MONO = 'Consolas, "SF Mono", Menlo, "DejaVu Sans Mono", monospace';

export class Rain {
  private layers: Layer[] = [];
  private rnd = seeded(7).R;
  constructor(private x: Ctx, private W: number, private H: number, private plain = false) {
    const R = this.rnd;
    x.fillStyle = "#020705"; x.fillRect(0, 0, W, H);
    for (const [size, alpha, glow, every] of [[10, 0.42, 0, 1], [13, 0.72, 0, 1], [18, 1, 12, 4]] as const) {
      const step = Math.round(size * 1.28);
      const drops: Drop[] = [];
      for (let cx = (R() * step) | 0; cx < W; cx += step * (every === 1 ? 1 : 2 + ((R() * every) | 0))) {
        // the nearest layer falls fastest
        drops.push({ x: cx, y: -R() * (H / step) * 1.6, speed: (0.22 + R() * 0.3) * (size / 13), last: -1 });
      }
      this.layers.push({ size, step, alpha, glow, drops });
    }
    for (let i = 0; i < 260; i++) this.tick(); // start mid-shower, not from an empty screen
  }

  tick() {
    const { x, W, H } = this;
    const R = this.rnd;
    x.shadowBlur = 0;
    x.fillStyle = "rgba(2,7,5,0.055)";
    x.fillRect(0, 0, W, H);
    x.textBaseline = "top";
    for (const L of this.layers) {
      x.font = `${L.size >= 18 ? "600 " : ""}${L.size}px ${MONO}`;
      const rows = H / L.step;
      for (const d of L.drops) {
        d.y += d.speed;
        const row = Math.floor(d.y);
        if (row === d.last) continue;
        // the character that was the bright head turns into an ordinary green one
        if (d.last >= 0) {
          x.shadowBlur = 0;
          x.fillStyle = "#020705"; x.fillRect(d.x - 1, d.last * L.step, L.size, L.step);
          x.fillStyle = `rgba(46,235,128,${L.alpha})`;
          x.fillText(R() < 0.5 ? "0" : "1", d.x, d.last * L.step);
        }
        d.last = row;
        if (row >= 0 && row <= rows) {
          if (!this.plain) { x.shadowColor = "#5dffa6"; x.shadowBlur = L.glow ? L.glow + 6 : 4; }
          x.fillStyle = `rgba(215,255,232,${Math.min(1, L.alpha + 0.25)})`;
          x.fillText(R() < 0.5 ? "0" : "1", d.x, row * L.step);
        }
        if (row > rows + 4 + R() * 30) { d.y = -R() * 26; d.last = -1; }
      }
    }
    x.shadowBlur = 0;
  }
}

// ---------- small previews for Settings ----------

const previews: Partial<Record<SkinId, string>> = {};
export function skinPreview(id: SkinId): string {
  if (previews[id]) return previews[id]!;
  try {
    const W = 620, H = 400, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    if (!x) return "";
    if (id === "hacker") new Rain(x, W, H);
    else if (id === "space") { paintSpace(x, W, H); paintTwinkle(x, W, H, 0); }
    else if (id === "rainbow") paintRainbow(x, W / 2, H);
    else {
      paintGold(x, W, H);
      const d = document.createElement("canvas"), box = dialBox(W, H);
      d.width = d.height = box.size;
      const dx = d.getContext("2d");
      if (dx) { paintDial(dx, box.size); x.drawImage(d, box.left, box.top); }
    }
    // the tile is wide and low: cut out the liveliest part
    const out = document.createElement("canvas");
    out.width = 440; out.height = 160;
    const [sx, sy] = id === "hacker" ? [90, 60] : id === "space" ? [180, 232] : id === "rainbow" ? [40, 20] : [200, 20];
    out.getContext("2d")?.drawImage(c, sx, sy, 440, 160, 0, 0, 440, 160);
    previews[id] = out.toDataURL("image/jpeg", 0.82);
  } catch {
    previews[id] = "";
  }
  return previews[id]!;
}
