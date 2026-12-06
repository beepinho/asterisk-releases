// Two-factor codes (the 6 digits an authenticator app shows), worked out on this computer.
// They come from a secret key and the clock only (RFC 6238), so they need no internet.

export type Totp = { secret: Uint8Array; digits: number; period: number; algorithm: "SHA-1" | "SHA-256" | "SHA-512" };

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32(text: string): Uint8Array | null {
  const clean = text.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  if (!clean || /[^A-Z2-7]/.test(clean)) return null;
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) { bits -= 8; out.push((value >>> bits) & 0xff); }
  }
  return out.length ? new Uint8Array(out) : null;
}

// Accepts what sites give you: the setup key ("JBSW Y3DP ...") or a whole otpauth:// link.
export function parseTotp(input: string): Totp | null {
  const text = input.trim();
  if (!text) return null;
  if (/^otpauth:\/\//i.test(text)) {
    try {
      const q = new URLSearchParams(text.slice(text.indexOf("?") + 1));
      const secret = base32(q.get("secret") ?? "");
      if (!secret) return null;
      const digits = Number(q.get("digits") ?? 6);
      const period = Number(q.get("period") ?? 30);
      const algo = (q.get("algorithm") ?? "SHA1").toUpperCase().replace("-", "");
      return {
        secret,
        digits: digits === 8 ? 8 : 6,
        period: period > 0 && period <= 300 ? period : 30,
        algorithm: algo === "SHA256" ? "SHA-256" : algo === "SHA512" ? "SHA-512" : "SHA-1",
      };
    } catch { return null; }
  }
  const secret = base32(text);
  return secret && secret.length >= 10 ? { secret, digits: 6, period: 30, algorithm: "SHA-1" } : null;
}

export async function totpCode(t: Totp, now = Date.now()): Promise<string> {
  let counter = Math.floor(now / 1000 / t.period);
  const msg = new Uint8Array(8);
  for (let i = 7; i >= 0; i--) { msg[i] = counter & 0xff; counter = Math.floor(counter / 256); }
  const key = await crypto.subtle.importKey("raw", t.secret as unknown as BufferSource, { name: "HMAC", hash: t.algorithm }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg as unknown as BufferSource));
  const at = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[at] & 0x7f) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(bin % 10 ** t.digits).padStart(t.digits, "0");
}

// Seconds until the current code changes
export const totpLeft = (t: Totp, now = Date.now()) => t.period - (Math.floor(now / 1000) % t.period);
