import { PORTABLE, pickTextFile } from "@/system";
import { useEffect, useRef, useState } from "react";
import { FirstIntro, shouldPlayIntro } from "~/components/first-intro";
import { wasFreshStart } from "@/fresh";
import { Lock, Shield, Eye, EyeOff, FileKey, FolderOpen, FilePlus2, Upload } from "lucide-react";
import { t } from "@/i18n";
import { createVault, importBackup, needsKeyFile, unlock, vaultFileChosen } from "@/vault";
import { findKeyFile, pickKeyFile } from "@/keyfile";
import { canSaveDirect, chooseNewVaultFile, openVaultFile, usePortable } from "@/vaultfile";
import { strength } from "@/crypto";
import { actions, getState, useApp } from "@/store";
import { canProtectTyping, privateScreenFailed, secureInput, typeNewPrivately, typeOnPrivateScreen, usesPrivateScreen } from "@/protected";
import { Button, toast } from "~/components/ui";

// Portable (USB) build: first choose the vault file on the stick, or start a new one
function PickScreen() {
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const open = async (file?: File) => {
    setError("");
    if (!file && !canSaveDirect()) return fileRef.current?.click();
    const ok = await openVaultFile(file);
    if (ok) await vaultFileChosen();
    else if (file) setError(t("That file isn't an Asterisk vault."));
  };
  const create = async () => {
    setError("");
    if (await chooseNewVaultFile()) await vaultFileChosen();
  };

  return (
    <div className="lock-screen">
      <div className="glass lock-card">
        <div className="lock-mark" aria-hidden />
        <h1 className="lock-title">{t("Asterisk Portable")}</h1>
        <p className="lock-sub">{t("Your vault is one encrypted file on your USB stick. Nothing is saved on this computer, and nothing goes online.")}</p>
        <div className="pick-buttons">
          <Button block icon={FolderOpen} onClick={() => open()}>{t("Open my vault file")}</Button>
          <Button block kind="plain" icon={FilePlus2} onClick={create}>{t("Create a new vault")}</Button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { open(e.target.files?.[0]); e.target.value = ""; }} />
        {error && <div className="lock-error">{error}</div>}
        <p className="lock-warn">
          <Shield size={14} strokeWidth={2.4} />
          {t("Only unlock your vault on a computer you trust. A computer with a virus could see what you type.")}
        </p>
      </div>
    </div>
  );
}

// Two moods: first run ("create your vault") and every day after ("unlock").
export function LockScreen({ mode }: { mode: "pick" | "empty" | "locked" }) {
  if (mode === "pick") return <PickScreen />;
  return <PasswordScreen mode={mode} />;
}

// Wrong guesses make the next try wait: nothing for the first three, then 5 s, 10 s, 20 s…
// up to 5 minutes. It stops someone sitting at the keyboard from trying password after
// password. (Remembered across restarts in the installed app.)
const TRIES_KEY = "asterisk-tries";
type Tries = { n: number; until: number };
function readTries(): Tries {
  if (PORTABLE) return { n: 0, until: 0 }; // the stick app writes nothing to the computer
  try {
    const j = JSON.parse(localStorage.getItem(TRIES_KEY) || "");
    if (typeof j.n === "number" && typeof j.until === "number") return j;
  } catch {}
  return { n: 0, until: 0 };
}
let tries: Tries = readTries();
function noteTry(ok: boolean) {
  if (ok) tries = { n: 0, until: 0 };
  else {
    const n = tries.n + 1;
    // (the Security tab's "Slow down wrong guesses" switch; on unless turned off)
    const wait = n < 3 || !getState().profile.slowGuesses ? 0 : Math.min(300, 5 * Math.pow(2, n - 3));
    tries = { n, until: Date.now() + wait * 1000 };
  }
  if (PORTABLE) return;
  try { ok ? localStorage.removeItem(TRIES_KEY) : localStorage.setItem(TRIES_KEY, JSON.stringify(tries)); } catch {}
}
// a clock set backwards must not make the wait endless
const waitLeft = () => Math.max(0, Math.min(300, Math.ceil((tries.until - Date.now()) / 1000)));

