import { t } from "@/i18n";
import { isDesktopApp, isMac, PORTABLE } from "@/system";

// "Protected typing" (Security tab): other programs can't read the master password while
// it is typed. The two systems do it differently (see secure.rs):
//   Mac      the normal lock screen, with the system's secure input switched on while the
//            password box has the cursor. Nothing looks different.
//   Windows  the password is typed on a private screen that opens for that moment.

export const canProtectTyping = isDesktopApp && !PORTABLE;
// Windows: typing happens on the private screen instead of in the app's own box
export const usesPrivateScreen = canProtectTyping && !isMac && /Windows/i.test(navigator.userAgent);

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

// Mac: secure input on or off. (Off is always safe to call, and is called generously:
// a switch left on would keep other apps from seeing the keyboard.)
export function secureInput(on: boolean) {
  if (!canProtectTyping || !isMac) return;
  call("secure_input", { on }).catch(() => {});
}

// If the private screen couldn't be shown once, the normal box is used until Asterisk is
// started again: nobody must be locked out by a protection that doesn't work on their PC.
let failed = false;
export const privateScreenFailed = () => failed;

// Windows needs a few seconds to set the private screen up the first time. Asking for it
// ahead (when the lock screen appears, or when the protection is switched on) means it
// opens at once when it's needed.
export function warmPrivateScreen() {
  if (!usesPrivateScreen || failed) return;
  call("secure_warm").catch(() => {});
}

export type Typed = { ok: true; value: string } | { ok: false; why: "closed" | "failed" };

// Windows: open the private screen and wait for the master password.
// error: shown on it in red (a wrong password, so the next try starts on the same screen)
// words: for the "type it again" window (its own title, reason and button)
// true while the private screen is open (nothing may restart the page under it)
let open = 0;
export const privateScreenOpen = () => open > 0;

export async function typeOnPrivateScreen(error = "", words?: { title: string; sub: string; button: string }): Promise<Typed> {
  open++;
  try {
    const value = await call<string | null>("secure_prompt", {
      texts: {
        title: words?.title ?? t("Welcome back"),
        sub: words?.sub ?? t("Enter your master password."),
        button: words?.button ?? t("Unlock"),
        hint: t("Protected screen: other apps can't see what you type here."),
        back: t("Esc goes back"),
        caps: t("Caps Lock is on"),
        error,
      },
    });
    return value ? { ok: true, value } : { ok: false, why: "closed" };
  } catch {
    failed = true;
    return { ok: false, why: "failed" };
  } finally {
    open--;
  }
}

// Windows: a NEW master password on the private screen. It is typed twice; `judge` says why
// a password isn't good enough ("" = fine). Closed without one, or the screen failed: not ok.
export async function typeNewPrivately(judge: (password: string) => string): Promise<Typed> {
  let said = "";
  for (;;) {
    const first = await typeOnPrivateScreen(said, { title: t("New master password"), sub: t("At least 12 characters."), button: t("Continue") });
    if (!first.ok) return first;
    said = judge(first.value);
    if (said) continue;
    const again = await typeOnPrivateScreen("", { title: t("Type it again"), sub: t("The same password once more."), button: t("Continue") });
    if (!again.ok) return again;
    if (again.value === first.value) return first;
    said = t("The two passwords don't match.");
  }
}
