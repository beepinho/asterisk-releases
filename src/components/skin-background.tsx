import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { dialBox, paintDial, paintGold, paintRainbow, paintSpace, paintTwinkle, Rain, type SkinId } from "@/skins";

// The painted background of a special theme, behind everything else in the window.
// `moving` is the "Moving glow" switch: off, the picture stands still. (The lock screen moves too.)
// It also stands still while the window is hidden, so it costs nothing in the background.

// Older Macs (Catalina): the backgrounds move too, but the work is kept light there
// (no glow around the falling bits, and fewer steps a second).
const LEGACY = typeof document !== "undefined" && document.documentElement.classList.contains("legacy");

// Sharp on good screens without painting more pixels than is useful
const ratio = () => Math.min(2, window.devicePixelRatio || 1);
function fit(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const r = ratio();
  c.width = Math.round(w * r); c.height = Math.round(h * r);
  c.style.width = `${w}px`; c.style.height = `${h}px`;
  const x = c.getContext("2d");
  x?.setTransform(r, 0, 0, r, 0, 0);
  return x;
}


// A blurry picture can be painted at half size and stretched: nobody can tell, and it is light work
function soft(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  c.width = Math.round(w / 2); c.height = Math.round(h / 2);
  c.style.width = `${w}px`; c.style.height = `${h}px`;
  const x = c.getContext("2d");
  x?.setTransform(0.5, 0, 0, 0.5, 0, 0);
  return x;
}

// Every movement takes its place from the clock, not from when the background appeared, so
// it carries on where it was when the window starts afresh after locking. (7,225,680 s is a
// whole number of rounds for each of them.)
const clock = () => `-${((Date.now() / 1000) % 7225680).toFixed(2)}s`;

// arriving: after a fresh start the picture of the old background is still showing, and this
// one fades in over it
export function SkinBackground({ skin, moving: wanted, light = false, arriving = false }: { skin: SkinId; moving: boolean; light?: boolean; arriving?: boolean }) {
  const moving = wanted;
  const [t] = useState(clock);
  const base = useRef<HTMLCanvasElement>(null);
  const extraA = useRef<HTMLCanvasElement>(null);
  const extraB = useRef<HTMLCanvasElement>(null);
  const rain = useRef<Rain | null>(null);
  const live = useRef(moving);
  live.current = moving;

  // paint (again when the window changes size). Before the first picture is shown, so the
  // window never shows an empty background first.
  useLayoutEffect(() => {
    let timer: number | undefined;
    const paint = () => {
      const W = window.innerWidth, H = window.innerHeight;
      if (!base.current || W < 50 || H < 50) return;
      try {
        // (the rainbow is soft clouds, twice the window wide so it can slide: no need for a sharp canvas)
        const x = skin === "rainbow" ? soft(base.current, W * 2, H) : fit(base.current, W, H);
        if (!x) return;
        rain.current = null;
        if (skin === "rainbow") paintRainbow(x, W, H, light);
        else if (skin === "hacker") rain.current = new Rain(x, W, H, LEGACY);
        else if (skin === "space") {
          paintSpace(x, W, H);
          for (const [ref, which] of [[extraA, 0], [extraB, 1]] as const) {
            const tx = ref.current && fit(ref.current, W, H);
            if (tx) paintTwinkle(tx, W, H, which);
          }
        } else {
          paintGold(x, W, H);
          const box = dialBox(W, H);
          if (extraA.current) {
            const dx = fit(extraA.current, box.size, box.size);
            extraA.current.style.left = `${box.left}px`; extraA.current.style.top = `${box.top}px`;
            if (dx) paintDial(dx, box.size);
          }
        }
      } catch {
        // a background that can't be painted is just a plain dark one
      }
    };
    // While the window changes size (dragging its edge, or the full-window button), the
    // picture that is there is stretched to the new size at once, so the window never shows
    // an empty strip or a picture that is too small or too big. A sharp picture is painted
    // again a moment after the size stops changing.
    const stretch = () => {
      const W = window.innerWidth, H = window.innerHeight;
      if (W < 50 || H < 50) return;
      const size = (c: HTMLCanvasElement | null, w: number, h: number) => { if (c) { c.style.width = `${w}px`; c.style.height = `${h}px`; } };
      size(base.current, skin === "rainbow" ? W * 2 : W, H);
      if (skin === "space") { size(extraA.current, W, H); size(extraB.current, W, H); }
      if (skin === "gold" && extraA.current) {
        const box = dialBox(W, H);
        size(extraA.current, box.size, box.size);
        extraA.current.style.left = `${box.left}px`; extraA.current.style.top = `${box.top}px`;
      }
    };
    paint();
    const onResize = () => { stretch(); window.clearTimeout(timer); timer = window.setTimeout(paint, 120); };
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); window.clearTimeout(timer); rain.current = null; };
  }, [skin, light]);

  // the falling bits are the only part drawn step by step; the rest moves with plain CSS
  useEffect(() => {
    if (skin !== "hacker" || !moving) return;
    let frame = 0, last = 0;
    const STEP = 1000 / (LEGACY ? 12 : 16); // 16 steps a second is plenty for rain, and easy on the computer
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (document.hidden || !live.current || now - last < STEP) return;
      last = now;
      try { rain.current?.tick(); } catch {}
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [skin, moving]);

  return (
    <div className={`skin skin-${skin} ${moving ? "live" : ""} ${light ? "skin-light" : ""} ${arriving ? "arriving" : ""}`} style={{ ["--skin-t" as string]: t } as CSSProperties} aria-hidden>
      <canvas ref={base} className="skin-base" />
      {skin === "space" && <><canvas ref={extraA} className="skin-twinkle a" /><canvas ref={extraB} className="skin-twinkle b" /><i className="skin-meteor a" /><i className="skin-meteor b" /></>}
      {skin === "gold" && <><i className="skin-glow" /><canvas ref={extraA} className="skin-dial" /><i className="skin-shine" /></>}
    </div>
  );
}
