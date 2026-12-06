import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Copy, Eye, EyeOff, Lock, Pencil, Plus, RefreshCw, RotateCcw, Search, ShieldCheck, Star, Trash2, X, Check } from "lucide-react";
import { t } from "@/i18n";
import { takeAddRequest, takeOpenRequest, useUI } from "@/ui-state";
import { useVault, saveEntry, deleteEntry, toggleFav, makeEntry, makeField, BIN_DAYS, type Entry, type Field } from "@/vault";
import { RecentlyDeleted } from "~/components/recently-deleted";
import { searchPlatforms, findPlatform, isPublishedPlatform, type Platform } from "@/platforms";
import { useCatalog } from "@/catalog";
import { copySecret, copyPlain, clipboardClears } from "@/clip";
import { generatePassword, strength } from "@/crypto";
import { PlatformBadge, PlatformIcon } from "~/components/platform-badge";
import { fileToIcon } from "@/img";
import { parseTotp, totpCode, totpLeft } from "@/totp";
import { when } from "@/when";
import { useApp } from "@/store";
import { Button, Modal, toast, useConfirm } from "~/components/ui";

const CUSTOM_PF = findPlatform("custom")!;
// One badge for an account: a custom image if set, else the platform logo/letter.
export function EntryBadge({ entry, size = 44 }: { entry: Entry; size?: number }) {
  return <PlatformIcon platform={findPlatform(entry.platform) ?? CUSTOM_PF} size={size} image={entry.icon} />;
}

