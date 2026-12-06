import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileDown, Printer, X } from "lucide-react";
import { t } from "@/i18n";
import { isDesktopApp, saveBlobFile } from "@/system";
import { isMasterPassword, useVault, type Entry } from "@/vault";
import { Button, Modal, toast, useConfirm } from "~/components/ui";
import { buildSheetPdf } from "@/sheet-pdf";

// Emergency sheet: every account and password on paper, for the day no screen works.
// It asks for the master password again, shows everything as a plain page, and prints it.


type Line = { label: string; value: string; secret: boolean };
function linesOf(e: Entry): Line[] {
  const out: Line[] = [];
  for (const f of e.fields) {
    if (!f.value) continue;
    if (f.kind === "totp") {
      // on paper, the setup key is what lets you set the codes up again
      out.push({ label: t("2FA setup key"), value: f.value.trim(), secret: true });
    } else out.push({ label: f.label, value: f.value, secret: f.secret });
  }
  if (e.notes.trim()) out.push({ label: t("Notes"), value: e.notes.trim(), secret: false });
  return out;
}

const today = () => {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

async function printNow() {
  if (isDesktopApp) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("print_window");
      return;
    } catch {
      // fall through to the browser's own print
    }
  }
  window.print();
}

export function EmergencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => { if (!open) { setPw(""); setErr(""); setBusy(false); setShown(false); } }, [open]);

  const check = async () => {
    if (!pw || busy) return;
    setBusy(true); setErr("");
    if (await isMasterPassword(pw)) setShown(true);
    else setErr(t("Wrong master password."));
    setPw(""); setBusy(false);
  };

  if (open && shown) return <Paper onClose={onClose} />;
  return (
    <Modal open={open} title={t("Emergency sheet")} onClose={onClose}>
      <p className="helper" style={{ margin: 0 }}>
        {t("This shows every account and password as one page you can print, for the day no screen works. Enter your master password to continue.")}
      </p>
      <form onSubmit={(e) => { e.preventDefault(); check(); }}>
        <div className="pw-field" style={{ marginTop: 12 }}>
          <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t("Master password")} autoComplete="off" spellCheck={false} />
        </div>
      </form>
      {err && <div className="lock-error">{err}</div>}
      <Button block icon={Printer} disabled={busy || !pw} onClick={check}>{busy ? t("Checking…") : t("Show the sheet")}</Button>
    </Modal>
  );
}

// One account on the sheet
function Account({ e }: { e: Entry }) {
  const lines = linesOf(e);
  return (
    <section>
      <h2>{e.name}</h2>
      {lines.length ? (
        <table>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}><th>{l.label}</th><td className={l.secret ? "m" : ""}>{l.value}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="paper-none" style={{ margin: 0 }}>{t("Nothing saved for this account")}</p>
      )}
    </section>
  );
}

// How much of an A4 page the accounts may fill (the rest is margin, and some slack so a
// printer that adds margins of its own never pushes a sliver onto an extra page)
const PAGE_BUDGET_MM = 252;
const mmToPx = () => {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;width:100mm;height:0";
  document.body.appendChild(probe);
  const px = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return px || 3.78;
};

function Paper({ onClose }: { onClose: () => void }) {
  const confirm = useConfirm();
  const all = useVault((s) => s.entries);
  const entries = useMemo(() => [...all].sort((a, b) => a.name.localeCompare(b.name)), [all]);

  useEffect(() => {
    document.documentElement.classList.add("paper-open");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { document.documentElement.classList.remove("paper-open"); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  // The sheet is cut into real A4 pages here, so the screen shows exactly what prints:
  // every account is measured once (in a hidden copy) and pages are filled up to the budget.
  // An account never straddles two pages.
  const measure = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([]);
  useLayoutEffect(() => {
    const box = measure.current;
    if (!box) return;
    const budget = PAGE_BUDGET_MM * mmToPx();
    const head = (box.querySelector(".paper-head") as HTMLElement | null)?.offsetHeight ?? 0;
    const heights = Array.from(box.querySelectorAll("section")).map((el) => (el as HTMLElement).offsetHeight);
    const out: number[][] = [[]];
    let used = head;
    heights.forEach((h, i) => {
      if (used + h > budget && out[out.length - 1].length) { out.push([]); used = 0; }
      out[out.length - 1].push(i);
      used += h;
    });
    setPages(out);
  }, [entries]);

  const savePdf = async () => {
    try {
      const bytes = await buildSheetPdf(entries.map((e) => ({ name: e.name, lines: linesOf(e) })), today());
      const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
      if (await saveBlobFile(`${t("Asterisk emergency sheet")}.pdf`, blob)) toast(t("PDF saved. Print it, then delete it."));
    } catch { toast(t("Couldn't save the PDF")); }
  };

  const headBlock = (
    <div className="paper-head">
      <h1>{t("Asterisk emergency sheet")}</h1>
      <p className="paper-note">{t("Printed on {date}. Keep this paper locked away. Anyone who reads it can sign in to these accounts.", { date: today() })}</p>
      {entries.length === 0 && <p className="paper-note">{t("There are no accounts yet.")}</p>}
    </div>
  );

  return createPortal(
    <div className="paper-root">
      <div className="paper-bar" data-tauri-drag-region>
        <b>{t("Emergency sheet")}</b>
        <span className="grow" />
        <Button size="sm" kind="plain" icon={FileDown} onClick={() => confirm.ask(t("Save as PDF?"), t("Save"), savePdf, t("The PDF is not encrypted: anyone who opens it can read every password. Print it, then delete it and empty the bin."))}>{t("Save as PDF")}</Button>
        <Button size="sm" icon={Printer} onClick={printNow}>{t("Print")}</Button>
        <button className="ghost-btn" onClick={onClose} aria-label={t("Close")} title={t("Close")}><X size={19} strokeWidth={2.4} /></button>
      </div>
      <div className="paper-scroll">
        {/* hidden copy, only for measuring */}
        <div className="paper paper-measure" ref={measure} aria-hidden>
          {headBlock}
          {entries.map((e) => <Account key={e.id} e={e} />)}
        </div>
        {pages.map((idx, n) => (
          <div className="paper" key={n}>
            {n === 0 && headBlock}
            {idx.map((i) => <Account key={entries[i].id} e={entries[i]} />)}
            <div className="paper-foot">{t("Page {n} of {total}", { n: n + 1, total: pages.length })}</div>
          </div>
        ))}
      </div>
      {confirm.node}
    </div>,
    document.body,
  );
}