function PasswordScreen({ mode }: { mode: "empty" | "locked" }) {
  const creating = mode === "empty";
  const portable = usePortable();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // the logo intro plays before the card shows (first-intro.tsx): on the very first start and
  // each time Asterisk is opened, but not when the lock screen comes back after locking
  const [intro, setIntro] = useState<"off" | "play" | "reveal" | "done">(() => (!PORTABLE && !wasFreshStart() && shouldPlayIntro() ? "play" : "off"));

  // Security tab, "Protected typing" (see protected.ts)
  const protect = useApp((a) => a.profile.protectedTyping) && canProtectTyping;
  // Windows: unlocking is typed on the private screen. If that screen can't be shown, the
  // normal box takes over for the rest of this session, so nobody is locked out by it.
  const [fallback, setFallback] = useState(privateScreenFailed());
  const privately = protect && usesPrivateScreen && !creating && !fallback;
  const privatelyNew = protect && usesPrivateScreen && creating && !fallback;
  // Mac: secure input while a master password box has the cursor, and never left on
  const guard = protect ? { onFocus: () => secureInput(true), onBlur: () => secureInput(false) } : {};
  useEffect(() => {
    if (!protect) return;
    const off = () => secureInput(false);
    window.addEventListener("blur", off);
    document.addEventListener("visibilitychange", off);
    return () => { window.removeEventListener("blur", off); document.removeEventListener("visibilitychange", off); off(); };
  }, [protect]);

  useEffect(() => { input.current?.focus(); }, []);
  // "Create" turning into "Unlock" (a backup was just restored): start the form fresh
  useEffect(() => { setBusy(false); setPw(""); setConfirm(""); setError(""); input.current?.focus(); }, [mode]);

  const [long, setLong] = useState(false);
  const [wait, setWait] = useState(creating ? 0 : waitLeft());
  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setInterval(() => setWait(waitLeft()), 500);
    return () => window.clearInterval(id);
  }, [wait > 0]);

  const s = strength(pw);
  const strengthLabel = [t("Too weak"), t("Weak"), t("Okay"), t("Strong"), t("Very strong")][s];

  // New computer: bring a backup file in instead of starting from nothing.
  // The app then asks for that backup's master password, like any other unlock.
  const restore = async () => {
    if (busy) return;
    setError("");
    const text = await pickTextFile();
    if (!text) return;
    try {
      const file = JSON.parse(text);
      if (file?.v !== 1 || !file.salt || !file.iv || !file.data) throw new Error("bad-file");
    } catch { setError(t("That file isn't an Asterisk backup")); return; }
    setBusy(true);
    try { await importBackup(text); }
    catch { setError(t("Couldn't restore that backup")); setBusy(false); }
  };

  const submit = async () => {
    if (busy) return;
    setError("");
    if (privatelyNew) {
      // the new password is typed (twice) on the private screen
      const typed = await typeNewPrivately((p) => (p.length < 12 || strength(p) < 3 ? t("Too short or too simple. Use at least 12 characters.") : ""));
      if (!typed.ok) {
        if (typed.why === "failed") { setFallback(true); setError(t("Protected typing couldn't start here. Type your master password in this window instead.")); }
        return;
      }
      setBusy(true);
      try { await createVault(typed.value); if (!PORTABLE) actions.updateProfile({ lastUnlockAt: Date.now() }); } catch { setError(t("Couldn't create the vault.")); setBusy(false); }
      return;
    }
    if (creating) {
      // The master password is the real lock on the file, so it has to be a strong one
      if (pw.length < 12 || s < 3) { setError(t("Use at least 12 characters. A few random words work well, like river-copper-lantern-7.")); return; }
      if (pw !== confirm) { setError(t("The two passwords don't match.")); return; }
      setBusy(true);
      try { await createVault(pw); if (!PORTABLE) actions.updateProfile({ lastUnlockAt: Date.now() }); } catch { setError(t("Couldn't create the vault.")); setBusy(false); }
    } else {
      if (privately) { openPrivate(); return; }
      if (!pw || waitLeft() > 0) return;
      await tryUnlock(pw);
    }
  };

  // One try at opening the vault. true = open; otherwise the message that is now on the card.
  const tryUnlock = async (password: string): Promise<true | string> => {
    {
      setBusy(true);
      const slow = window.setTimeout(() => setLong(true), 3000);
      let result: true | string = true;
      try {
        const wrongBefore = tries.n;
        // a vault with a key file: from the plugged-in stick, or the file chosen by hand
        let kf = chosenKey.current;
        if (await needsKeyFile()) {
          if (!kf) kf = await findKeyFile();
          if (!kf) {
            window.clearTimeout(slow); setLong(false); setBusy(false); setWantKey(true);
            const say = t("This vault needs its key file. Plug in the USB stick that holds it, or choose the key file.");
            setError(say);
            return say;
          }
        }
        await unlock(password, kf);
        noteTry(true);
        // for the Security tab: when the vault was opened before this, and how many wrong tries came in between
        if (!PORTABLE) {
          const p = getState().profile;
          actions.updateProfile({ prevUnlockAt: p.lastUnlockAt, lastUnlockAt: Date.now(), lastWrongTries: wrongBefore });
        }
      }
      catch (e) {
        const damaged = (e as Error)?.message === "damaged";
        if (!damaged && (e as Error)?.message !== "no-vault") { noteTry(false); setWait(waitLeft()); }
        result = damaged ? t("The vault file is damaged and can't be opened. Restore a backup or a copy from your USB stick.") : t("Wrong master password.");
        setError(result);
        setBusy(false); setPw(""); input.current?.focus();
      }
      window.clearTimeout(slow); setLong(false);
      return result;
    }
  };

  // The key file, when no plugged-in stick has it: chosen by hand (a spare copy)
  const chosenKey = useRef<string | null>(null);
  const [wantKey, setWantKey] = useState(false);
  const chooseKey = async () => {
    const kf = await pickKeyFile();
    if (!kf) { setError(t("That file isn't an Asterisk key file.")); return; }
    chosenKey.current = kf;
    setError(""); setWantKey(false);
    toast(t("Key file chosen. Now unlock."));
    input.current?.focus();
  };

  // Windows, Protected typing: the private screen asks; a wrong password asks again there
  const asking = useRef(false);
  const openPrivate = async () => {
    if (busy || asking.current || waitLeft() > 0) return;
    asking.current = true;
    setError("");
    try {
      let said = "";
      for (;;) {
        const typed = await typeOnPrivateScreen(said);
        if (!typed.ok) {
          if (typed.why === "failed") {
            setFallback(true);
            setError(t("Protected typing couldn't start here. Type your master password in this window instead."));
            window.setTimeout(() => input.current?.focus(), 50);
          }
          return;
        }
        const result = await tryUnlock(typed.value);
        if (result === true || waitLeft() > 0 || result !== t("Wrong master password.")) return;
        said = result;
      }
    } finally {
      asking.current = false;
    }
  };

  return (
    <div className="lock-screen">
      <div ref={card} className={`glass lock-card${intro === "off" ? "" : " intro"}${intro === "play" ? " intro-hidden" : ""}${intro === "play" || intro === "reveal" ? " intro-nomark" : ""}`}>
        <div className="lock-mark" aria-hidden />
        <h1 className="lock-title">{creating ? t("Create your vault") : t("Welcome back")}</h1>
        <p className="lock-sub">
          {creating
            ? t("Pick a master password. It's the one thing you must remember.")
            : t("Enter your master password.")}
        </p>
        {portable.hasFile && <div className="lock-file mono">{portable.name}</div>}

        <form onSubmit={(e) => { e.preventDefault(); if (!busy) submit(); }}>
          <div className="pw-field">
            <input
              ref={input}
              type={show ? "text" : "password"}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder={t("Master password")}
              autoComplete="off"
              spellCheck={false}
              {...guard}
              {...(privately || privatelyNew ? {
                // nothing is typed in this box: a click or a key opens the private screen
                readOnly: true,
                onMouseDown: (e: React.MouseEvent) => { e.preventDefault(); privately ? openPrivate() : submit(); },
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key.length === 1 || e.key === "Enter") { e.preventDefault(); privately ? openPrivate() : submit(); } },
              } : {})}
            />
            <button type="button" className="pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? t("Hide") : t("Show")}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {creating && !privatelyNew && (
            <>
              {pw && (
                <div className="pw-strength">
                  <div className="pw-bars">
                    {[0, 1, 2, 3].map((i) => <span key={i} className={i < s ? `on s${s}` : ""} />)}
                  </div>
                  <span className="pw-strength-label">{strengthLabel}</span>
                </div>
              )}
              <div className="pw-field" style={{ marginTop: 10 }}>
                <input
                  type={show ? "text" : "password"}
                  value={confirm}
                  {...guard}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder={t("Confirm master password")}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </>
          )}

          {error && <div className="lock-error">{error}</div>}
          {long && <p className="helper" style={{ textAlign: "center", margin: "10px 0 0" }}>{t("Still working. This vault was last saved on a faster computer, so opening it here takes longer this one time.")}</p>}

          {/* lets Enter work from either field */}
          <button type="submit" hidden aria-hidden tabIndex={-1} />
          <Button block onClick={submit} icon={creating ? Shield : Lock} disabled={!creating && wait > 0}>
            {busy ? t("Working…") : creating ? t("Create vault") : wait > 0 ? t("Try again in {n} s", { n: wait }) : t("Unlock")}
          </Button>
        </form>

        {!creating && wantKey && <Button block kind="plain" icon={FileKey} onClick={chooseKey} disabled={busy}>{t("Choose key file")}</Button>}

        {creating && !PORTABLE && (
          <>
            <div className="lock-or"><span>{t("or")}</span></div>
            <Button block kind="plain" icon={Upload} onClick={restore} disabled={busy}>{t("Restore from a backup")}</Button>
          </>
        )}

        {creating && (
          <p className="lock-warn">
            <Shield size={14} strokeWidth={2.4} />
            {t("A forgotten master password can't be recovered. Write it down somewhere safe.")}
          </p>
        )}
      </div>
      {/* after the card, so the card is in place when the intro measures it */}
      {(intro === "play" || intro === "reveal") && (
        <FirstIntro card={card} onReveal={() => setIntro("reveal")} onDone={() => { setIntro("done"); input.current?.focus(); }} />
      )}
    </div>
  );
}
