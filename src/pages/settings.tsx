import { useEffect, useState } from "react";
import {
  Check, ChevronRight, ClipboardX, Download, Globe, KeyRound, Lock, Monitor, Moon, RefreshCw, Shield,
  ShieldCheck, Sun, Trash2, Upload, Usb, Waves, HardDrive, Unplug,
  Coffee, Copy, History, Layers, ExternalLink, EyeOff, FileInput, FileOutput, Images, LifeBuoy, Mail, MoonStar, Plus, Printer, Scale, Sparkles, UserX, WifiOff, X, type LucideIcon,
} from "lucide-react";
import { t, setLanguage, languageChoice } from "@/i18n";
import { actions, useApp } from "@/store";
import { ACCENTS, CUSTOM_ID, HUE_MAX, HUE_MIN, MONO_ID, customAccent, gradient, hueColor } from "@/theme";
import { SKINS, skinPreview } from "@/skins";
import { isDesktopApp, PORTABLE } from "@/system";
import { downloadVault } from "@/vaultfile";
import { saveTextFile, pickTextFile } from "@/system";
import { BIN_DAYS, addEntries, changeMasterPassword, exportBackup, getVault, importBackup, eraseVault, kdfName } from "@/vault";
import { readExport, splitNew, toCsv, toEntry, type Found } from "@/import";
import { EntryBadge } from "~/pages/vault";
import { strength } from "@/crypto";
import { checkForUpdate, installUpdate, useUpdates } from "@/updates";
import { cleanLabel, forgetStick, listDrives, setupStick, sizeLabel, syncStick, usbAvailable, useUsbSync, type Drive } from "@/usb";
import { isMac, openLink } from "@/system";
import { Button, Card, Dropdown, Modal, Segment, SectionTitle, Toggle, toast, useConfirm } from "~/components/ui";
import { EmergencySheet } from "~/pages/emergency";
import { useMasterCheck } from "~/components/master-check";
import { useCatalog } from "@/catalog";
import { saveBackup } from "@/backup";
import { canProtectTyping, privateScreenFailed, secureInput, typeNewPrivately, typeOnPrivateScreen, usesPrivateScreen } from "@/protected";
import { WhatsNew } from "~/App";
import appIcon from "~/assets/app-icon.png";
import beepinho from "~/assets/beepinho.png";
import stickIcon from "~/assets/usb-stick.png";
import pkg from "../../package.json";

const VERSION = pkg.version;
const SUPPORT_EMAIL = "beepinhobusiness@hotmail.com";

// A titled card of rows, exactly like Semicolon's Settings
export function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section>
      {title && <SectionTitle>{title}</SectionTitle>}
      <Card className="s-card">{children}</Card>
    </section>
  );
}

// One row: outline icon in the theme color, label (with an optional gray line under it), control on the right
export function Row({ icon: Icon, label, sub, children, onClick, danger }: {
  icon: LucideIcon; label: React.ReactNode; sub?: string; children?: React.ReactNode; onClick?: () => void; danger?: boolean;
}) {
  return (
    <div className={`s-row ${onClick ? "tap" : ""} ${danger ? "danger" : ""}`} onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === "Enter" && onClick() : undefined}>
      <Icon className="s-icon" size={21} strokeWidth={2.1} />
      <div className="s-text">
        <div className="s-name">{label}</div>
        {sub && <div className="s-sub">{sub}</div>}
      </div>
      {children && <div className="s-ctl" onClick={(e) => onClick || e.stopPropagation()}>{children}</div>}
    </div>
  );
}

function UpdateRow() {
  const u = useUpdates();
  const auto = useApp((a) => a.profile.autoUpdate);
  const line =
    u.status === "checking" ? t("Checking…")
    : u.status === "latest" ? t("You have the latest version")
    : u.status === "error" ? t("No update found right now")
    : u.status === "available" ? (u.problem ? t("Couldn't update: {why}", { why: u.problem }) : t("Version {v} is ready", { v: u.version }))
    : u.status === "downloading" ? t("Downloading… {n}%", { n: Math.round(u.progress * 100) })
    : u.status === "restarting" ? t("Restarting…")
    : auto ? t("Asterisk checks for updates when it opens.")
    : t("Asterisk only checks when you press Check now.");
  const busy = u.status === "checking" || u.status === "downloading" || u.status === "restarting";
  return (
    <Row icon={RefreshCw} label={t("Version {v}", { v: VERSION })} sub={line}>
      {u.status === "available" ? (
        <Button size="sm" onClick={() => installUpdate().catch(() => toast(t("Couldn't update. Try again later.")))}>{t("Update")}</Button>
      ) : (
        <Button size="sm" kind="tinted" disabled={busy} onClick={() => checkForUpdate(true)}>{t("Check now")}</Button>
      )}
    </Row>
  );
}

