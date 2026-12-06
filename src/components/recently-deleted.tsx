import { useEffect } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { t } from "@/i18n";
import { useVault, restoreEntry, restoreDocument, emptyBin, BIN_DAYS, type Doc, type Entry } from "@/vault";
import { daysAgo } from "@/backup";
import { Button, Card, Modal, toast, useConfirm } from "~/components/ui";
import { Row } from "~/pages/settings";
import { EntryBadge } from "~/pages/vault";
import { DocBadge } from "~/pages/documents";

// Recently deleted: accounts and documents wait here BIN_DAYS days before they are gone for
// good. Opened from the Accounts and the Documents page (a button there, only while something
// is in it).
export function RecentlyDeleted({ onClose }: { onClose: () => void }) {
  const bin = useVault((s) => s.bin);
  const docBin = useVault((s) => s.docBin);
  const confirm = useConfirm();
  const count = bin.length + docBin.length;
  useEffect(() => { if (!count) onClose(); }, [count, onClose]);
  const left = (x: { deletedAt?: number }) => Math.max(1, BIN_DAYS - Math.floor((Date.now() - (x.deletedAt ?? 0)) / 864e5));
  const items: ({ kind: "entry"; item: Entry } | { kind: "doc"; item: Doc })[] = [
    ...bin.map((item) => ({ kind: "entry" as const, item })),
    ...docBin.map((item) => ({ kind: "doc" as const, item })),
  ].sort((a, b) => (b.item.deletedAt ?? 0) - (a.item.deletedAt ?? 0));
  return (
    <Modal open title={t("Recently deleted")} onClose={onClose}>
      <p className="helper" style={{ margin: 0, textAlign: "center" }}>
        {t("Kept for {n} days, then deleted for good.", { n: BIN_DAYS })}
      </p>
      <Card className="s-card">
        <div className="s-list">
          {items.map(({ kind, item }) => (
            <div key={kind + item.id} className="s-row">
              {kind === "entry" ? <EntryBadge entry={item} size={40} /> : <DocBadge doc={item} size={40} />}
              <div className="s-text">
                <div className="s-name">{item.name}</div>
                <div className="s-sub">{t("Deleted {when}", { when: daysAgo(item.deletedAt ?? 0).toLowerCase() })} · {left(item) === 1 ? t("1 day left") : t("{n} days left", { n: left(item) })}</div>
              </div>
              <div className="s-ctl">
                <Button size="sm" kind="tinted" icon={RotateCcw} onClick={async () => {
                  if (kind === "entry") await restoreEntry(item.id); else await restoreDocument(item.id);
                  toast(t("{name} is back", { name: item.name }));
                }}>{t("Restore")}</Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card className="s-card">
        <Row
          icon={Trash2}
          danger
          label={<span style={{ color: "var(--danger)" }}>{t("Empty Recently deleted")}</span>}
          sub={t("Deletes everything here for good.")}
          onClick={() => confirm.ask(t("Empty Recently deleted?"), t("Delete"), async () => { await emptyBin(); toast(t("Recently deleted is empty")); }, t("Everything in it will be gone for good. This can't be undone."))}
        />
      </Card>
      {confirm.node}
    </Modal>
  );
}
