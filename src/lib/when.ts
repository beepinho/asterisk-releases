import { locale } from "@/i18n";

// "15 Nov 2026, 14:12" in the app's language
export function when(ts: number): string {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString(locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export const sizeText = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} kB` : `${bytes} B`;
