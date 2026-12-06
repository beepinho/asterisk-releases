import fr from "./translations/fr.json";
import pt from "./translations/pt.json";
import de from "./translations/de.json";
import es from "./translations/es.json";
import xfr from "./translations/desktop-fr.json";
import xpt from "./translations/desktop-pt.json";
import xde from "./translations/desktop-de.json";
import xes from "./translations/desktop-es.json";
import afr from "./translations/asterisk-fr.json";
import apt from "./translations/asterisk-pt.json";
import ade from "./translations/asterisk-de.json";
import aes from "./translations/asterisk-es.json";

// Asterisk speaks your computer's language (Windows or macOS). The asterisk-*.json files
// hold its own texts; the others are shared with Semicolon.
// Languages we don't have fall back to English. The English text itself is the key.

const DICTS: Record<string, Record<string, string>> = {
  fr: { ...fr, ...xfr, ...afr },
  pt: { ...pt, ...xpt, ...apt },
  de: { ...de, ...xde, ...ade },
  es: { ...es, ...xes, ...aes },
};
export const SUPPORTED = ["en", "fr", "pt", "de", "es"] as const;

const tag = (typeof navigator !== "undefined" && (navigator.languages?.[0] || navigator.language)) || "en";
// A manual language choice (Settings) overrides the computer's language; "" follows the computer.
let override = "";
try { override = localStorage.getItem("asterisk-lang") || ""; } catch {}
const code = (override || tag.slice(0, 2)).toLowerCase();
export const lang: string = (SUPPORTED as readonly string[]).includes(code) ? code : "en";
export const locale: string = override ? override : tag;
// What you picked in Settings: "" (follow the computer) or a language code. The picker shows this.
export const languageChoice: string = (SUPPORTED as readonly string[]).includes(override) ? override : "";

// Change the language and reload so every string updates.
export function setLanguage(code: string) {
  try { if (code) localStorage.setItem("asterisk-lang", code); else localStorage.removeItem("asterisk-lang"); } catch {}
  location.reload();
}

export function t(text: string, vars?: Record<string, string | number>): string {
  let out = (lang !== "en" && DICTS[lang]?.[text]) || text;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

export function tn(n: number, one: string, many: string) {
  return t(n === 1 ? one : many, { n });
}
