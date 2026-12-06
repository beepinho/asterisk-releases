import { useEffect, useState } from "react";
import {
  ChevronRight, ClipboardX, Copy, DatabaseBackup, EyeOff, FileCheck, HardDrive, History, Hourglass, KeyRound,
  Check, FileKey, Keyboard, Lock, LogIn, MonitorOff, RefreshCw, Usb, MoonStar, Printer, ShieldCheck, ShieldX, Siren, Timer, TriangleAlert, type LucideIcon, BadgeCheck, BrickWall, LockKeyhole, ShieldCheck as GuardShield,
} from "lucide-react";
import { t, tn } from "@/i18n";
import { actions, useApp } from "@/store";
import { isDesktopApp, isMac, PORTABLE } from "@/system";
import { applyLockStrength, kdfName, newKeyFile, readKeyFile, setKeyFile, useVault, type Entry } from "@/vault";
import { findKeyFile, putKeyFile, saveSpareKey } from "@/keyfile";
import { checkVault, type Health } from "@/health";
import { rememberSeal } from "@/seal";
import { canProtectTyping, usesPrivateScreen } from "@/protected";
import { BACKUP_OLD_MS, daysAgo, saveBackup } from "@/backup";
import { listDrives, sizeLabel, usbAvailable, useUsbSync, type Drive } from "@/usb";
import { requestOpen } from "@/ui-state";
import { canCheckComputer, checkComputer, openComputerSecurity, type GuardItem } from "@/guard";
import { when } from "@/when";
import { Button, Dropdown, Modal, Toggle, toast } from "~/components/ui";
import { useMasterCheck } from "~/components/master-check";
import { EmergencySheet } from "~/pages/emergency";
import { ChangePasswordSheet, Group, Row } from "~/pages/settings";
import { EntryBadge } from "~/pages/vault";

// The Security tab: a check-up of your passwords, everything about the master password,
// a few facts worth a glance, and every protection in one place. All of it works offline.

type Check = keyof Health;
const CHECKS: { id: Check; icon: LucideIcon; tone: "bad" | "warn" | ""; one: string; many: string; sub: string; title: string; about: string }[] = [
  { id: "leaked", icon: TriangleAlert, tone: "bad", one: "leaked password", many: "leaked passwords",
    sub: "Found in public data breaches. Change these first.", title: "Leaked passwords",
    about: "These passwords are on a list of the passwords seen most often in data breaches. Attackers try them first. Change each one on its website, then save the new one here." },
  { id: "reused", icon: Copy, tone: "warn", one: "reused password", many: "reused passwords",
    sub: "The same password on more than one account.", title: "Reused passwords",
    about: "These accounts share a password with another account. If one website is broken into, the others open too. Give each account its own password." },
  { id: "weak", icon: KeyRound, tone: "warn", one: "weak password", many: "weak passwords",
    sub: "Short or easy to guess.", title: "Weak passwords",
    about: "These passwords are short or simple. The Generator makes strong ones." },
  { id: "old", icon: Hourglass, tone: "", one: "old password", many: "old passwords",
    sub: "Not changed for over a year.", title: "Old passwords",
    about: "These passwords haven't changed for over a year. An old password has had more time to leak without you knowing." },
];

