// Older Macs (macOS 10.15 Catalina) show the app with an older Safari engine.
// These small helpers fill in what it's missing, so Semicolon looks and works the same there.

// 1. Listening for light/dark mode changes (Safari 13 only knows the older addListener)
// (Safari 13 doesn't expose window.MediaQueryList, so patch the real object's prototype)
const mqlProto =
  typeof window !== "undefined" && window.matchMedia ? Object.getPrototypeOf(window.matchMedia("(min-width: 0px)")) : null;
if (mqlProto && typeof mqlProto.addEventListener !== "function") {
  try {
    Object.defineProperty(mqlProto, "addEventListener", {
      configurable: true,
      writable: true,
      value(_type: string, fn: any) {
        this.addListener(fn);
      },
    });
    Object.defineProperty(mqlProto, "removeEventListener", {
      configurable: true,
      writable: true,
      value(_type: string, fn: any) {
        this.removeListener(fn);
      },
    });
  } catch {}
}

// 2. Watching an element's size (Safari 13.0): fall back to window resizes
if (typeof window !== "undefined" && !(window as any).ResizeObserver) {
  (window as any).ResizeObserver = class {
    private fn: () => void;
    constructor(cb: () => void) {
      this.fn = () => cb();
    }
    observe() {
      window.addEventListener("resize", this.fn);
      setTimeout(this.fn, 50);
    }
    unobserve() {}
    disconnect() {
      window.removeEventListener("resize", this.fn);
    }
  };
}

// 2b. Reading a chosen file (Safari 13 has no file.arrayBuffer() / file.text()).
// Without this, adding a document or restoring a backup fails on macOS Catalina.
if (typeof Blob !== "undefined") {
  const read = (blob: Blob, how: "readAsArrayBuffer" | "readAsText") =>
    new Promise<any>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r[how](blob);
    });
  const proto = Blob.prototype as any;
  if (typeof proto.arrayBuffer !== "function") proto.arrayBuffer = function (this: Blob) { return read(this, "readAsArrayBuffer"); };
  if (typeof proto.text !== "function") proto.text = function (this: Blob) { return read(this, "readAsText"); };
}

// 3. Spacing between items in a row or column (flexbox "gap", Safari 14.1+).
// Where it's missing, the same space is added as margins, so the layout matches.
function flexGapWorks() {
  const box = document.createElement("div");
  box.style.cssText = "display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
  box.appendChild(document.createElement("div"));
  box.appendChild(document.createElement("div"));
  document.body.appendChild(box);
  const ok = box.scrollHeight === 1;
  box.remove();
  return ok;
}

function startGapShim(test: boolean) {
  // Marks the older engine, for a few look-alike fallbacks in the CSS (see "older Macs" in styles.css)
  document.documentElement.classList.add("legacy");
  // Low-priority rules, added first, so the app's own margins (like "push to the right") still win
  // Low-priority rules, added first, so the app's own "push to the side" margins still win
  const style = document.createElement("style");
  style.textContent =
    // (each item carries its own spacing value, so a row inside a column doesn't mix them up)
    // Marked with data- attributes (not classes): the app rewrites class names when something
    // is selected, which would wipe these marks and make items jump.
    "[data-gl]{margin-left:var(--sl)}[data-gr]{margin-right:var(--sr)}[data-gt]{margin-top:var(--st)!important}" +
    "[data-gw]{margin-right:var(--sx);margin-bottom:var(--sy)}[data-gwc]{margin-bottom:calc(var(--gy)*-1)}";
  document.head.insertBefore(style, document.head.firstChild);
  if (test) {
    const off = document.createElement("style");
    off.textContent = "[data-gs]{column-gap:0!important;row-gap:0!important}";
    document.head.appendChild(off);
  }

  const inFlow = (el: Element) => {
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.position !== "absolute" && cs.position !== "fixed";
  };

  const apply = () => {
    const marks = ["data-gl", "data-gr", "data-gt", "data-gw", "data-gwc", "data-gs"];
    document.querySelectorAll(marks.map((m) => `[${m}]`).join(",")).forEach((el) => marks.forEach((m) => el.removeAttribute(m)));
    document.querySelectorAll<HTMLElement>("body *").forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.display !== "flex" && cs.display !== "inline-flex") return;
      // (test mode: native gap is switched off, so remember the values first seen)
      if (test && !el.dataset.g) el.dataset.g = `${cs.columnGap},${cs.rowGap}`;
      const [c0, r0] = test ? el.dataset.g!.split(",") : [cs.columnGap, cs.rowGap];
      const cg = parseFloat(c0) || 0;
      const rg = parseFloat(r0) || 0;
      if (!cg && !rg) return;
      el.setAttribute("data-gs", "");
      el.style.setProperty("--gx", `${cg}px`);
      el.style.setProperty("--gy", `${rg}px`);
      const kids = Array.from(el.childNodes).filter((n) =>
        n.nodeType === 1 ? inFlow(n as Element) : n.nodeType === 3 && n.textContent!.trim() !== "",
      );
      if (cs.flexWrap !== "nowrap") {
        el.setAttribute("data-gwc", "");
        kids.forEach((n) => {
          if (n.nodeType !== 1) return;
          const k = n as HTMLElement;
          k.setAttribute("data-gw", "");
          k.style.setProperty("--sx", `${cg}px`);
          k.style.setProperty("--sy", `${rg}px`);
        });
        return;
      }
      const column = cs.flexDirection.indexOf("column") === 0;
      kids.forEach((n, i) => {
        if (i === 0) return;
        if (n.nodeType === 1) {
          const k = n as HTMLElement;
          k.setAttribute(column ? "data-gt" : "data-gl", "");
          k.style.setProperty(column ? "--st" : "--sl", `${column ? rg : cg}px`);
        } else if (!column && kids[i - 1].nodeType === 1) {
          const k = kids[i - 1] as HTMLElement;
          k.setAttribute("data-gr", "");
          k.style.setProperty("--sr", `${cg}px`);
        }
      });
    });
  };
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      apply();
    });
  };
  // Re-check when items appear or their class changes (e.g. something becomes selected)
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", later);
  later();
}

if (typeof document !== "undefined") {
  const go = () => {
    const test = !!(window as any).__forceGapShim;
    if (test || !flexGapWorks()) startGapShim(test);
  };
  if (document.body) go();
  else document.addEventListener("DOMContentLoaded", go);
}

export {};
