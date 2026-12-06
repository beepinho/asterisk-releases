// Runs the plain-JavaScript Argon2id away from the screen, so the app never freezes
// while a key is being worked out on a computer that can't use the fast version.
import { argon2id } from "./vendor/noble/argon2.js";

self.onmessage = (e: MessageEvent) => {
  const { pw, salt, t, m, p } = e.data as { pw: Uint8Array; salt: Uint8Array; t: number; m: number; p: number };
  const out = argon2id(pw, salt, { t, m, p, dkLen: 32 });
  (self as unknown as { postMessage(x: unknown): void }).postMessage(out);
};