export function Security() {
  const profile = useApp((s) => s.profile);
  const set = actions.updateProfile;
  const entries = useVault((s) => s.entries);
  const master = useMasterCheck();
  // a protection being switched off or loosened asks first; tightening it never does
  const guarded = (weaker: boolean, apply: () => void) =>
    weaker ? master.ask(t("Type your master password to make this protection weaker."), apply) : apply();
  const longer = (now: number, next: number) => next === 0 ? now !== 0 : now !== 0 && next > now;

  // the check-up, redone whenever an account changes
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    let live = true;
    checkVault(entries).then((h) => { if (live) setHealth(h); }).catch(() => {});
    return () => { live = false; };
  }, [entries]);
  const [showing, setShowing] = useState<Check | null>(null);
  const shown = CHECKS.find((c) => c.id === showing);
  const shownList: Entry[] = (showing && health?.[showing]) || [];

  const [pwOpen, setPwOpen] = useState(false);
  const [paperOpen, setPaperOpen] = useState(false);
  const usb = useUsbSync();
  const stickOk = profile.usbSticks.some((s) => usb[s.id]?.state === "synced");

  // "Stronger lock": the vault has to be locked again with the new settings, which needs
  // the master password itself
  const [working, setWorking] = useState(false);
  const setStrong = (strongLock: boolean) =>
    master.askPw(t("Type your master password to change how strongly the vault is locked."), async (pw) => {
      setWorking(true);
      set({ strongLock });
      const ok = await applyLockStrength(pw);
      setWorking(false);
      if (ok) toast(strongLock ? t("The vault now has the stronger lock") : t("The vault is back to the normal lock"));
      else { set({ strongLock: !strongLock }); toast(t("Couldn't change the lock on this computer")); }
    });

  // "Key file on a USB stick": on opens the set-up sheet; off asks for the master password
  const keyFileOn = useVault((v) => v.keyFile);
  const [keyOpen, setKeyOpen] = useState(false);
  const keyOff = () =>
    master.askPw(t("Type your master password to switch the key file off."), async (pw) => {
      const r = await setKeyFile(pw, null);
      toast(r === "ok" ? t("The key file is off. Your master password alone opens the vault.") : t("Couldn't change the lock on this computer"));
    });

  const backupOld = !profile.lastBackupAt || Date.now() - profile.lastBackupAt > BACKUP_OLD_MS;
  const panicKeys = isMac ? "⌘⇧L" : "Ctrl+Shift+L";

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div className="grow">
          <div className="overline">{t("Security")}</div>
          <h1 className="title">{t("Vault health")}</h1>
        </div>
      </header>

      <div className="settings-cols">
        {/* ---------- left: your passwords, the master password, facts ---------- */}
        <div className="stack">
          <Group title={t("Needs attention")}>
            {CHECKS.map((c) => {
              const n = health?.[c.id].length ?? 0;
              return (
                <Row
                  key={c.id}
                  icon={c.icon}
                  label={<><span className={`s-num ${n ? c.tone : ""}`}>{health ? n : "…"}</span>{tn(n, c.one, c.many)}</>}
                  sub={t(c.sub)}
                  onClick={n ? () => setShowing(c.id) : undefined}
                >
                  {n ? <ChevronRight size={17} className="s-chev" /> : null}
                </Row>
              );
            })}
          </Group>

          <Group title={t("Master password")}>
            <Row icon={KeyRound} label={t("Change master password")} onClick={() => setPwOpen(true)}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            <Row icon={Printer} label={t("Emergency sheet")} sub={t("Every account and password on one page, ready to print.")} onClick={() => setPaperOpen(true)}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            <Row icon={ShieldCheck} label={t("Encryption")} sub={`AES-256 · ${kdfName()}`} />
          </Group>

          {!PORTABLE && (
            <Group title={t("Vault facts")}>
              {/* a backup that is getting old (or was never made) turns orange, and the row saves a new one */}
              <Row
                icon={DatabaseBackup}
                label={t("Last backup")}
                sub={!backupOld ? undefined : profile.lastBackupAt ? t("Over 30 days old. Press to save a new one.") : t("No backup yet. Press to save one.")}
                onClick={backupOld ? () => master.ask(t("Type your master password to save a backup."), saveBackup) : undefined}
              >
                <span className={`s-fact ${backupOld ? "warn" : ""}`}>{profile.lastBackupAt ? daysAgo(profile.lastBackupAt) : t("Never")}</span>
                {backupOld && <ChevronRight size={17} className="s-chev" />}
              </Row>
              {usbAvailable && (
                <Row icon={HardDrive} label={t("USB stick")}>
                  <span className={`s-fact ${stickOk ? "ok" : ""}`}>
                    {!profile.usbSticks.length ? t("Not set up") : stickOk ? t("Up to date") : t("Not plugged in")}
                  </span>
                </Row>
              )}
              <Row icon={LogIn} label={t("Last unlocked")} sub={t("The time before this one.")}>
                <span className="s-fact">{profile.prevUnlockAt ? when(profile.prevUnlockAt) : "–"}</span>
              </Row>
              <Row icon={History} label={t("Wrong master passwords")} sub={t("Typed before you unlocked this time.")}>
                <span className={`s-fact ${profile.lastWrongTries ? "bad" : "ok"}`}>{profile.lastWrongTries || t("None")}</span>
              </Row>
            </Group>
          )}

          {canCheckComputer && <ComputerGroup />}
        </div>

        {/* ---------- right: every protection ---------- */}
        <div className="stack">
          <Group title={t("Protection")}>
            {isDesktopApp && (
              <Row icon={FileCheck} label={t("Check Asterisk at start")} sub={t("Warns you if Asterisk's own program file was changed.")}>
                <Toggle
                  value={profile.selfCheck}
                  onChange={(selfCheck) => guarded(!selfCheck, () => { set({ selfCheck }); if (selfCheck) rememberSeal(); })}
                  label={t("Check Asterisk at start")}
                />
              </Row>
            )}
            {usbAvailable && (
              <Row icon={FileKey} label={t("Key file on a USB stick")} sub={t("Unlocking also needs a file on your USB stick. A stolen master password alone can't open the vault.")}>
                <Toggle value={keyFileOn} onChange={(on) => (on ? setKeyOpen(true) : keyOff())} label={t("Key file on a USB stick")} />
              </Row>
            )}
            {!PORTABLE && (
              <Row icon={Lock} label={t("Stronger lock")} sub={working ? t("Working…") : t("Makes guessing your master password far slower. Unlocking takes a moment longer.")}>
                <Toggle value={profile.strongLock} onChange={(v) => { if (!working) setStrong(v); }} label={t("Stronger lock")} />
              </Row>
            )}
            {isDesktopApp && (
              <Row icon={MonitorOff} label={t("Hide from screen recording")} sub={t("Screen sharing, recordings and remote-access tools see a black window. Screenshots of Asterisk are blocked too.")}>
                <Toggle value={profile.hideFromCapture} onChange={(hideFromCapture) => guarded(!hideFromCapture, () => set({ hideFromCapture }))} label={t("Hide from screen recording")} />
              </Row>
            )}
            <Row icon={Timer} label={t("Auto-lock")} sub={t("Lock the vault after you've been away.")}>
              <Dropdown
                label={t("Auto-lock")}
                value={profile.autoLockMinutes}
                minWidth={150}
                options={[1, 5, 15, 0].map((m) => ({ value: m, label: m === 0 ? t("Never") : m === 1 ? t("After 1 minute") : t("After {n} minutes", { n: m }) }))}
                onChange={(autoLockMinutes) => guarded(longer(profile.autoLockMinutes, autoLockMinutes), () => set({ autoLockMinutes }))}
              />
            </Row>
            <Row icon={ClipboardX} label={t("Clear clipboard")} sub={t("Wipe a copied password after a moment.")}>
              <Dropdown
                label={t("Clear clipboard")}
                value={profile.clearClipboardSeconds}
                minWidth={150}
                options={[10, 20, 45, 0].map((n) => ({ value: n, label: n === 0 ? t("Never") : t("After {n} seconds", { n }) }))}
                onChange={(clearClipboardSeconds) => guarded(longer(profile.clearClipboardSeconds, clearClipboardSeconds), () => set({ clearClipboardSeconds }))}
              />
            </Row>
            {!PORTABLE && (
              <Row icon={MoonStar} label={t("Lock when the computer sleeps")} sub={t("Also when the screen locks, and when a set-up USB stick is unplugged.")}>
                <Toggle value={profile.lockOnSleep && profile.lockOnStickRemoved} onChange={(v) => guarded(!v, () => set({ lockOnSleep: v, lockOnStickRemoved: v }))} label={t("Lock when the computer sleeps")} />
              </Row>
            )}
            {!PORTABLE && (
              <Row icon={ShieldX} label={t("Slow down wrong guesses")} sub={t("After 3 wrong master passwords, each new try has to wait longer.")}>
                <Toggle value={profile.slowGuesses} onChange={(slowGuesses) => guarded(!slowGuesses, () => set({ slowGuesses }))} label={t("Slow down wrong guesses")} />
              </Row>
            )}
            {isDesktopApp && (
              <Row icon={Siren} label={t("Panic key")} sub={t("{keys} locks and hides Asterisk, even from another app.", { keys: panicKeys })}>
                <Toggle value={profile.panicKey} onChange={(panicKey) => set({ panicKey })} label={t("Panic key")} />
              </Row>
            )}
            {canProtectTyping && (
              <Row
                icon={Keyboard}
                label={t("Protected typing")}
                sub={usesPrivateScreen
                  ? t("You type your master password on a private screen that other apps can't watch.")
                  : t("While you type your master password, other apps can't read your keys.")}
              >
                <Toggle value={profile.protectedTyping} onChange={(protectedTyping) => guarded(!protectedTyping, () => set({ protectedTyping }))} label={t("Protected typing")} />
              </Row>
            )}
            <Row icon={EyeOff} label={t("Show passwords only while held")} sub={t("A password stays hidden until you hold the eye button.")}>
              <Toggle value={profile.holdToShow} onChange={(holdToShow) => guarded(!holdToShow, () => set({ holdToShow }))} label={t("Show passwords only while held")} />
            </Row>
          </Group>
        </div>
      </div>

      {/* the accounts behind one of the four checks: pressing one opens it on the Accounts tab */}
      <Modal open={!!shown && shownList.length > 0} title={shown ? t(shown.title) : ""} onClose={() => setShowing(null)}>
        <p className="helper" style={{ margin: 0 }}>{shown ? t(shown.about) : ""}</p>
        <div className="s-list">
          {shownList.map((e) => (
            <div key={e.id} className="s-row tap" role="button" tabIndex={0} onClick={() => { setShowing(null); requestOpen(e.id); }} onKeyDown={(k) => k.key === "Enter" && (setShowing(null), requestOpen(e.id))}>
              <EntryBadge entry={e} size={36} />
              <div className="s-text"><div className="s-name">{e.name}</div></div>
              <div className="s-ctl"><ChevronRight size={17} className="s-chev" /></div>
            </div>
          ))}
        </div>
      </Modal>

      {keyOpen && <KeyFileSheet onClose={() => setKeyOpen(false)} askPw={master.askPw} />}
      <ChangePasswordSheet open={pwOpen} onClose={() => setPwOpen(false)} />
      <EmergencySheet open={paperOpen} onClose={() => setPaperOpen(false)} />
      {master.node}
    </div>
  );
}

