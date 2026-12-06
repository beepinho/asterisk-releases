import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, File as FileIcon, FileText, FolderOpen, Image as ImageIcon, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { t } from "@/i18n";
import { PORTABLE, saveBlobFile } from "@/system";
import { useVault, addDocument, deleteDocument, openDocument, renameDocument, MAX_DOC_BYTES, BIN_DAYS, type Doc } from "@/vault";
import { canPickFolder, chooseDocFolder, useDocFolder } from "@/docstore";
import { sizeText, when } from "@/when";
import { Button, Modal, toast, useConfirm } from "~/components/ui";
import { RecentlyDeleted } from "~/components/recently-deleted";
import { useApp } from "@/store";

const isImage = (d: Doc) => /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(d.type);
const isText = (d: Doc) => (/^text\//i.test(d.type) || /\.(txt|md|csv|log)$/i.test(d.name)) && d.size <= 300 * 1024;
const iconFor = (d: Doc) => (d.type.startsWith("image/") ? ImageIcon : /pdf|text|word|document|sheet/i.test(d.type) ? FileText : FileIcon);

export function DocBadge({ doc, size = 44 }: { doc: Doc; size?: number }) {
  const Icon = iconFor(doc);
  return <span className="doc-badge" style={{ width: size, height: size, borderRadius: size * 0.3 }}><Icon size={size * 0.48} strokeWidth={2.1} /></span>;
}

// The document safe: files kept encrypted with the vault (ID scans, papers, recovery codes...)
export function Documents() {
  const docs = useVault((s) => s.documents);
  const binCount = useVault((s) => s.bin.length + s.docBin.length);
  const [binOpen, setBinOpen] = useState(false);
  const hasFolder = useDocFolder();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...(q ? docs.filter((d) => d.name.toLowerCase().includes(q)) : docs)].sort((a, b) => a.name.localeCompare(b.name));
  }, [docs, query]);
  const open = docs.find((d) => d.id === openId) ?? null;

  const add = async (files: File[]) => {
    if (PORTABLE || !files.length || busy) return;
    setBusy(true);
    let added = 0;
    let big = 0;
    let failed = 0;
    for (const f of files) {
      const r = await addDocument(f);
      if (r === "ok") added++;
      else if (r === "too-big") big++;
      else failed++;
    }
    setBusy(false);
    toast(
      big ? t("Files over {n} MB can't be added", { n: Math.round(MAX_DOC_BYTES / 1024 / 1024) })
      : failed ? t("Couldn't add that document")
      : added === 1 ? t("Document added") : t("{n} documents added", { n: added }),
    );
  };

  const pick = () => fileRef.current?.click();

  return (
    <div
      className="page"
      onDragOver={(e) => { if (!PORTABLE) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (!PORTABLE) { e.preventDefault(); setOver(false); add(Array.from(e.dataTransfer.files ?? [])); } }}
    >
      <header className="page-head">
        <div className="grow">
          <div className="overline">{t("Documents")}</div>
          <h1 className="title">{t("Your documents")}</h1>
        </div>
        {binCount > 0 && (
          <Button kind="plain" icon={Trash2} onClick={() => setBinOpen(true)}>
            {t("Recently deleted")} ({binCount})
          </Button>
        )}
        {!PORTABLE && docs.length > 0 && <Button icon={Plus} onClick={pick}>{busy ? t("Adding…") : t("Add documents")}</Button>}
      </header>
      {binOpen && <RecentlyDeleted onClose={() => setBinOpen(false)} />}
      <input ref={fileRef} type="file" multiple hidden onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />

      {PORTABLE && docs.length > 0 && !hasFolder && canPickFolder() && (
        <button className="glass doc-folder" onClick={() => chooseDocFolder()}>
          <FolderOpen size={20} strokeWidth={2.2} />
          <span className="grow">
            <b>{t("Open the Documents folder on your stick")}</b>
            <span>{t("Choose it once, and every document here opens with one click.")}</span>
          </span>
        </button>
      )}

      {docs.length > 0 && (
        <div className="vault-search">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search your documents")} spellCheck={false} />
          {query && <button onClick={() => setQuery("")} aria-label={t("Clear")}><X size={16} /></button>}
        </div>
      )}

      {docs.length === 0 ? (
        <div className={`vault-empty glass ${over ? "drop" : ""}`}>
          <span className="doc-badge" style={{ width: 56, height: 56, borderRadius: 17 }}><FileText size={26} strokeWidth={2.1} /></span>
          <b>{t("No documents yet")}</b>
          <span>
            {PORTABLE
              ? t("Add documents in Asterisk on your computer. They are copied to this stick, encrypted.")
              : t("Keep copies of your ID, insurance papers or recovery codes here. They are encrypted like your passwords.")}
          </span>
          {!PORTABLE && <Button icon={Plus} onClick={pick}>{busy ? t("Adding…") : t("Add documents")}</Button>}
        </div>
      ) : (
        <div className={`vault-grid ${over ? "drop" : ""}`}>
          {list.map((d) => (
            <button key={d.id} className="glass account-tile" onClick={() => setOpenId(d.id)}>
              <DocBadge doc={d} />
              <div className="account-text">
                <b>{d.name}</b>
                <span>{sizeText(d.size)} · {when(d.updatedAt)}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {open && <DocView doc={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function DocView({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const confirm = useConfirm();
  const keep = useApp((a) => a.profile.keepDeleted);
  const hasFolder = useDocFolder();
  const [preview, setPreview] = useState<string | null>(null);
  const [words, setWords] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(doc.name);
  const pickRef = useRef<HTMLInputElement>(null);
  const reachable = !PORTABLE || hasFolder; // can we read its file without asking for it?

  // Show pictures straight away (decrypted in memory only, and forgotten when this closes)
  useEffect(() => {
    let url: string | null = null;
    let live = true;
    if (isText(doc) && reachable) {
      openDocument(doc).then(async (blob) => {
        if (!live) return;
        if (!blob) return setMissing(true);
        const text = await new Response(blob).text();
        if (live) setWords(text);
      });
    }
    if (isImage(doc) && reachable) {
      openDocument(doc).then((blob) => {
        if (!live) return;
        if (!blob) return setMissing(true);
        url = URL.createObjectURL(blob);
        setPreview(url);
      });
    }
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [doc.id, reachable]);

  const save = async (picked?: File) => {
    if (!reachable && !picked) return pickRef.current?.click(); // portable without folder access: ask for the file
    const blob = await openDocument(doc, picked);
    if (!blob) { setMissing(true); return toast(picked ? t("That isn't this document's file") : t("This document's file can't be found")); }
    try { if (await saveBlobFile(doc.name, blob)) toast(t("Copy saved")); }
    catch { toast(t("Couldn't save the copy")); }
  };

  const rename = async () => { await renameDocument(doc.id, name); setRenaming(false); };

  return (
    <Modal open plain title={doc.name} onClose={onClose}>
      <div className="entry-head">
        <DocBadge doc={doc} size={52} />
        <div className="grow">
          {renaming ? (
            <input className="name-input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && rename()} />
          ) : (
            <div className="entry-name doc-name">{doc.name}</div>
          )}
        </div>
        {renaming ? (
          <button className="ghost-btn" onClick={rename} aria-label={t("Save")} title={t("Save")}><Check size={19} strokeWidth={2.4} /></button>
        ) : (
          <button className="ghost-btn" onClick={onClose} aria-label={t("Close")} title={t("Close")}><X size={19} strokeWidth={2.4} /></button>
        )}
      </div>

      {preview && <img className="doc-preview" src={preview} alt="" />}
      {words !== null && <pre className="doc-text">{words}</pre>}

      <div className="fields">
        <div className="field-row"><div className="field-label">{t("Size")}</div><div className="field-value">{sizeText(doc.size)}</div></div>
        <div className="field-row"><div className="field-label">{t("Added")}</div><div className="field-value">{when(doc.addedAt)}</div></div>
        <div className="field-row"><div className="field-label">{t("Last changed")}</div><div className="field-value">{when(doc.updatedAt)}</div></div>
      </div>

      {missing && <p className="doc-missing">{PORTABLE ? t("Its file wasn't found on this stick. Plug the stick into your computer so Asterisk can copy it again.") : t("Its file isn't on this computer. It may have been restored from a backup without its documents.")}</p>}
      {!reachable && !missing && <p className="helper" style={{ textAlign: "center", margin: 0 }}>{t("To open it, choose the file {file} from the Documents folder on your stick.", { file: doc.file })}</p>}
      <input ref={pickRef} type="file" accept=".asterisk" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) save(f); }} />

      <Button block icon={Download} onClick={() => save()}>{t("Save a readable copy")}</Button>
      {!PORTABLE && (
        <div className="entry-actions" style={{ marginTop: 0 }}>
          <Button kind="plain" icon={Pencil} block onClick={() => { setName(doc.name); setRenaming(true); }}>{t("Rename")}</Button>
          <Button
            kind="plain"
            icon={Trash2}
            block
            onClick={() => confirm.ask(t("Delete this document?"), t("Delete"), async () => { await deleteDocument(doc.id); toast(keep ? t("Moved to Recently deleted") : t("Document deleted")); onClose(); }, keep ? t("It stays in Recently deleted for {n} days, in case you need it back.", { n: BIN_DAYS }) : t("This can't be undone."))}
          >
            {t("Delete")}
          </Button>
        </div>
      )}
      {confirm.node}
    </Modal>
  );
}
