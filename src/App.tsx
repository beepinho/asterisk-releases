import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { FileText, FingerprintPattern, KeyRound, Lock, Plus, Save, Shield, Settings as Gear, Download } from "lucide-react";
import { t } from "@/i18n";
import { useApplyLook, useLook } from "@/look";
import { findSkin } from "@/skins";
import { SkinBackground } from "~/components/skin-background";
import { hideFromCapture, isDesktopApp, isMac, openLink, PORTABLE } from "@/system";
import { checkSeal, DOWNLOAD_PAGE, rememberSeal } from "@/seal";
import { privateScreenOpen, warmPrivateScreen } from "@/protected";
import { downloadVault, usePortable } from "@/vaultfile";
import { go, requestAdd, useUI, type Page } from "@/ui-state";
import { getVault, useVault, isUnlocked, lock, savesSettled, whenSavingFails } from "@/vault";
import { canStartAfresh, dropShot, fadeDone, hasShot, lockSoftly, messageAfterFreshStart, startAfresh } from "@/fresh";
import { wipeCopiedSecret } from "@/clip";
import { actions, getState, settingsSettled, useApp } from "@/store";
import { installUpdate, setOnIconsChanged, startUpdateChecks, useUpdates } from "@/updates";
import { setOnStickChanged, setOnStickRemoved, syncStick } from "@/usb";
import { Button, Modal, toast, ToastHost } from "~/components/ui";
import { WHATS_NEW } from "@/whats-new";
import { forgetMasterCheck } from "~/components/master-check";
import pkg from "../package.json";
import { WindowControls } from "~/components/window-controls";
import { LockScreen } from "~/pages/lock";
import mark from "~/assets/asterisk-mark.png";
import wordmark from "~/assets/wordmark.png";
import { Vault } from "~/pages/vault";
import { Documents } from "~/pages/documents";
import { Generator } from "~/pages/generator";
import { Settings } from "~/pages/settings";
import { Security } from "~/pages/security";

const NAV: { id: Page; label: string; icon: typeof KeyRound }[] = [
  { id: "vault", label: "Accounts", icon: KeyRound },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "generator", label: "Generator", icon: Shield },
  { id: "security", label: "Security", icon: FingerprintPattern },
  { id: "settings", label: "Settings", icon: Gear },
];

const mod = isMac ? "⌘" : "Ctrl+";
const macApp = isDesktopApp && isMac;
if (macApp) document.documentElement.classList.add("mac-app");
const winApp = isDesktopApp && !isMac && /Windows/i.test(navigator.userAgent);
if (winApp) document.documentElement.classList.add("win-app");

