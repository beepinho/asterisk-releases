import { useEffect, useState } from "react";
import { t } from "@/i18n";

// Windows: Semicolon draws its own minimize / maximize / close buttons
// (instead of the black system bar), and the top edge drags the window.
// The symbols are drawn like Windows 11's own: thin 1px lines, all the same size.
const Glyph = ({ kind }: { kind: "min" | "max" | "restore" | "close" }) => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1" shapeRendering="crispEdges">
    {kind === "min" && <path d="M0 5.5h10" />}
    {kind === "max" && <rect x="0.5" y="0.5" width="9" height="9" rx="1" />}
    {kind === "restore" && (
      <>
        <rect x="0.5" y="2.5" width="7" height="7" rx="1" />
        <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
      </>
    )}
    {kind === "close" && <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" shapeRendering="geometricPrecision" />}
  </svg>
);

export function WindowControls() {
  const [max, setMax] = useState(false);

  useEffect(() => {
    let off: (() => void) | undefined;
    (async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const w = getCurrentWindow();
      setMax(await w.isMaximized());
      off = await w.onResized(async () => setMax(await w.isMaximized()));
    })().catch(() => {});
    return () => off?.();
  }, []);

  const win = async () => (await import("@tauri-apps/api/window")).getCurrentWindow();

  return (
    <>
      <div className="win-drag" data-tauri-drag-region onDoubleClick={async () => (await win()).toggleMaximize()} />
      <div className="win-controls">
        <button onClick={async () => (await win()).minimize()} aria-label={t("Minimize")} title={t("Minimize")}>
          <Glyph kind="min" />
        </button>
        <button onClick={async () => (await win()).toggleMaximize()} aria-label={max ? t("Restore") : t("Maximize")} title={max ? t("Restore") : t("Maximize")}>
          <Glyph kind={max ? "restore" : "max"} />
        </button>
        <button className="close" onClick={async () => (await win()).close()} aria-label={t("Close")} title={t("Close")}>
          <Glyph kind="close" />
        </button>
      </div>
    </>
  );
}
