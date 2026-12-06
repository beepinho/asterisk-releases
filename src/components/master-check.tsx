import { useEffect, useRef, useState } from "react";
import { KeyRound } from "lucide-react";
import { t } from "@/i18n";
import { isMasterPassword, useVault } from "@/vault";
import { Button, Modal } from "~/components/ui";
import { useApp } from "@/store";
import { canProtectTyping, privateScreenFailed, secureInput, typeOnPrivateScreen, usesPrivateScreen } from "@/protected";

// "Type your master password again" before something sensitive: saving a backup, setting
// up a stick, switching a protection off, erasing the vault. An unlocked vault left open
// then can't be emptied or weakened by whoever sits down at it.
//
// A correct answer counts for two minutes, so changing three settings in a row asks once.
// Locking the vault forgets it.
const GRACE_MS = 2 * 60 * 1000;
let checkedAt = 0;
const fresh = () => Date.now() - checkedAt < GRACE_MS && Date.now() >= checkedAt;
// called when the vault locks (App.tsx): the next sensitive action asks again
export const forgetMasterCheck = () => { checkedAt = 0; };

export function useMasterCheck() {
  const [pending, setPending] = useState<{ why: string; then: (pw: string) => void } | null>(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const status = useVault((s) => s.status);
  // "Protected typing" covers this box too (see protected.ts)
  const protect = useApp((a) => a.profile.protectedTyping) && canProtectTyping;
  const [fallback, setFallback] = useState(privateScreenFailed());
  const privately = protect && usesPrivateScreen && !fallback && !privateScreenFailed();
  useEffect(() => { if (protect && !pending) secureInput(false); }, [protect, pending]);
  useEffect(() => { if (status !== "unlocked") setPending(null); }, [status]);
  useEffect(() => { if (pending) { setPw(""); setErr(""); setBusy(false); window.setTimeout(() => input.current?.focus(), 50); } }, [pending]);

  // run `then` now if the password was typed a moment ago, otherwise ask first
  const ask = (why: string, then: () => void) => { if (fresh()) then(); else setPending({ why, then: () => then() }); };
  // for the few actions that need the password itself (the key is made from it): always asks
  const askPw = (why: string, then: (pw: string) => void) => setPending({ why, then });

  // Windows: the private screen asks for it; a wrong one asks again there
  const askPrivately = async () => {
    if (busy || !pending) return;
    let said = "";
    for (;;) {
      const r = await typeOnPrivateScreen(said, { title: t("Master password"), sub: pending.why, button: t("Continue") });
      if (!r.ok) {
        if (r.why === "failed") { setFallback(true); setErr(t("Protected typing couldn't start here. Type your master password in this window instead.")); window.setTimeout(() => input.current?.focus(), 50); }
        return;
      }
      if (await check(r.value)) return;
      said = t("Wrong master password.");
    }
  };

  const submit = async () => {
    if (privately) return askPrivately();
    if (!pw || busy || !pending) return;
    await check(pw);
  };

  const check = async (typed: string): Promise<boolean> => {
    if (!pending) return false;
    setBusy(true); setErr("");
    const ok = await isMasterPassword(typed);
    setPw(""); setBusy(false);
    if (!ok) { setErr(t("Wrong master password.")); input.current?.focus(); return false; }
    checkedAt = Date.now();
    const then = pending.then;
    setPending(null);
    then(typed);
    return true;
  };

  const node = (
    <Modal open={!!pending} title={t("Master password")} onClose={() => setPending(null)}>
      <p className="helper" style={{ margin: 0, textAlign: "center" }}>{pending?.why}</p>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="pw-field">
          <input
            ref={input} type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t("Master password")} autoComplete="off" spellCheck={false}
            {...(protect ? { onFocus: () => secureInput(true), onBlur: () => secureInput(false) } : {})}
            {...(privately ? {
              readOnly: true,
              onMouseDown: (e: React.MouseEvent) => { e.preventDefault(); askPrivately(); },
              onKeyDown: (e: React.KeyboardEvent) => { if (e.key.length === 1 || e.key === "Enter") { e.preventDefault(); askPrivately(); } },
            } : {})}
          />
        </div>
        {err && <div className="lock-error">{err}</div>}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
      <Button block icon={KeyRound} onClick={submit} disabled={(!pw && !privately) || busy}>{busy ? t("Working…") : t("Continue")}</Button>
    </Modal>
  );
  return { ask, askPw, node };
}