export default function App() {
  useApplyLook();
  const { isDark } = useLook();
  const status = useVault((s) => s.status);
  const { page } = useUI();
  const upd = useUpdates();
  const portable = usePortable();

  // Portable on Safari/Firefox: remind before closing if the newest changes aren't on the stick yet
  useEffect(() => {
    if (!PORTABLE || !portable.dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [portable.dirty]);

  useEffect(() => { setOnIconsChanged(() => toast(t("Account icons updated"))); startUpdateChecks(); }, []);

  // Coming back to the window: if your USB stick was plugged in meanwhile, bring it up to date
  useEffect(() => {
    if (status !== "unlocked") return;
    const onFocus = () => { syncStick(); };
    window.addEventListener("focus", onFocus);
    // ...and a quiet check now and then, so a stick you plug in is updated by itself
    // (Windows has to start a helper for each check, so it looks less often)
    const timer = window.setInterval(() => { if (getState().profile.usbSticks.length) syncStick(); }, isMac ? 20000 : 60000);
    return () => { window.removeEventListener("focus", onFocus); window.clearInterval(timer); };
  }, [status]);

  // keyboard: Ctrl+1..5 to switch, Ctrl+L to lock
  useEffect(() => {
    if (status !== "unlocked") return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= NAV.length) { e.preventDefault(); go(NAV[n - 1].id); }
      else if (e.key.toLowerCase() === "l") { e.preventDefault(); lockSoftly(lock); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status]);

  // auto-lock after idle. It compares clock times instead of counting down, so a computer
  // that slept through the limit locks the moment it wakes up.
  const lastActive = useRef(Date.now());
  useEffect(() => {
    if (status !== "unlocked") return;
    lastActive.current = Date.now();
    const touch = () => { lastActive.current = Date.now(); };
    const check = () => {
      const mins = getState().profile.autoLockMinutes;
      if (mins > 0 && Date.now() - lastActive.current >= mins * 60000) lockSoftly(lock);
    };
    const events = ["mousemove", "keydown", "mousedown", "touchstart", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(check, 5000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      events.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [status]);

  // Lock when the computer sleeps or the screen locks. There is no direct signal for either,
  // so two signs are used: the clock jumping forward (the app wasn't running: sleep), and the
  // window staying hidden for a while (the lock screen or the lid covering it).
  const hideFromCaptureOn = useApp((a) => a.profile.hideFromCapture);
  // Protected typing on Windows: the private screen is made ready as soon as it's switched on
  const protectedTypingOn = useApp((a) => a.profile.protectedTyping);
  useEffect(() => { if (protectedTypingOn) warmPrivateScreen(); }, [protectedTypingOn]);
  const skin = findSkin(useApp((a) => a.profile.skin));
  const movingGlow = useApp((a) => a.profile.movingGlow);
  const lockOnSleep = useApp((a) => a.profile.lockOnSleep);
  const lockOnStickRemoved = useApp((a) => a.profile.lockOnStickRemoved);
  useEffect(() => {
    if (status !== "unlocked" || !lockOnSleep) return;
    let lastTick = Date.now();
    let hiddenSince: number | null = document.hidden ? Date.now() : null;
    const tick = () => {
      const now = Date.now();
      if (now - lastTick > 30000) { lock(); return; } // the ticks stopped: the computer was asleep
      lastTick = now;
      if (hiddenSince !== null && now - hiddenSince > 60000) lock();
    };
    const vis = () => { hiddenSince = document.hidden ? Date.now() : null; };
    const timer = window.setInterval(tick, 5000);
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", vis); };
  }, [status, lockOnSleep]);

  // ...and when a USB stick that was synced is unplugged
  useEffect(() => {
    setOnStickRemoved(() => { if (lockOnStickRemoved && getState().profile.usbSticks.length) { lock(); toast(t("Locked: the USB stick was unplugged")); } });
    return () => setOnStickRemoved(null);
  }, [lockOnStickRemoved]);

  // The app file on a stick wasn't the one this computer put there: say so, and don't let it
  // pass as a small message that disappears
  const [stickChanged, setStickChanged] = useState<{ name: string; restored: boolean } | null>(null);
  useEffect(() => {
    setOnStickChanged((s) => setStickChanged(s));
    return () => setOnStickChanged(null);
  }, []);

  // Hide the window from screen recording (a Security switch; on unless turned off)
  useEffect(() => { hideFromCapture(hideFromCaptureOn); }, [hideFromCaptureOn]);

  // At start: is Asterisk's own program file still the one this computer remembers?
  const [sealChanged, setSealChanged] = useState(false);
  useEffect(() => { checkSeal().then((r) => { if (r === "changed") setSealChanged(true); }); }, []);

  // The panic key: one shortcut that works from any app, locks the vault and puts the window
  // away. Registered only while its switch on the Security tab is on.
  const panicKey = useApp((a) => a.profile.panicKey);
  useEffect(() => {
    if (!isDesktopApp || !panicKey) return;
    const KEYS = "CommandOrControl+Shift+L";
    let gone = false;
    (async () => {
      try {
        const gs = await import("@tauri-apps/plugin-global-shortcut");
        await gs.unregister(KEYS).catch(() => {});
        if (gone) return;
        await gs.register(KEYS, async (e) => {
          if (e.state !== "Pressed") return;
          if (isUnlocked()) lock();
          try { const { getCurrentWindow } = await import("@tauri-apps/api/window"); await getCurrentWindow().minimize(); } catch {}
        });
      } catch {
        toast(t("The panic key couldn't be set. Another app may be using that shortcut."));
      }
    })();
    return () => {
      gone = true;
      import("@tauri-apps/plugin-global-shortcut").then((gs) => gs.unregister(KEYS)).catch(() => {});
    };
  }, [panicKey]);

  // After an update: what changed, once. A fresh install just remembers its version.
  const seenVersion = useApp((a) => a.profile.seenVersion);
  const [showNews, setShowNews] = useState(false);
  useEffect(() => {
    if (status !== "unlocked" || PORTABLE) return;
    if (!seenVersion) { actions.updateProfile({ seenVersion: pkg.version }); return; }
    if (seenVersion !== pkg.version) setShowNews(true);
  }, [status, seenVersion]);
  const closeNews = () => { setShowNews(false); actions.updateProfile({ seenVersion: pkg.version }); };

  // after a fresh start in a special theme, the picture of the old background stays under
  // the new one while that fades in, then it is let go (fresh.ts)
  const [shot, setShot] = useState(hasShot);
  useEffect(() => {
    if (!shot) return;
    const timer = window.setTimeout(() => { setShot(false); dropShot(); }, 700);
    return () => window.clearTimeout(timer);
  }, [shot]);

  // every page opens at its top: the pages share one scrolling area, so without this a long
  // page (Security, Settings) opened as far down as the page before had been scrolled
  const mainRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0; }, [page]);

  // a message from just before the lock is shown again after the fresh start
  useEffect(() => { const say = messageAfterFreshStart(); if (say) window.setTimeout(() => toast(say), 400); }, []);

  // Locking (by button, shortcut or timer) also takes a copied password off the clipboard
  const wasUnlocked = useRef(false);
  // from the lock until the fresh start, the window shows only its background: the lock
  // screen then appears once, on the new page
  const leaving = useRef(false);
  const [, redraw] = useState(0);
  if (status === "unlocked") leaving.current = canStartAfresh;
  const blank = status === "locked" && leaving.current;
  useEffect(() => {
    if (status === "unlocked") wasUnlocked.current = true;
    else if (wasUnlocked.current) {
      wasUnlocked.current = false;
      const wiped = wipeCopiedSecret();
      // ...and the window starts afresh, so what the open vault left in memory is handed back (fresh.ts)
      const stay = () => { leaving.current = false; fadeDone(); redraw((n) => n + 1); };
      if (status === "locked" && leaving.current) {
        startAfresh(
          () => Promise.all([wiped, savesSettled(), settingsSettled()]),
          () => getVault().status === "locked" && !isUnlocked() && !privateScreenOpen(),
          stay,
        );
      } else stay();
    }
    if (status !== "unlocked") forgetMasterCheck();
  }, [status]);

  // If the computer refuses to save the vault, say so instead of looking saved
  useEffect(() => {
    whenSavingFails(() => toast(t("Couldn't save to this computer. Check the disk, then make the change again.")));
  }, []);

  if (status === "loading") return <div className="root" />;

  return (
    <div className="root" style={{ ["--wordmark" as string]: `url(${wordmark})`, ["--mark" as string]: `url(${mark})` } as CSSProperties}>
      {shot && <div className="old-sky" aria-hidden />}
      {skin ? <SkinBackground skin={skin.id} moving={movingGlow} light={!isDark} arriving={shot} /> : <div className="glows" aria-hidden><i /><i /><i /><i /></div>}
      {macApp && <div className="titlebar" data-tauri-drag-region />}
      {winApp && <WindowControls />}

      {blank ? null : status !== "unlocked" ? (
        <LockScreen mode={status} />
      ) : (
        <div className="app">
          <nav className="glass sidebar">
            <div className="brand" data-tauri-drag-region>
              {/* the mark alone, in white or black; the theme colour only glows behind it */}
              <span className="brand-mark" aria-hidden />
              <span className="wordmark" role="img" aria-label="Asterisk" />
            </div>
            <button className="btn btn-primary btn-block new-btn" onClick={requestAdd} title={t("Add account")}>
              <Plus size={18} strokeWidth={2.6} />
              <span className="label">{t("Add account")}</span>
            </button>
            <div style={{ height: 10 }} />
            {NAV.map((n, i) => (
              <button
                key={n.id}
                className={`nav-item ${page === n.id ? "on" : ""}`}
                onClick={() => go(n.id)}
                title={`${t(n.label)} (${mod}${i + 1})`}
              >
                <n.icon size={20} strokeWidth={2.2} />
                <span className="label">{t(n.label)}</span>
                <span className="kbd">{mod}{i + 1}</span>
              </button>
            ))}
            <div className="spacer" />
            {(upd.status === "available" || upd.status === "downloading" || upd.status === "restarting") && (
              <button
                className="update-pill"
                disabled={upd.status !== "available"}
                onClick={() => installUpdate().catch(() => toast(t("Couldn't update. Try again later.")))}
                title={t("Version {v} is ready", { v: upd.version })}
              >
                <Download size={17} strokeWidth={2.4} />
                <span className="label">
                  {upd.status === "available"
                    ? t("Update to {v}", { v: upd.version })
                    : upd.status === "downloading"
                      ? t("Downloading… {n}%", { n: Math.round(upd.progress * 100) })
                      : t("Restarting…")}
                </span>
                {upd.status === "downloading" && <span className="bar" style={{ width: `${upd.progress * 100}%` }} />}
              </button>
            )}
            {PORTABLE && portable.dirty && (
              <button className="update-pill" onClick={downloadVault} title={t("Save the vault file, then put it on your USB stick")}>
                <Save size={17} strokeWidth={2.4} />
                <span className="label">{t("Save vault file")}</span>
              </button>
            )}
            <button className="nav-item lock-item" onClick={() => lockSoftly(lock)} title={`${t("Lock now")} (${mod}L)`}>
              <Lock size={20} strokeWidth={2.2} />
              <span className="label">{t("Lock now")}</span>
              <span className="kbd">{mod}L</span>
            </button>
          </nav>
          <main className="main" ref={mainRef}>
            {page === "vault" && <Vault />}
            {page === "documents" && <Documents />}
            {page === "generator" && <Generator />}
            {page === "security" && <Security />}
            {page === "settings" && <Settings />}
          </main>
        </div>
      )}
      <WhatsNew open={showNews} onClose={closeNews} />
      <Modal open={!!stickChanged && status === "unlocked"} title={t("Your USB stick was changed")} onClose={() => setStickChanged(null)}>
        <p className="helper" style={{ margin: 0 }}>
          {stickChanged?.restored
            ? t("The Asterisk app file on {name} was not the one this computer put there. Asterisk has replaced it with a clean copy. Your vault and documents on the stick were not touched.", { name: stickChanged?.name ?? "" })
            : t("The Asterisk app file on {name} was not the one this computer put there, and it couldn't be replaced. Don't open Asterisk from this stick. Set the stick up again in Settings.", { name: stickChanged?.name ?? "" })}
        </p>
        <p className="helper" style={{ margin: 0 }}>
          {t("If you opened Asterisk from this stick after it was out of your hands, change your master password.")}
        </p>
        <Button block onClick={() => setStickChanged(null)}>{t("OK")}</Button>
      </Modal>
      <Modal open={sealChanged} title={t("Asterisk's files were changed")} onClose={() => setSealChanged(false)}>
        <p className="helper" style={{ margin: 0 }}>
          {t("Something other than an Asterisk update changed this app. Don't type your master password here.")}
        </p>
        <p className="helper" style={{ margin: 0 }}>
          {t("Download a fresh copy of Asterisk and install it over this one. Your vault is not touched: it stays encrypted.")}
        </p>
        <Button block icon={Download} onClick={() => openLink(DOWNLOAD_PAGE)}>{t("Download a fresh copy")}</Button>
        <Button block kind="plain" onClick={() => { rememberSeal(); setSealChanged(false); }}>{t("I reinstalled Asterisk myself")}</Button>
      </Modal>
      <ToastHost />
    </div>
  );
}

// The short list of what changed, after an update
export function WhatsNew({ open, onClose }: { open: boolean; onClose: () => void }) {
  const notes = WHATS_NEW[pkg.version] ?? [];
  return (
    <Modal open={open} title={t("What's new in {v}", { v: pkg.version })} onClose={onClose}>
      {notes.length ? (
        <ul className="whats-new">
          {notes.map((n, i) => <li key={i}>{t(n)}</li>)}
        </ul>
      ) : (
        <p className="helper" style={{ margin: 0 }}>{t("Small fixes and improvements.")}</p>
      )}
      <Button block onClick={onClose}>{t("OK")}</Button>
    </Modal>
  );
}
