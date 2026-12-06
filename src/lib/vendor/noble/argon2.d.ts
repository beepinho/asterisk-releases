type Opts = { t: number; m: number; p: number; dkLen?: number; asyncTick?: number };
export function argon2id(password: Uint8Array, salt: Uint8Array, opts: Opts): Uint8Array;
export function argon2idAsync(password: Uint8Array, salt: Uint8Array, opts: Opts): Promise<Uint8Array>;