export function Vault() {
  const entries = useVault((s) => s.entries);
  const binCount = useVault((s) => s.bin.length + s.docBin.length);
  const [binOpen, setBinOpen] = useState(false);
  useCatalog(); // tiles redraw when published icons arrive
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);
  // Open the Add sheet only when the sidebar button is pressed again — not on remount
  const { addNonce } = useUI();
  useEffect(() => {
    if (takeAddRequest()) setAdding(true);
    const wanted = takeOpenRequest(); // the Security tab asked for this account
    if (wanted) setOpenId(wanted);
  }, [addNonce]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? entries.filter((e) =>
          e.name.toLowerCase().includes(q) ||
          (findPlatform(e.platform)?.name ?? "").toLowerCase().includes(q) ||
          e.fields.some((f) => !f.secret && f.value.toLowerCase().includes(q)))
      : entries;
    return [...filtered].sort((a, b) => Number(b.fav) - Number(a.fav) || a.name.localeCompare(b.name));
  }, [entries, query]);

  const open = entries.find((e) => e.id === openId) ?? null;

  return (
    <div className="page">
      <header className="page-head">
        <div className="grow">
          <div className="overline">{t("Accounts")}</div>
          <h1 className="title">{t("Your vault")}</h1>
        </div>
        {binCount > 0 && (
          <Button kind="plain" icon={Trash2} onClick={() => setBinOpen(true)}>
            {t("Recently deleted")} ({binCount})
          </Button>
        )}
      </header>
      {binOpen && <RecentlyDeleted onClose={() => setBinOpen(false)} />}

      <div className="vault-search">
        <Search size={18} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search your accounts")} spellCheck={false} />
        {query && <button onClick={() => setQuery("")} aria-label={t("Clear")}><X size={16} /></button>}
      </div>

      {entries.length === 0 ? (
        <div className="vault-empty glass">
          <PlatformBadge color="#8a8f9c" badge="+" size={56} />
          <b>{t("No accounts yet")}</b>
          <span>{t("Add your first account — search a platform and fill in what you need.")}</span>
          <Button icon={Plus} onClick={() => setAdding(true)}>{t("Add account")}</Button>
        </div>
      ) : (
        <div className="vault-grid">
          {list.map((e) => {
            const pf = findPlatform(e.platform);
            const sub = e.fields.find((f) => !f.secret && f.value)?.value ?? "";
            return (
              <button key={e.id} className="glass account-tile" onClick={() => setOpenId(e.id)}>
                <EntryBadge entry={e} />
                <div className="account-text">
                  <b>{e.name}</b>
                  <span>{sub || t("No details yet")}</span>
                </div>
                {e.fav && <Star size={15} className="account-fav" fill="currentColor" />}
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <EntryView
          entry={open}
          onClose={() => setOpenId(null)}
          onEdit={() => { setEditing(open); setOpenId(null); }}
        />
      )}

      {adding && (
        <AddFlow
          onClose={() => setAdding(false)}
          onPick={(entry) => { setAdding(false); setEditing(entry); }}
        />
      )}

      {editing && (
        <EntryEditor
          entry={editing}
          onClose={() => setEditing(null)}
          onSaved={(id) => { setEditing(null); setOpenId(id); }}
        />
      )}
    </div>
  );
}

// ---------- read-only detail ----------
function EntryView({ entry, onClose, onEdit }: { entry: Entry; onClose: () => void; onEdit: () => void }) {
  const pf = findPlatform(entry.platform);
  const confirm = useConfirm();
  const keep = useApp((a) => a.profile.keepDeleted);
  return (
    <Modal open plain title={entry.name} onClose={onClose}>
      {/* one line says it all: icon, name, favourite, close. The platform only shows when the name differs. */}
      <div className="entry-head">
        <EntryBadge entry={entry} size={52} />
        <div className="grow">
          <div className="entry-name">{entry.name}</div>
          <div className="entry-plat">
            {[
              pf && pf.id !== "custom" && pf.name.trim().toLowerCase() !== entry.name.trim().toLowerCase() ? pf.name : "",
              entry.updatedAt ? t("Changed {when}", { when: when(entry.updatedAt) }) : "",
            ].filter(Boolean).join(" · ")}
          </div>
        </div>
        <button className="ghost-btn fav-btn" onClick={() => toggleFav(entry.id)} aria-label={t("Favourite")} title={t("Favourite")}>
          <Star size={19} strokeWidth={2.2} fill={entry.fav ? "currentColor" : "none"} />
        </button>
        <button className="ghost-btn" onClick={onClose} aria-label={t("Close")} title={t("Close")}>
          <X size={19} strokeWidth={2.4} />
        </button>
      </div>

      <div className="fields">
        {entry.fields.filter((f) => f.value).map((f) => (f.kind === "totp" ? <TotpRow key={f.id} field={f} /> : <FieldRow key={f.id} field={f} />))}
        {entry.notes && (
          <div className="field-row notes">
            <div className="field-label">{t("Notes")}</div>
            <div className="field-value">{entry.notes}</div>
          </div>
        )}
      </div>

      <div className="entry-actions">
        <Button kind="plain" icon={Pencil} block onClick={onEdit}>{t("Edit")}</Button>
        <Button
          kind="plain"
          icon={Trash2}
          block
          onClick={() =>
            confirm.ask(t("Delete this account?"), t("Delete"), async () => {
              await deleteEntry(entry.id);
              toast(keep ? t("Moved to Recently deleted") : t("Account deleted"));
              onClose();
            }, keep ? t("It stays in Recently deleted for {n} days, in case you need it back.", { n: BIN_DAYS }) : t("This can't be undone."))
          }
        >
          {t("Delete")}
        </Button>
      </div>
      {confirm.node}
    </Modal>
  );
}

function FieldRow({ field }: { field: Field }) {
  const [show, setShow] = useState(false);
  // Security tab, "Show passwords only while held": the eye works like a push button
  const hold = useApp((a) => a.profile.holdToShow);
  const eye = hold
    ? {
        onPointerDown: () => setShow(true), onPointerUp: () => setShow(false), onPointerLeave: () => setShow(false), onPointerCancel: () => setShow(false),
        onKeyDown: (e: React.KeyboardEvent) => { if (e.key === " " || e.key === "Enter") setShow(true); },
        onKeyUp: () => setShow(false), onBlur: () => setShow(false),
      }
    : { onClick: () => setShow((v) => !v) };
  const copy = async () => {
    const ok = field.secret ? await copySecret(field.value) : await copyPlain(field.value);
    toast(ok ? (field.secret && clipboardClears() ? t("Copied — clears shortly") : t("Copied")) : t("Couldn't copy"));
  };
  return (
    <div className="field-row">
      <div className="field-label">{field.label}</div>
      <div className="field-line">
        <div className="field-value mono">{field.secret && !show ? "•".repeat(Math.min(12, field.value.length || 8)) : field.value}</div>
        {field.secret && (
          <button className="icon-mini" {...eye} aria-label={show ? t("Hide") : t("Show")} title={hold ? t("Hold to show") : undefined}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
        <button className="icon-mini" onClick={copy} aria-label={t("Copy")}><Copy size={16} /></button>
      </div>
      {field.secret && !!field.prev?.length && <History prev={field.prev} hold={hold} />}
    </div>
  );
}

// The passwords a field had before, folded away under it until asked for
function History({ prev, hold }: { prev: { value: string; until: number }[]; hold: boolean }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(-1);
  const copy = async (value: string) => {
    const ok = await copySecret(value);
    toast(ok ? (clipboardClears() ? t("Copied — clears shortly") : t("Copied")) : t("Couldn't copy"));
  };
  return (
    <div className="hist">
      <button className={`hist-head ${open ? "open" : ""}`} onClick={() => { setOpen((v) => !v); setShown(-1); }} aria-expanded={open}>
        <span>{t("Previous passwords")}</span>
        <ChevronDown size={14} strokeWidth={2.4} />
      </button>
      {open && prev.map((p, i) => {
        const eye = hold
          ? { onPointerDown: () => setShown(i), onPointerUp: () => setShown(-1), onPointerLeave: () => setShown(-1), onPointerCancel: () => setShown(-1), onBlur: () => setShown(-1) }
          : { onClick: () => setShown((v) => (v === i ? -1 : i)) };
        return (
          <div className="hist-line" key={i}>
            <div className="grow">
              <div className="field-value mono">{shown === i ? p.value : "•".repeat(Math.min(12, p.value.length || 8))}</div>
              <div className="hist-when">{t("Used until {when}", { when: when(p.until) })}</div>
            </div>
            <button className="icon-mini" {...eye} aria-label={shown === i ? t("Hide") : t("Show")} title={hold ? t("Hold to show") : undefined}>
              {shown === i ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button className="icon-mini" onClick={() => copy(p.value)} aria-label={t("Copy")}><Copy size={16} /></button>
          </div>
        );
      })}
    </div>
  );
}

// A 2FA field: shows the current 6-digit code and how long it is still good for
function TotpRow({ field }: { field: Field }) {
  const totp = useMemo(() => parseTotp(field.value), [field.value]);
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!totp) return;
    let live = true;
    const tick = () => { setLeft(totpLeft(totp)); totpCode(totp).then((c) => live && setCode(c)).catch(() => {}); };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => { live = false; window.clearInterval(timer); };
  }, [totp]);
  const copy = async () => toast((await copySecret(code)) ? (clipboardClears() ? t("Copied — clears shortly") : t("Copied")) : t("Couldn't copy"));
  const shown = code ? `${code.slice(0, Math.ceil(code.length / 2))} ${code.slice(Math.ceil(code.length / 2))}` : "··· ···";
  return (
    <div className="field-row">
      <div className="field-label">{field.label}</div>
      <div className="field-line">
        {totp ? (
          <>
            <div className="field-value mono totp-code">{shown}</div>
            <span className={`totp-left ${left <= 5 ? "soon" : ""}`} title={t("Seconds until a new code")}><b>{left}</b></span>
            <button className="icon-mini" onClick={copy} aria-label={t("Copy")}><Copy size={16} /></button>
          </>
        ) : (
          <div className="field-value totp-bad">{t("The setup key isn't valid. Edit the account to fix it.")}</div>
        )}
      </div>
    </div>
  );
}

// ---------- add: pick a platform ----------
function AddFlow({ onClose, onPick }: { onClose: () => void; onPick: (e: Entry) => void }) {
  const [q, setQ] = useState("");
  useCatalog(); // new published icons show up in the list as soon as they arrive
  const results = searchPlatforms(q);
  const choose = (p: Platform) => {
    const fields = p.fields.map((f) => makeField(t(f.label), !!f.secret));
    onPick(makeEntry(p.id, t(p.name), fields));
  };
  return (
    <Modal open title={t("Add account")} onClose={onClose}>
      <div className="vault-search inset">
        <Search size={18} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search a platform (PlayStation, Apple ID, Hotmail…)")} spellCheck={false} />
      </div>
      <div className="platform-list">
        {results.map((p) => (
          <button key={p.id} className="platform-row" onClick={() => choose(p)}>
            <PlatformIcon platform={p} size={38} />
            <span className="grow">{t(p.name)}</span>
          </button>
        ))}
        {results.length === 0 && (
          <button className="platform-row" onClick={() => choose(CUSTOM_PF)}>
            <PlatformBadge color="#8a8f9c" badge="+" size={38} />
            <span className="grow">{t("Add \"{q}\" as a custom account", { q })}</span>
          </button>
        )}
      </div>
    </Modal>
  );
}

// ---------- add / edit form ----------
function EntryEditor({ entry, onClose, onSaved }: { entry: Entry; onClose: () => void; onSaved: (id: string) => void }) {
  const pf = findPlatform(entry.platform);
  const [name, setName] = useState(entry.name);
  const [icon, setIcon] = useState<string | undefined>(entry.icon); // your own picture for this account
  const [dropping, setDropping] = useState(false);
  // (a published platform starts empty on purpose; the others get a username and password to begin with)
  const [fields, setFields] = useState<Field[]>(entry.fields.length || isPublishedPlatform(entry.platform) ? entry.fields : [makeField(t("Username")), makeField(t("Password"), true)]);
  const [notes, setNotes] = useState(entry.notes);
  const fileRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();

  // Closing by accident (a click outside, Esc) must not throw away what you typed
  const start = useRef(JSON.stringify([entry.name, entry.icon ?? null, fields, entry.notes]));
  const dirty = () => JSON.stringify([name, icon ?? null, fields, notes]) !== start.current;
  const close = () => {
    if (!dirty()) return onClose();
    confirm.ask(t("Discard your changes?"), t("Discard"), async () => { onClose(); }, t("What you typed in this window hasn't been saved."));
  };

  const setField = (id: string, patch: Partial<Field>) => setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const removeField = (id: string) => setFields((fs) => fs.filter((f) => f.id !== id));
  const addField = (secret: boolean) => setFields((fs) => [...fs, makeField(secret ? t("Hidden field") : t("New field"), secret)]);
  const addTotp = () => setFields((fs) => [...fs, makeField(t("2FA code"), true, "", "totp")]);

  const pickIcon = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast(t("That isn't an image"));
    try { setIcon(await fileToIcon(file)); } catch { toast(t("Couldn't read that image")); }
  };

  // Paste an image anywhere in this window to use it as the icon
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === "file" && i.type.startsWith("image/"));
      if (!item) return;
      e.preventDefault();
      pickIcon(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const save = async () => {
    const clean = fields.filter((f) => f.label.trim() || f.value.trim());
    const ok = await saveEntry({ ...entry, name: name.trim() || (pf ? t(pf.name) : "") || t("Account"), icon, fields: clean, notes });
    if (!ok) return; // the reason is shown; the window stays open so nothing typed is lost
    toast(t("Saved"));
    onSaved(entry.id);
  };

  return (
    <Modal open title={entry.createdAt ? t("Edit account") : t("New account")} onClose={close}>
      <div className="entry-head">
        <button
          className={`icon-pick ${dropping ? "drop" : ""}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => { e.preventDefault(); setDropping(false); pickIcon(e.dataTransfer.files?.[0]); }}
          title={t("Use your own icon: click to choose a picture, or paste or drop one")}
          aria-label={t("Choose an icon")}
        >
          <PlatformIcon platform={pf ?? CUSTOM_PF} size={48} image={icon} />
          <span className="icon-pick-edit"><Pencil size={12} strokeWidth={2.6} /></span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickIcon(e.target.files?.[0]); e.target.value = ""; }} />
        <input className="name-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={pf?.name ?? t("Account name")} />
        {icon && <button className="icon-mini danger" onClick={() => setIcon(undefined)} title={t("Remove icon")} aria-label={t("Remove icon")}><X size={15} /></button>}
      </div>
      {/* the fields scroll inside the sheet, so the sheet itself (and its glass edge) never does */}
      <div className="edit-scroll">
        <div className="edit-fields">
          {fields.map((f) => (
            <EditField key={f.id} field={f} onChange={(p) => setField(f.id, p)} onRemove={() => removeField(f.id)} />
          ))}
        </div>
        <div className="add-row">
          <button className="add-field" onClick={() => addField(false)}><Plus size={16} /> {t("Field")}</button>
          <button className="add-field" onClick={() => addField(true)}><Lock size={15} /> {t("Hidden field")}</button>
          <button className="add-field" onClick={addTotp}><ShieldCheck size={15} /> {t("2FA code")}</button>
        </div>
        <div className="edit-notes">
          <div className="field-label">{t("Notes")}</div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("Anything else to remember")} rows={2} />
        </div>
      </div>

      <Button block icon={Check} onClick={save}>{t("Save")}</Button>
      {confirm.node}
    </Modal>
  );
}

function EditField({ field, onChange, onRemove }: { field: Field; onChange: (p: Partial<Field>) => void; onRemove: () => void }) {
  const [show, setShow] = useState(false);
  const totp = field.kind === "totp";
  const s = field.secret && !totp ? strength(field.value) : -1;
  return (
    <div className="edit-field">
      <input className="ef-label" value={field.label} onChange={(e) => onChange({ label: e.target.value })} placeholder={t("Label")} />
      <div className="ef-value">
        <input
          type={field.secret && !show ? "password" : "text"}
          value={field.value}
          onChange={(e) => onChange({ value: e.target.value })}
          placeholder={totp ? t("Setup key from the site") : field.secret ? t("Secret") : t("Value")}
          spellCheck={false}
          autoComplete="off"
        />
        {field.secret && (
          <>
            {!totp && <button className="icon-mini" onClick={() => onChange({ value: generatePassword({ length: 18, lower: true, upper: true, digits: true, symbols: true }) })} title={t("Generate")} aria-label={t("Generate")}><RefreshCw size={14} /></button>}
            <button className="icon-mini" onClick={() => setShow((v) => !v)} aria-label={show ? t("Hide") : t("Show")}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </>
        )}
        <button className="icon-mini danger" onClick={onRemove} aria-label={t("Remove")}><X size={15} /></button>
      </div>
      {totp && (
        <div className={`totp-hint ${field.value && !parseTotp(field.value) ? "bad" : ""}`}>
          {!field.value ? t("When a site sets up 2FA, choose \"enter the key by hand\" and paste that key here.")
            : parseTotp(field.value) ? t("Key accepted. The code will show in the account.")
            : t("That doesn't look like a setup key.")}
        </div>
      )}
      {field.secret && !totp && field.value && (
        <div className="pw-bars tiny">{[0, 1, 2, 3].map((i) => <span key={i} className={i < s ? `on s${s}` : ""} />)}</div>
      )}
    </div>
  );
}
