import { t } from "@/i18n";
import { actions } from "@/store";
import { PORTABLE, saveTextFile } from "@/system";
import { exportBackup } from "@/vault";
import { downloadVault } from "@/vaultfile";
import { toast } from "~/components/ui";

// Save an encrypted backup where you choose (Settings, and the reminder on the Security tab).
// The date is remembered, so the Security tab can say when a backup is getting old.
export const BACKUP_OLD_MS = 30 * 24 * 60 * 60 * 1000;

export async function saveBackup() {
  if (PORTABLE) { downloadVault(); return toast(t("Encrypted copy saved")); }
  const text = await exportBackup();
  if (!text) return toast(t("Nothing to back up yet"));
  const ok = await saveTextFile("asterisk-backup.json", text);
  if (ok) { actions.updateProfile({ lastBackupAt: Date.now() }); toast(t("Encrypted backup saved")); }
}

// "Today", "Yesterday", "12 days ago"
export function daysAgo(ts: number, now = Date.now()): string {
  const day = (x: number) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const n = Math.max(0, Math.round((day(now) - day(ts)) / 864e5));
  return n === 0 ? t("Today") : n === 1 ? t("Yesterday") : t("{n} days ago", { n });
}