// Account icons published after install: how many this computer has
function IconsRow() {
  const c = useCatalog();
  const n = c?.icons.length ?? 0;
  return (
    <Row
      icon={Images}
      label={t("Account icons")}
      sub={n ? t("{n} icons from beepinho, checked and signed. They arrive with update checks.", { n }) : t("New account logos arrive with update checks.")}
    />
  );
}

export function Settings() {
  const profile = useApp((s) => s.profile);
  const set = actions.updateProfile;
  const confirm = useConfirm();
  // Sensitive actions ask for the master password again (see master-check.tsx)
  const master = useMasterCheck();
  const [customOpen, setCustomOpen] = useState(false);
  const skinHasLight = !!SKINS.find((s) => s.id === profile.skin)?.light;
  const [newsOpen, setNewsOpen] = useState(false);
  const [usbOpen, setUsbOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [info, setInfo] = useState<"privacy" | "support" | "terms" | null>(null);
  const usb = useUsbSync();

  const LANGS: { id: string; label: string }[] = [
    { id: "", label: t("Automatic") }, { id: "en", label: "English" }, { id: "fr", label: "Français" },
    { id: "pt", label: "Português" }, { id: "de", label: "Deutsch" }, { id: "es", label: "Español" },
  ];

  const doExport = () => master.ask(t("Type your master password to save a backup."), saveBackup);
  const doImport = () => master.ask(t("Type your master password to replace your vault with a backup."), pickBackup);
  // Export: every account in a file other password managers can read. It is not encrypted,
  // so it asks for the master password and says so plainly before saving.
  const doCsv = () => master.ask(t("Type your master password to export your accounts."), () =>
    confirm.ask(
      t("Export your accounts unprotected?"),
      t("Export"),
      async () => {
        const list = getVault().entries;
        if (!list.length) return toast(t("There are no accounts to export yet"));
        if (await saveTextFile("asterisk-export.csv", toCsv(list))) toast(t("Accounts exported. Delete the file when you're done with it."));
      },
      t("The file holds every account and password as plain text: anyone who opens it can read them. Use it to move to another password manager, then delete it and empty the bin. Documents aren't in it."),
    ));
  const pickBackup = async () => {
    const text = await pickTextFile();
    if (!text) return;
    try {
      const file = JSON.parse(text);
      if (file?.v !== 1 || !file.salt || !file.iv || !file.data) throw new Error("bad-file");
    } catch { return toast(t("That file isn't an Asterisk backup")); }
    // Restoring replaces everything, so it asks first
    confirm.ask(
      t("Replace your vault with this backup?"),
      t("Replace"),
      async () => {
        try { await importBackup(text); toast(t("Backup loaded — unlock it with its master password")); }
        catch { toast(t("Couldn't restore that backup")); }
      },
      t("Every account in Asterisk now is replaced by the ones in the backup. You'll need the backup's master password to open it."),
    );
  };

  const custom = customAccent(profile.customHues, null);
  const themeName = profile.accentId === CUSTOM_ID ? t("Custom") : t(ACCENTS.find((a) => a.id === profile.accentId)?.name ?? "");

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div className="grow">
          <h1 className="title">{t("Settings")}</h1>
        </div>
      </header>

      <div className="settings-cols">
        {/* ---------- left: how it looks, and safety ---------- */}
        <div className="stack">
          <Group title={t("Appearance")}>
            <div className="s-block">
              <Segment
                options={[
                  { id: "system", label: t("Auto"), icon: Monitor },
                  { id: "light", label: t("Light"), icon: Sun },
                  { id: "dark", label: t("Dark"), icon: Moon },
                ]}
                value={profile.skin && !skinHasLight ? "dark" : profile.appearance}
                onChange={(appearance) => set(skinHasLight ? { appearance } : { appearance, skin: "" }) /* Light or Auto leaves a special theme that is always dark; Rainbow has both looks */}
              />
            </div>
            <div className="s-block">
              <div className="s-label">
                <span>{t("Theme color")}</span>
                <span className="s-value">{profile.skin ? "" : themeName}</span>
              </div>
              <div className="swatches">
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    className={`swatch ${!profile.skin && profile.accentId === a.id ? "on" : ""}`}
                    style={{ background: a.id === MONO_ID ? "linear-gradient(135deg, #ffffff 50%, #111114 50%)" : gradient(a.colors, a.colors.length > 2 ? 90 : 135) }}
                    onClick={() => set({ accentId: a.id, skin: "" })}
                    title={t(a.name)}
                    aria-label={t("{name} theme", { name: t(a.name) })}
                  >
                    {!profile.skin && profile.accentId === a.id && <Check size={18} strokeWidth={3.2} color={a.id === MONO_ID ? "#8E8E93" : undefined} />}
                  </button>
                ))}
                <button
                  className={`swatch ${!profile.skin && profile.accentId === CUSTOM_ID ? "on" : ""}`}
                  style={{ background: "conic-gradient(from 0deg, #ff6b6b, #ffd93d, #6bcb77, #4d96ff, #c77dff, #ff6b6b)" }}
                  onClick={() => { if (!profile.skin && profile.accentId === CUSTOM_ID) setCustomOpen((v) => !v); else { set({ accentId: CUSTOM_ID, skin: "" }); setCustomOpen(true); } }}
                  title={t("Custom")}
                  aria-label={t("Custom")}
                >
                  {!profile.skin && profile.accentId === CUSTOM_ID && <Check size={18} strokeWidth={3.2} />}
                </button>
              </div>
              {/* the two colour sliders: only after you press the Custom circle, not every time Settings opens */}
              {!profile.skin && profile.accentId === CUSTOM_ID && customOpen && (
                <div className="custom-box">
                  <div className="custom-preview" style={{ background: gradient(custom.colors) }} />
                  {([0, 1] as const).map((i) => (
                    <label key={i} className="hue-row">
                      <span>{i === 0 ? t("First color") : t("Second color")}</span>
                      <div className="hue-rail">
                      <i className="rb" />
                      <input
                        type="range"
                        min={HUE_MIN}
                        max={HUE_MAX}
                        value={Math.min(HUE_MAX, Math.max(HUE_MIN, profile.customHues[i]))}
                        style={{ ["--thumb-c" as string]: hueColor(profile.customHues[i]) } as React.CSSProperties}
                        onChange={(e) => {
                          const next: [number, number] = [...profile.customHues];
                          next[i] = Number(e.target.value);
                          set({ customHues: next, customColors: null });
                        }}
                      />
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>
            {/* Special themes: a painted background with its own colours. A colour circle above goes back to the normal look. */}
            <div className="s-block">
              <div className="s-label">
                <span>{t("Special themes")}</span>
                <span className="s-value">{t(SKINS.find((s) => s.id === profile.skin)?.name ?? "")}</span>
              </div>
              <div className="skin-tiles">
                {SKINS.map((s) => (
                  <button
                    key={s.id}
                    className={`skin-tile ${profile.skin === s.id ? "on" : ""}`}
                    style={{ backgroundColor: s.bg, backgroundImage: `url(${skinPreview(s.id)})` }}
                    onClick={() => set({ skin: profile.skin === s.id ? "" : s.id })}
                    aria-pressed={profile.skin === s.id}
                  >
                    <i style={{ background: s.gradient, color: s.colors[0] }} />
                    <b>{t(s.name)}</b>
                  </button>
                ))}
              </div>
              {profile.skin && <p className="helper skin-note">{skinHasLight ? t("Rainbow follows Light and Dark. Moving glow switches its movement on or off.") : t("Special themes are always dark. Moving glow switches their movement on or off.")}</p>}
            </div>
            {/* its own block, like the theme switch: three words fit in every language */}
            {!profile.skin && <div className="s-block">
              <div className="s-label">
                <span>{t("Background glow")}</span>
              </div>
              <Segment
                options={[{ id: "vivid", label: t("Vivid") }, { id: "soft", label: t("Soft") }, { id: "off", label: t("Off") }]}
                value={profile.glow}
                onChange={(glow) => set({ glow })}
              />
            </div>}
            {(profile.skin || profile.glow !== "off") && (
              <Row icon={Waves} label={t("Moving glow")}>
                <Toggle value={profile.movingGlow} onChange={(movingGlow) => set({ movingGlow })} label={t("Moving glow")} />
              </Row>
            )}
            <Row icon={Layers} label={t("Transparency")} sub={t("Off: panels are solid, so nothing shows through them.")}>
              <Toggle value={!profile.solidGlass} onChange={(on) => set({ solidGlass: !on })} label={t("Transparency")} />
            </Row>
          </Group>

          <Group title={t("Backup")}>
            {!PORTABLE && (
              <Row icon={Trash2} label={t("Recently deleted")} sub={t("Deleted accounts and documents stay {n} days, so they can be put back. Off: deleting is final straight away.", { n: BIN_DAYS })}>
                <Toggle value={profile.keepDeleted} onChange={(keepDeleted) => set({ keepDeleted })} label={t("Recently deleted")} />
              </Row>
            )}
            <Row icon={Download} label={t("Save an encrypted backup")} sub={t("Your accounts in one file you can restore on another computer. Useless without your master password. Documents aren't in it; your USB stick carries those.")} onClick={doExport}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            {!PORTABLE && (
              <Row icon={Upload} label={t("Restore from a backup")} onClick={doImport}>
                <ChevronRight size={17} className="s-chev" />
              </Row>
            )}
            <Row icon={FileInput} label={t("Import from another password manager")} sub={t("Brings in the accounts from a file saved by Chrome, Bitwarden, 1Password, KeePass and others.")} onClick={() => setImportOpen(true)}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            <Row icon={FileOutput} label={t("Export to another password manager")} sub={t("Saves your accounts as a CSV file other password managers can read. The file isn't encrypted.")} onClick={doCsv}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            <Row
              icon={Shield}
              label={PORTABLE ? t("Everything stays on your USB stick") : t("Everything stays on your computer")}
              sub={PORTABLE ? t("Saved only in your vault file. We don't collect any data.") : t("Saved only on this computer. We don't collect any data.")}
            />
          </Group>
        </div>

        {/* ---------- right: language, USB stick, about ---------- */}
        <div className="stack">
          {!PORTABLE && (
            <Group title={t("Language")}>
              <Row icon={Globe} label={t("Language")} sub={t("Asterisk follows your computer unless you choose one.")}>
                <Dropdown
                  label={t("Language")}
                  value={languageChoice}
                  minWidth={150}
                  options={LANGS.map((l) => ({ value: l.id, label: l.label }))}
                  onChange={(language) => { if (language !== languageChoice) setLanguage(language); }}
                />
              </Row>
            </Group>
          )}

          {usbAvailable && (
            <Group title={t("USB stick")}>
              {profile.usbSticks.map((stick) => {
                const st = usb[stick.id];
                return (
                  <Row
                    key={stick.id}
                    icon={Usb}
                    label={stick.name}
                    sub={
                      st?.state === "synced" ? t("Plugged in and up to date.")
                      : st?.state === "error" ? t("Couldn't update the stick: {why}", { why: st.problem ?? "" })
                      : t("Not plugged in. It updates by itself when you plug it in.")
                    }
                  >
                    <button
                      className="ghost-btn"
                      title={t("Stop updating this stick")}
                      aria-label={t("Stop updating this stick")}
                      onClick={() => confirm.ask(t("Stop updating {name}?", { name: stick.name }), t("Stop"), async () => { forgetStick(stick.id); }, t("The stick keeps what is on it. This computer just stops copying changes to it."))}
                    >
                      <X size={17} strokeWidth={2.3} />
                    </button>
                  </Row>
                );
              })}
              <Row
                icon={profile.usbSticks.length ? Plus : Usb}
                label={profile.usbSticks.length ? t("Set up another stick") : t("Set up a USB stick")}
                sub={profile.usbSticks.length ? undefined : t("Erases a stick, then puts Asterisk and an encrypted copy of your vault on it. Afterwards your changes are copied to it automatically.")}
                onClick={() => master.ask(t("Type your master password to set up a USB stick."), () => setUsbOpen(true))}
              >
                <ChevronRight size={17} className="s-chev" />
              </Row>
            </Group>
          )}

          <Group title={t("About")}>
            {isDesktopApp && <UpdateRow />}
            {!PORTABLE && (
              <Row icon={Sparkles} label={t("What's new")} onClick={() => setNewsOpen(true)}>
                <ChevronRight size={17} className="s-chev" />
              </Row>
            )}
            {isDesktopApp && <IconsRow />}
            {isDesktopApp && (
              <Row
                icon={WifiOff}
                label={t("Check for updates automatically")}
                sub={profile.autoUpdate ? t("The only time Asterisk goes online. Switch it off to stay fully offline.") : t("Asterisk never goes online by itself.")}
              >
                <Toggle value={profile.autoUpdate} onChange={(autoUpdate) => set({ autoUpdate })} label={t("Check for updates automatically")} />
              </Row>
            )}
            <Row icon={Shield} label={t("Privacy Policy")} onClick={() => setInfo("privacy")}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            <Row icon={Scale} label={t("Terms of Use")} sub={t("Asterisk is provided as is. You are responsible for your passwords and backups.")} onClick={() => setInfo("terms")}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            <Row icon={LifeBuoy} label={t("Contact & Support")} sub={SUPPORT_EMAIL} onClick={() => setInfo("support")}>
              <ChevronRight size={17} className="s-chev" />
            </Row>
            {!PORTABLE && (
              <Row icon={Coffee} label={t("Buy me a coffee")} sub={t("Asterisk is free. If you like it, you can support it here.")} onClick={() => openLink("https://buymeacoffee.com/beepinho")}>
                <ExternalLink size={16} className="s-chev" />
              </Row>
            )}
          </Group>

          <Group>
            <Row
              icon={Trash2}
              danger
              label={<span style={{ color: "var(--danger)" }}>{t("Erase the vault")}</span>}
              sub={t("Delete every account on this computer. This can't be undone.")}
              onClick={() => master.ask(t("Type your master password to erase the vault."), () => confirm.ask(t("Erase everything?"), t("Erase"), () => eraseVault().then(() => toast(t("Vault erased"))), t("Every saved account will be permanently deleted from this computer.")))}
            />
          </Group>

          <div className="made-by">
            <img src={appIcon} alt="" width={40} height={40} style={{ borderRadius: 10 }} />
            <div>
              <div style={{ fontWeight: 800, fontFamily: "var(--font-title)", fontSize: 15 }}>Asterisk {VERSION}{PORTABLE ? " Portable" : ""}</div>
              <div className="muted" style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>
                {t("Made by beepinho")}
                <img src={beepinho} alt="" width={18} height={18} style={{ borderRadius: 5 }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <WhatsNew open={newsOpen} onClose={() => setNewsOpen(false)} />
      {usbOpen && <UsbSheet onClose={() => setUsbOpen(false)} />}
      {importOpen && <ImportSheet onClose={() => setImportOpen(false)} />}
      <PrivacySheet open={info === "privacy"} onClose={() => setInfo(null)} />
      <TermsSheet open={info === "terms"} onClose={() => setInfo(null)} />
      <SupportSheet open={info === "support"} onClose={() => setInfo(null)} />
      {confirm.node}
      {master.node}
    </div>
  );
}

export function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const s = strength(next);
  // nothing typed here lingers once the sheet is closed
  useEffect(() => { if (!open) { setCurrent(""); setNext(""); setConfirm(""); setErr(""); } }, [open]);

  const submit = async () => {
    setErr("");
    if (next.length < 12 || s < 3) return setErr(t("Use at least 12 characters. A few random words work well, like river-copper-lantern-7."));
    if (next !== confirm) return setErr(t("The two passwords don't match."));
    try {
      await changeMasterPassword(current, next);
      toast(t("Master password changed"));
      setCurrent(""); setNext(""); setConfirm(""); onClose();
    } catch { setErr(t("Your current master password is wrong.")); }
  };

  // Protected typing. Windows: all three are typed on the private screen. Mac: secure input
  // while one of the three boxes has the cursor.
  const protect = useApp((a) => a.profile.protectedTyping) && canProtectTyping;
  const [noPrivate, setNoPrivate] = useState(privateScreenFailed());
  const privately = protect && usesPrivateScreen && !noPrivate;
  const guard = protect ? { onFocus: () => secureInput(true), onBlur: () => secureInput(false) } : {};
  useEffect(() => { if (protect && !open) secureInput(false); }, [protect, open]);
  const changePrivately = async () => {
    setErr("");
    const cur = await typeOnPrivateScreen("", { title: t("Current master password"), sub: t("Enter your master password."), button: t("Continue") });
    if (!cur.ok) { if (cur.why === "failed") setNoPrivate(true); return; }
    const next = await typeNewPrivately((p) => (p.length < 12 || strength(p) < 3 ? t("Too short or too simple. Use at least 12 characters.") : ""));
    if (!next.ok) { if (next.why === "failed") setNoPrivate(true); return; }
    try { await changeMasterPassword(cur.value, next.value); toast(t("Master password changed")); onClose(); }
    catch { setErr(t("Your current master password is wrong.")); }
  };

  if (privately) return (
    <Modal open={open} title={t("Change master password")} onClose={onClose}>
      <p className="helper" style={{ margin: 0 }}>{t("You type your current master password, then the new one twice, on the private screen.")}</p>
      {err && <div className="lock-error">{err}</div>}
      <Button block icon={Check} onClick={changePrivately}>{t("Change password")}</Button>
    </Modal>
  );

  return (
    <Modal open={open} title={t("Change master password")} onClose={onClose}>
      <div className="pw-field"><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder={t("Current master password")} autoComplete="off" {...guard} /></div>
      <div className="pw-field" style={{ marginTop: 10 }}><input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder={t("New master password")} autoComplete="off" {...guard} /></div>
      {next && <div className="pw-bars" style={{ marginTop: 8 }}>{[0, 1, 2, 3].map((i) => <span key={i} className={i < s ? `on s${s}` : ""} />)}</div>}
      <div className="pw-field" style={{ marginTop: 10 }}><input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={t("Confirm new master password")} autoComplete="off" {...guard} /></div>
      {err && <div className="lock-error">{err}</div>}
      <Button block icon={Check} onClick={submit}>{t("Change password")}</Button>
    </Modal>
  );
}

// Pick a USB stick, confirm, erase it, and install Asterisk and the encrypted vault on it
// Import from another password manager: choose the file, see what was found, bring it in.
function ImportSheet({ onClose }: { onClose: () => void }) {
  const [found, setFound] = useState<{ fresh: Found[]; known: number } | null>(null);
  const [step, setStep] = useState<"pick" | "look" | "done">("pick");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const choose = async () => {
    const text = await pickTextFile(".csv,text/csv,text/plain");
    if (text === null) return;
    const list = readExport(text);
    if (!list) return setErr(t("That file doesn't look like a list of accounts. Export your passwords as a CSV file and choose that one."));
    setErr("");
    setFound(splitNew(list, getVault().entries));
    setStep("look");
  };
  const bring = async () => {
    if (!found) return;
    setBusy(true);
    const ok = await addEntries(found.fresh.map(toEntry));
    setBusy(false);
    if (!ok) return setErr(t("Couldn't save the accounts. Nothing was brought in."));
    setStep("done");
  };
  const n = found?.fresh.length ?? 0;
  return (
    <Modal open title={t("Import accounts")} onClose={onClose}>
      {step === "pick" && (
        <>
          <p className="helper" style={{ margin: 0 }}>
            {t("In your other password manager, look for Export and save your passwords as a CSV file. Then choose that file here. Asterisk only reads it, on this computer.")}
          </p>
          {err && <div className="lock-error">{err}</div>}
          <Button block icon={FileInput} onClick={choose}>{t("Choose the file")}</Button>
        </>
      )}
      {step === "look" && found && (
        <>
          <p className="helper" style={{ margin: 0 }}>
            {n === 0 ? t("Every account in that file is already in your vault.") : n === 1 ? t("1 account found.") : t("{n} accounts found.", { n })}
            {found.known > 0 && n > 0 && <> {found.known === 1 ? t("1 more is already in your vault and is left out.") : t("{n} more are already in your vault and are left out.", { n: found.known })}</>}
          </p>
          {n > 0 && (
            <div className="s-list">
              {found.fresh.slice(0, 200).map((f, i) => {
                const e = toEntry(f);
                return (
                  <div key={i} className="s-row">
                    <EntryBadge entry={e} />
                    <div className="s-text"><div className="s-name">{f.name}</div>{f.username && <div className="s-sub">{f.username}</div>}</div>
                  </div>
                );
              })}
            </div>
          )}
          {err && <div className="lock-error">{err}</div>}
          {n > 0
            ? <Button block icon={Download} onClick={bring} disabled={busy}>{busy ? t("Working…") : n === 1 ? t("Bring in 1 account") : t("Bring in {n} accounts", { n })}</Button>
            : <Button block onClick={onClose}>{t("Done")}</Button>}
        </>
      )}
      {step === "done" && (
        <>
          <p className="helper" style={{ margin: 0 }}>
            {n === 1 ? t("1 account is now in your vault.") : t("{n} accounts are now in your vault.", { n })}
          </p>
          <p className="helper" style={{ margin: 0 }}>
            {t("Now delete the file you exported, and empty the bin: it holds every password unprotected, readable by anyone who opens it.")}
          </p>
          <Button block icon={Check} onClick={onClose}>{t("Done")}</Button>
        </>
      )}
    </Modal>
  );
}


// The stick's own icon (the one Windows and macOS show for it), with a check mark once it is
// ready, or a red cross when setting it up failed
function StickIcon({ done, failed }: { done?: boolean; failed?: boolean }) {
  return (
    <span className="usb-stick-ic">
      <img src={stickIcon} alt="" draggable={false} />
      {done && <span className="usb-stick-ok"><Check size={18} strokeWidth={3.2} /></span>}
      {failed && <span className="usb-stick-ok bad"><X size={18} strokeWidth={3.2} /></span>}
    </span>
  );
}

// A file name inside a sentence, shown as a small chip
function withFile(text: string, file: string) {
  const [a, b = ""] = text.split("{file}");
  return <>{a}<code className="usb-file">{file}</code>{b}</>;
}

function UsbSheet({ onClose }: { onClose: () => void }) {
  const confirm = useConfirm();
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [step, setStep] = useState<"pick" | "working" | "done" | "failed">("pick");
  const [chosen, setChosen] = useState<Drive | null>(null);
  const [problem, setProblem] = useState("");
  const [label, setLabel] = useState("ASTERISK");

  // While this sheet is waiting for you to pick, it keeps looking, so a stick shows up by itself
  useEffect(() => {
    if (step !== "pick") return;
    let live = true;
    const look = () => listDrives().then((d) => live && setDrives(d)).catch(() => live && setDrives([]));
    look();
    const timer = window.setInterval(look, 2500);
    return () => { live = false; window.clearInterval(timer); };
  }, [step]);

  const start = async (drive: Drive, erase: boolean) => {
    setChosen(drive); setStep("working"); setProblem("");
    try { setChosen(await setupStick(drive, erase, label)); setStep("done"); }
    catch (e) { setProblem(String((e as any)?.message ?? e).slice(0, 300)); setStep("failed"); }
  };

  const ask = (drive: Drive) =>
    confirm.ask(
      t("Erase \"{name}\"?", { name: drive.name }),
      t("Erase and set up"),
      async () => { start(drive, true); },
      t("Everything on this stick ({size}) will be permanently deleted. Check that it is the right one.", { size: sizeLabel(drive.size) || t("unknown size") }),
    );

  return (
    <Modal open title={t("Set up a USB stick")} onClose={step === "working" ? () => {} : onClose}>
      {step === "pick" && (
        drives?.length ? (
          <>
            <p className="usb-lead">{t("Choose the stick to set up. Everything on it will be erased.")}</p>
            <label className="usb-name">
              <span>{t("Name")}</span>
              <input className="field" value={label} onChange={(e) => setLabel(cleanLabel(e.target.value))} placeholder="ASTERISK" spellCheck={false} maxLength={11} />
            </label>
            <div className="usb-list">
              {drives.map((d) => (
                <button key={d.id} className="platform-row" onClick={() => ask(d)}>
                  <span className="usb-ic"><Usb size={19} strokeWidth={2.2} /></span>
                  <span className="grow">
                    <div>{d.name}</div>
                    <div className="usb-sub">{[sizeLabel(d.size), !d.readable ? t("can't be read, erasing repairs it") : d.stick ? t("already has Asterisk on it") : ""].filter(Boolean).join(" · ")}</div>
                  </span>
                  <ChevronRight size={17} className="s-chev" />
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="usb-state usb-wait">
            <span className="usb-big"><Usb size={26} strokeWidth={2.2} /></span>
            <b>{drives === null ? t("Looking for a USB stick…") : t("Plug in a USB stick")}</b>
            <p>{t("It shows up here by itself. Large external drives are never listed.")}</p>
          </div>
        )
      )}

      {step === "working" && (
        <div className="usb-state">
          <StickIcon />
          <b>{t("Setting up {name}…", { name: chosen?.name ?? "" })}</b>
          <p>{isMac ? t("This takes a moment. Don't unplug the stick.") : t("This takes a moment. Don't unplug the stick. If Windows asks for permission to format it, choose Yes.")}</p>
        </div>
      )}

      {step === "done" && (
        <>
          <div className="usb-state">
            <StickIcon done />
            <b>{t("Your stick is ready")}</b>
            <p>{t("Checked: everything on the stick is correct. It updates by itself whenever it is plugged in.")}</p>
          </div>
          <ol className="usb-steps">
            <li><span className="usb-n"><b>1</b></span><span>{withFile(t("Open {file} on the stick, on any computer."), "Asterisk.html")}</span></li>
            <li><span className="usb-n"><b>2</b></span><span>{withFile(t("Choose \"Open my vault file\" and pick {file}"), "asterisk-vault.json")}</span></li>
            <li><span className="usb-n"><b>3</b></span><span>{t("Enter your master password.")}</span></li>
          </ol>
          <div className="usb-notes">
            <div><History size={15} strokeWidth={2.2} /><span>{t("The last 3 days of changes are kept in \"Older copies\".")}</span></div>
            {/* Windows reads a stick's icon only when it is plugged in (Asterisk's attempts to make
                it look again didn't work), so it says how to see the new one */}
            {!isMac && <div><Usb size={15} strokeWidth={2.2} /><span>{t("Unplug the stick and plug it back in to see its icon.")}</span></div>}
          </div>
          <Button block icon={Check} onClick={onClose}>{t("Done")}</Button>
        </>
      )}

      {step === "failed" && (
        <>
          <div className="usb-state">
            <StickIcon failed />
            <b>{t("The stick wasn't set up")}</b>
            <p>{t("Something interrupted it. Keep the stick plugged in until it's done, then try again.")}</p>
            {problem && <span className="usb-problem">{problem}</span>}
          </div>
          <Button block icon={RefreshCw} onClick={() => { setDrives(null); setStep("pick"); }}>{t("Try again")}</Button>
          {chosen?.readable && (
            <button className="usb-link" onClick={() => start(chosen, false)}>{t("Install without erasing")}</button>
          )}
        </>
      )}
      {confirm.node}
    </Modal>
  );
}

// The privacy policy, right in the app
function PrivacySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const points: [LucideIcon, string, string][] = [
    [HardDrive, t("Saved on your computer"), t("Your accounts, passwords, notes, icons and documents are saved only in encrypted form on this computer. Nothing is uploaded, and nobody but you can read them.")],
    [UserX, t("No account, no tracking"), t("Asterisk has no account, no ads and no analytics. We don't collect any data about you, and we never see your master password or your vault.")],
    [RefreshCw, t("Updates"), t("Asterisk checks GitHub for new versions. Only the request itself is sent, nothing about you or your data.")],
    [Images, t("Account icons"), t("New account logos come from the same place as updates and are signed by beepinho. Only the request itself is sent; switch off automatic update checks and nothing is fetched.")],
    [Download, t("Backups and USB sticks"), t("A backup file or a USB copy is only made when you choose to. Both are encrypted, and you decide where to keep them.")],
  ];
  return (
    <Modal open={open} title={t("Privacy Policy")} onClose={onClose} wide>
      <div className="info-list">
        {points.map(([Icon, title, text]) => (
          <div key={title} className="info-item">
            <Icon className="s-icon" size={21} strokeWidth={2.1} />
            <div>
              <div className="s-name">{title}</div>
              <div className="s-sub" style={{ fontSize: 13.5 }}>{text}</div>
            </div>
          </div>
        ))}
      </div>
      <p className="helper" style={{ textAlign: "center", margin: 0 }}>
        {t("Questions? Write to {email}", { email: SUPPORT_EMAIL })}
      </p>
    </Modal>
  );
}

// Terms of use: what Asterisk does and doesn't promise
function TermsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const points: [LucideIcon, string, string][] = [
    [Scale, t("Provided as is"), t("Asterisk is free software, provided \"as is\" and \"as available\", without warranties of any kind, express or implied, including fitness for a particular purpose and uninterrupted or error-free operation.")],
    [KeyRound, t("Your passwords are your responsibility"), t("Only you hold your master password. It is never sent or stored anywhere, so it cannot be recovered or reset by anyone, including the developer. If you forget it, the contents of your vault are lost.")],
    [Download, t("Keep your own backups"), t("You are responsible for keeping backups of your vault. The developer has no copy of your data and cannot restore a vault that was lost, deleted, damaged or overwritten.")],
    [Usb, t("USB sticks"), t("Setting up a USB stick erases everything on the stick you choose. You are responsible for choosing the right one and for the safety of the stick afterwards.")],
    [Shield, t("Limitation of liability"), t("To the fullest extent permitted by law, the developer is not liable for any loss or damage arising from the use of, or the inability to use, Asterisk, including lost, forgotten, leaked or stolen passwords, lost data, and loss of access to any account. Nothing in these terms limits liability that cannot be limited by law, or the rights you have as a consumer under the law of your country.")],
  ];
  return (
    <Modal open={open} title={t("Terms of Use")} onClose={onClose} wide>
      <div className="info-scroll">
        <div className="info-list">
          {points.map(([Icon, title, text]) => (
            <div key={title} className="info-item">
              <Icon className="s-icon" size={21} strokeWidth={2.1} />
              <div>
                <div className="s-name">{title}</div>
                <div className="s-sub" style={{ fontSize: 13.5 }}>{text}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="helper" style={{ textAlign: "center", margin: 0 }}>
        {t("By using Asterisk you accept these terms. Questions? Write to {email}", { email: SUPPORT_EMAIL })}
      </p>
    </Modal>
  );
}

// Contact: the email address, with a button to write or copy it
function SupportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      toast(t("Email address copied"));
    } catch {
      toast(SUPPORT_EMAIL);
    }
  };
  return (
    <Modal open={open} title={t("Contact & Support")} onClose={onClose}>
      <p className="muted" style={{ margin: 0, textAlign: "center" }}>
        {t("Questions, ideas or found a bug? Send an email and you'll get an answer as soon as possible. Never send your master password or your passwords by email.")}
      </p>
      <div className="email-box">{SUPPORT_EMAIL}</div>
      <div style={{ display: "flex", gap: 10 }}>
        <Button kind="plain" block icon={Copy} onClick={copy}>{t("Copy")}</Button>
        {!PORTABLE && <Button block icon={Mail} onClick={() => openLink(`mailto:${SUPPORT_EMAIL}?subject=Asterisk`)}>{t("Write an email")}</Button>}
      </div>
    </Modal>
  );
}
