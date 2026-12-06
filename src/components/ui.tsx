import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { noteToast } from "@/fresh";
import { createPortal } from "react-dom";
import { Check, X, type LucideIcon } from "lucide-react";
import { t } from "@/i18n";
import { tint } from "@/theme";

export function Glass({
  children,
  className = "",
  style,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}) {
  return (
    <div className={`glass ${className}`} style={style} onClick={onClick}>
      {children}
    </div>
  );
}

export function Card({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <Glass className={`card ${className}`} style={style}>
      {children}
    </Glass>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="section-title">{children}</h2>;
}

export function Button({
  children,
  icon: Icon,
  kind = "primary",
  size,
  block,
  onClick,
  disabled,
  type = "button",
}: {
  children: ReactNode;
  icon?: LucideIcon;
  kind?: "primary" | "tinted" | "plain";
  size?: "sm";
  block?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={`btn btn-${kind} ${size === "sm" ? "btn-sm" : ""} ${block ? "btn-block" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {Icon && <Icon size={size === "sm" ? 16 : 18} strokeWidth={2.4} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon: Icon,
  label,
  onClick,
  badge,
  small,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  badge?: number;
  small?: boolean;
}) {
  return (
    <button className={`glass icon-btn ${small ? "small" : ""}`} onClick={onClick} aria-label={label} title={label}>
      <Icon size={small ? 16 : 19} strokeWidth={2.2} />
      {badge ? <span className="dot">{badge > 9 ? "9+" : badge}</span> : null}
    </button>
  );
}

export function GhostButton({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button
      className="ghost-btn"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
    >
      <Icon size={17} strokeWidth={2.2} />
    </button>
  );
}

// The sliding pill picker, like iOS segmented controls (with the theme gradient)
export function Segment<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { id: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (v: T) => void;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW((el.clientWidth - 8) / options.length);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [options.length]);
  const i = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div className="segment" ref={ref} role="tablist" style={style}>
      {w > 0 && <div className="thumb" style={{ width: w, transform: `translateX(${i * w}px)` }} />}
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={o.id === value}
          className={o.id === value ? "on" : ""}
          onClick={() => onChange(o.id)}
        >
          {o.icon && <o.icon size={15} strokeWidth={2.4} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={value}
      aria-label={label}
      className={`toggle ${value ? "on" : ""}`}
      onClick={() => onChange(!value)}
    >
      <span className="fill" />
      <span className="knob" />
    </button>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      className={`check ${checked ? "on" : ""}`}
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      {checked && <Check size={15} strokeWidth={3.2} />}
    </button>
  );
}

// Apple-style icon: a system color with a soft sheen and a white symbol
export function AppIcon({
  icon: Icon,
  color,
  size = 32,
  square,
}: {
  icon: LucideIcon;
  color: string;
  size?: number;
  square?: boolean;
}) {
  return (
    <span
      className="app-icon"
      style={{
        width: size,
        height: size,
        borderRadius: square ? size * 0.3 : size / 2,
        background: `linear-gradient(180deg, ${tint(color, 0.28)}, ${color})`,
      }}
    >
      <Icon size={Math.round(size * 0.52)} strokeWidth={2.4} />
    </span>
  );
}

// A sheet that opens in the middle of the window. Esc or clicking outside closes it.
export function Modal({
  open,
  title,
  onClose,
  children,
  wide,
  plain,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  plain?: boolean; // no title bar: the sheet's own content says what it is (and has its own close button)
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`glass modal ${wide ? "wide" : ""}`} role="dialog" aria-modal aria-label={title}>
        {!plain && (
          <div className="modal-head">
            <span className="side" />
            <h2>{title}</h2>
            <button className="ghost-btn" onClick={onClose} aria-label={t("Close")} title={t("Close")}>
              <X size={19} strokeWidth={2.4} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function SettingRow({
  icon: Icon,
  label,
  children,
}: {
  icon?: LucideIcon;
  label: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="setting">
      {Icon && <Icon className="lead" size={20} strokeWidth={2.1} />}
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

// A short message at the bottom of the window, like "Backup saved"
let showToastFn: ((msg: string) => void) | null = null;
export function toast(msg: string) {
  noteToast(msg);
  showToastFn?.(msg);
}

export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let out: number;
    let gone: number;
    showToastFn = (m) => {
      setMsg(m);
      setLeaving(false);
      setTurn((n) => n + 1);
      clearTimeout(out);
      clearTimeout(gone);
      // it slides away first, and only then is removed
      out = window.setTimeout(() => setLeaving(true), 2300);
      gone = window.setTimeout(() => setMsg(null), 2600);
    };
    return () => {
      showToastFn = null;
      clearTimeout(out);
      clearTimeout(gone);
    };
  }, []);
  if (!msg) return null;
  return (
    // The outer box does the centring and never moves; only the pill inside is animated,
    // straight up and down. (Centring the pill itself with a sideways shift made it land
    // a few pixels off and then jump left on older Macs.)
    <div className="toast-spot">
      <div key={turn} className={`glass toast ${leaving ? "leaving" : ""}`} role="status">
        <Check className="toast-check" size={17} strokeWidth={3} color="var(--atext)" />
        <span>{msg}</span>
      </div>
    </div>
  );
}

// Simple confirm built from the same sheet
export function useConfirm() {
  const [state, setState] = useState<{ title: string; body?: string; action: string; onYes: () => void } | null>(null);
  const ask = (title: string, action: string, onYes: () => void, body?: string) =>
    setState({ title, body, action, onYes });
  const node = (
    <Modal open={!!state} title={state?.title ?? ""} onClose={() => setState(null)}>
      {state?.body && <p className="muted" style={{ margin: 0, textAlign: "center", whiteSpace: "pre-line" }}>{state.body}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <Button kind="plain" block onClick={() => setState(null)}>
          {t("Cancel")}
        </Button>
        <button
          className="btn btn-block"
          style={{ background: "var(--danger)", color: "#fff" }}
          onClick={() => {
            state?.onYes();
            setState(null);
          }}
        >
          {state?.action}
        </button>
      </div>
    </Modal>
  );
  return { ask, node };
}

// A dropdown in the app's own style (the system one looked out of place, and white on Windows).
// Opens a small glass menu under the button (or above it, near the bottom of the window).
export function Dropdown<T extends string | number>({
  value,
  options,
  onChange,
  label,
  minWidth,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  minWidth?: number;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const current = options.find((o) => o.value === value);

  const open = () => {
    const r = btn.current!.getBoundingClientRect();
    const height = Math.min(options.length * 38 + 12, 300);
    const up = r.bottom + height + 12 > window.innerHeight && r.top > height + 12;
    const width = Math.max(r.width, minWidth ?? 0);
    setPos({ left: Math.min(r.right - width, window.innerWidth - width - 10), top: up ? r.top - height - 6 : r.bottom + 6, width, up });
  };

  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && (list.current?.contains(e.target) || btn.current?.contains(e.target))) return;
      setPos(null);
    };
    // The menu is placed once, where the button was. If the page moves under it (wheel,
    // trackpad, scroll bar, keys), it would be left hanging away from its button: close it.
    // Only scrolling inside the menu's own list keeps it open.
    const scrolled = (e: Event) => {
      if (e.target instanceof Node && list.current?.contains(e.target)) return;
      setPos(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setPos(null));
    window.addEventListener("mousedown", close, true);
    window.addEventListener("wheel", scrolled, true);
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key, true);
    // show the selected one
    list.current?.querySelector<HTMLElement>(".on")?.scrollIntoView({ block: "nearest" });
    return () => {
      window.removeEventListener("mousedown", close, true);
      window.removeEventListener("wheel", scrolled, true);
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key, true);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`dropdown-btn ${pos ? "open" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          pos ? setPos(null) : open();
        }}
        aria-haspopup="listbox"
        aria-expanded={!!pos}
        aria-label={label}
      >
        <span>{current?.label ?? ""}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 3.5l3 3 3-3" />
        </svg>
      </button>
      {pos &&
        createPortal(
          <div
            ref={list}
            className={`glass dropdown-menu ${pos.up ? "up" : ""}`}
            role="listbox"
            style={{ left: pos.left, top: pos.top, width: pos.width }}
          >
            {options.map((o) => (
              <button
                key={String(o.value)}
                role="option"
                aria-selected={o.value === value}
                className={o.value === value ? "on" : ""}
                onClick={() => {
                  onChange(o.value);
                  setPos(null);
                }}
              >
                <span>{o.label}</span>
                {o.value === value && <Check size={15} strokeWidth={2.8} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