// Switching the key file on: choose the stick, save a spare copy, then the master password.
// Nothing about the vault changes until the file has been read back from the stick.
// This computer: is the system's own protection switched on? (guard.ts)
// Asterisk doesn't look for viruses itself: each line only repeats what the system reports,
// and pressing it opens the system's own security settings.
const GUARD: Record<GuardItem["id"], { icon: LucideIcon; label: string; sub?: string }> = {
  antivirus: { icon: GuardShield, label: "Antivirus" },
  firewall: { icon: BrickWall, label: "Firewall", sub: "Keeps other computers on the network out." },
  gatekeeper: { icon: BadgeCheck, label: "App checking", sub: "Gatekeeper: only apps that were checked may start." },
  filevault: { icon: LockKeyhole, label: "Disk encryption", sub: "FileVault: nobody reads the disk without your password." },
};
function ComputerGroup() {
  const [items, setItems] = useState<GuardItem[] | null>(null);
  useEffect(() => { let gone = false; checkComputer().then((r) => { if (!gone) setItems(r); }); return () => { gone = true; }; }, []);
  if (items && !items.length) return null;
  return (
    <Group title={t("This computer")}>
      {items === null && <Row icon={GuardShield} label={t("Checking…")} />}
      {items?.map((it) => {
        const g = GUARD[it.id];
        const sub = it.id === "antivirus"
          ? (it.state === "off" ? t("No antivirus is switched on.") : it.state === "stale" ? t("{name}: its virus list is out of date.", { name: it.detail }) : it.detail || undefined)
          : g.sub ? t(g.sub) : undefined;
        return (
          <Row key={it.id} icon={g.icon} label={t(g.label)} sub={sub} onClick={openComputerSecurity}>
            <span className={`s-fact ${it.state === "on" ? "ok" : it.state === "off" ? "bad" : it.state === "stale" ? "warn" : ""}`}>
              {it.state === "on" ? t("On") : it.state === "off" ? t("Off") : it.state === "stale" ? t("Out of date") : t("Couldn't check")}
            </span>
            <ChevronRight size={17} className="s-chev" />
          </Row>
        );
      })}
    </Group>
  );
}

