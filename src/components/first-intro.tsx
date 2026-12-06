import { useLayoutEffect, useRef, type RefObject } from "react";

// The intro when Asterisk is opened: the logo spins in, the ASTERISK text slides in under it,
// then the logo glides into its place on the lock card ("Create your vault" or "Welcome back").
// It plays once per launch (not when the lock screen comes back after locking), and a click or
// a key skips it.

let played = false;

export function shouldPlayIntro() {
  if (played) return false;
  try { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false; } catch { /* old browsers */ }
  return typeof Element !== "undefined" && "animate" in Element.prototype;
}

const SPIN_MS = 900;
const FLY_AT = 2100;
const FLY_MS = 650;
const BIG = 130; // the logo's size in the middle of the screen
const LIFT = 50; // logo and text sit a bit above the middle

export function FirstIntro({ card, onReveal, onDone }: {
  card: RefObject<HTMLDivElement | null>;
  onReveal: () => void;
  onDone: () => void;
}) {
  const mark = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    played = true;
    const m = mark.current, w = word.current, g = glow.current, c = card.current;
    if (!m || !w || !g || !c) { onReveal(); onDone(); return; }
    const timers: number[] = [];
    let over = false;

    const finish = () => {
      if (over) return;
      over = true;
      timers.forEach(clearTimeout);
      onReveal();
      onDone();
    };

    m.animate(
      [
        { transform: "rotate(-220deg) scale(.15)", opacity: 0, filter: "blur(8px)" },
        { transform: "rotate(12deg) scale(1.06)", opacity: 1, filter: "blur(0)", offset: 0.8 },
        { transform: "rotate(0) scale(1)", opacity: 1, filter: "blur(0)" },
      ],
      { duration: SPIN_MS, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" },
    );
    g.animate(
      [
        { opacity: 0, transform: "scale(.4)" },
        { opacity: 1, transform: "scale(1)", offset: 0.6 },
        { opacity: 0, transform: "scale(1.3)" },
      ],
      { duration: 1500, delay: 500, easing: "ease-out", fill: "forwards" },
    );
    w.animate(
      [
        { opacity: 0, transform: "translateY(12px)", clipPath: "inset(0 100% 0 0)", filter: "blur(4px)" },
        { opacity: 1, transform: "none", clipPath: "inset(0 0 0 0)", filter: "blur(0)" },
      ],
      { duration: 700, delay: 650, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" },
    );

    timers.push(window.setTimeout(() => {
      if (over) return;
      // where the card's own logo is, measured before the card starts to move
      const spot = c.querySelector(".lock-mark")?.getBoundingClientRect();
      w.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px) scale(.96)" }], { duration: 300, easing: "ease-in", fill: "forwards" });
      if (spot) {
        const x = spot.left + spot.width / 2 - window.innerWidth / 2;
        const y = spot.top + spot.height / 2 - (window.innerHeight / 2 - LIFT);
        m.animate(
          [{ transform: "translate(0,0) scale(1)" }, { transform: `translate(${x}px,${y}px) scale(${spot.width / BIG})` }],
          { duration: FLY_MS, easing: "cubic-bezier(.65,0,.25,1)", fill: "forwards" },
        );
      }
      c.animate([{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 500, delay: 150, easing: "ease-out", fill: "backwards" });
      [...c.children].forEach((el, i) => {
        if (el.classList.contains("lock-mark")) return;
        el.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 450, delay: 300 + i * 45, easing: "ease-out", fill: "backwards" });
      });
      onReveal();
      timers.push(window.setTimeout(finish, FLY_MS + 30));
    }, FLY_AT));

    const skip = () => {
      if (over) return;
      c.getAnimations({ subtree: true }).forEach((a) => a.finish());
      finish();
    };
    window.addEventListener("pointerdown", skip, true);
    window.addEventListener("keydown", skip, true);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("pointerdown", skip, true);
      window.removeEventListener("keydown", skip, true);
    };
    // runs once, when the intro first shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="first-intro" aria-hidden>
      <div ref={glow} className="first-intro-glow" />
      <div ref={mark} className="first-intro-mark" />
      <div ref={word} className="first-intro-word"><i /></div>
    </div>
  );
}