function KeyFileSheet({ onClose, askPw }: { onClose: () => void; askPw: (why: string, then: (pw: string) => void) => void }) {
  const [keyText] = useState(newKeyFile);
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [spare, setSpare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const look = () => { setDrives(null); listDrives().then((d) => setDrives(d.filter((x) => x.readable))).catch(() => setDrives([])); };
  useEffect(look, []);

  const saveSpare = async () => { if (await saveSpareKey(keyText)) setSpare(true); };
  const run = () =>
    askPw(t("Type your master password to switch the key file on."), async (pw) => {
      setBusy(true); setErr("");
      const secret = readKeyFile(keyText);
      // the file has to come back from the stick exactly as the next unlock will find it
      if (!(await putKeyFile(chosen, keyText)) || (await findKeyFile()) !== secret) {
        setBusy(false);
        return setErr(t("Couldn't put the key file on that stick. If another stick with a key file is plugged in, take it out."));
      }
      const r = await setKeyFile(pw, secret);
      setBusy(false);
      if (r !== "ok") return setErr(t("Couldn't switch the key file on. Nothing was changed."));
      toast(t("The key file is on. Unlocking now needs the stick."));
      onClose();
    });

  return (
    <Modal open title={t("Key file on a USB stick")} onClose={onClose}>
      <p className="helper" style={{ margin: 0 }}>
        {t("Your vault will need this file besides your master password. Keep the stick with you and the spare copy somewhere safe: without the file, nobody can open the vault, not even you.")}
      </p>
      <div className="s-list">
        {drives === null && <p className="helper" style={{ margin: "6px 8px" }}>{t("Looking for USB sticks…")}</p>}
        {drives?.length === 0 && <p className="helper" style={{ margin: "6px 8px" }}>{t("Plug in a USB stick.")}</p>}
        {drives?.map((d) => (
          <div key={d.id} className="s-row tap" role="button" tabIndex={0} onClick={() => setChosen(d.id)} onKeyDown={(k) => k.key === "Enter" && setChosen(d.id)}>
            <Usb className="s-icon" size={21} strokeWidth={2.1} />
            <div className="s-text"><div className="s-name">{d.name || d.id}</div>{d.size > 0 && <div className="s-sub">{sizeLabel(d.size)}</div>}</div>
            <div className="s-ctl">{chosen === d.id && <Check size={18} strokeWidth={3} />}</div>
          </div>
        ))}
      </div>
      {err && <div className="lock-error">{err}</div>}
      <Button block kind="plain" icon={RefreshCw} onClick={look}>{t("Look again")}</Button>
      <Button block kind="tinted" icon={spare ? Check : FileKey} onClick={saveSpare}>{spare ? t("Spare copy saved") : t("Save a spare copy")}</Button>
      <Button block icon={FileKey} onClick={run} disabled={!chosen || !spare || busy}>{busy ? t("Working…") : t("Switch on")}</Button>
    </Modal>
  );
}
