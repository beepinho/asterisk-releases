import { disk } from "./setup";
import {
  applyLockStrength, changeMasterPassword, createVault, exportBackup, getVault, importBackup, isMasterPassword, lock,
  deleteEntry, emptyBin, restoreEntry, makeEntry, makeField, needsKeyFile, newKeyFile, readKeyFile, saveEntry, setKeyFile, unlock,
} from "@/vault";
import { actions } from "@/store";
import { checkVault, isLeaked } from "@/health";
import { generatePassword, strength } from "@/crypto";
import { parseCsv, readExport, splitNew, toCsv, toEntry } from "@/import";
import oldest from "./fixtures/pbkdf2-650k.json";
import older from "./fixtures/pbkdf2-2m.json";
import argon from "./fixtures/argon2id-64mb.json";

// Each test uses the app's real code. A test that throws fails; the build then stops.

const VAULT = "asterisk-vault.json";
const PW = "river-stone-42-Blue!";
const FIXTURE_PW = "fixture-Password-123!";

function ok(cond: unknown, what: string) { if (!cond) throw new Error(what); }
async function refuses(run: () => Promise<unknown>, what: string, message?: string) {
  let thrown: Error | null = null;
  try { await run(); } catch (e) { thrown = e as Error; }
  if (!thrown) throw new Error(`${what}: it was accepted`);
  if (message && thrown.message !== message) throw new Error(`${what}: expected "${message}", got "${thrown.message}"`);
}
const file = () => JSON.parse(disk.get(VAULT) || "{}");
const settle = () => new Promise((r) => setTimeout(r, 60));
// (after an unlock the app may quietly move an old vault to the current lock: let it finish)
async function quiet() { for (let i = 0; i < 400; i++) { const a = disk.get(VAULT); await settle(); if (a === disk.get(VAULT) && i > 2) return; } }
function fresh() { lock(); disk.clear(); actions.updateProfile({ strongLock: false }); }
const account = (name: string, password: string) => makeEntry("custom", name, [makeField("Email", false, "ana@example.com"), makeField("Password", true, password)]);

const tests: [string, () => Promise<void>][] = [
  ["a new vault is encrypted and opens with its password", async () => {
    fresh();
    await createVault(PW);
    await saveEntry(account("Netflix", "a-Secret-Nobody-Knows-1!"));
    const text = disk.get(VAULT) || "";
    ok(text.length > 100, "nothing was written");
    ok(!text.includes("Netflix") && !text.includes("a-Secret-Nobody-Knows-1!") && !text.includes("ana@example.com"), "something readable is in the file");
    ok(file().kdf === "argon2id" && file().memoryKiB === 65536, "the vault is not locked with Argon2id 64 MB");
    lock();
    ok(getVault().entries.length === 0, "accounts stayed in memory after locking");
    await unlock(PW);
    ok(getVault().entries.length === 1 && getVault().entries[0].fields[1].value === "a-Secret-Nobody-Knows-1!", "the account did not come back");
  }],
  ["a wrong master password is refused", async () => {
    lock();
    await refuses(() => unlock("river-stone-42-Blue?"), "an almost right password");
    await refuses(() => unlock(""), "an empty password");
    ok(getVault().status === "locked", "the vault is not locked after a wrong try");
  }],
  ["a damaged file is reported as damaged, not as a wrong password", async () => {
    const good = disk.get(VAULT)!;
    disk.set(VAULT, good.slice(0, 40));
    await refuses(() => unlock(PW), "a cut-off file", "damaged");
    const j = JSON.parse(good); j.data = j.data.slice(0, -8) + "AAAAAAA=";
    disk.set(VAULT, JSON.stringify(j));
    await refuses(() => unlock(PW), "a file with changed contents");
    disk.set(VAULT, good);
    await unlock(PW);
  }],
  ["vaults made by older versions still open, and move to the current lock", async () => {
    for (const [name, fixture] of [["PBKDF2 650,000", oldest], ["PBKDF2 2,000,000", older], ["Argon2id 64 MB", argon]] as const) {
      fresh();
      disk.set(VAULT, JSON.stringify(fixture));
      await refuses(() => unlock(PW), `${name}: a wrong password`);
      await unlock(FIXTURE_PW);
      const e = getVault().entries;
      ok(e.length === 2 && e[0].name === "Netflix" && e[0].fields[1].value === "old-Format-Secret-1!" && e[0].notes === "kept" && e[0].fav, `${name}: the accounts are not as they were saved`);
      await quiet();
      ok(file().kdf === "argon2id", `${name}: the vault was not moved to Argon2id`);
      lock();
      await unlock(FIXTURE_PW);
      ok(getVault().entries.length === 2, `${name}: accounts were lost when the lock was renewed`);
    }
  }],
  ["changing the master password: the new one opens, the old one doesn't", async () => {
    fresh();
    await createVault(PW);
    await saveEntry(account("Steam", "keep-Me-Safe-22!"));
    await refuses(() => changeMasterPassword("not-the-current-one", "new-Password-For-Tests-7!"), "a wrong current password");
    await changeMasterPassword(PW, "new-Password-For-Tests-7!");
    lock();
    await refuses(() => unlock(PW), "the old master password");
    await unlock("new-Password-For-Tests-7!");
    ok(getVault().entries[0]?.name === "Steam", "the account is gone after the change");
  }],
  ["a backup restores on a fresh computer", async () => {
    fresh();
    await createVault(PW);
    await saveEntry(account("Twitch", "backup-Me-Please-3!"));
    const backup = (await exportBackup())!;
    fresh();
    await importBackup(backup);
    ok(getVault().status === "locked", "a restored backup must ask for its password");
    await refuses(() => unlock("someone-elses-Password-1!"), "a wrong password on a restored backup");
    await unlock(PW);
    ok(getVault().entries[0]?.fields[1].value === "backup-Me-Please-3!", "the backup's account is missing");
    await refuses(() => importBackup("{\"not\":\"a vault\"}"), "a file that isn't a backup");
  }],
  ["password history and the date a password changed", async () => {
    fresh();
    await createVault(PW);
    const e = account("Reddit", "first-One-111!");
    await saveEntry(e);
    let saved = getVault().entries[0];
    const firstDate = saved.pwAt!;
    ok(firstDate > 0 && !saved.fields[1].prev, "a new account must have a password date and no history");
    await settle();
    await saveEntry({ ...saved, notes: "only the notes changed" });
    saved = getVault().entries[0];
    ok(saved.pwAt === firstDate && !saved.fields[1].prev, "editing the notes must not count as a new password");
    await saveEntry({ ...saved, fields: saved.fields.map((f) => (f.secret ? { ...f, value: "second-One-222!" } : f)) });
    saved = getVault().entries[0];
    ok(saved.fields[1].prev?.[0]?.value === "first-One-111!" && saved.pwAt! > firstDate, "the replaced password was not kept");
    lock(); await unlock(PW);
    ok(getVault().entries[0].fields[1].prev?.[0]?.value === "first-One-111!", "the history did not survive locking");
  }],
  ["Recently deleted: a deleted account can be put back, and is gone after 30 days", async () => {
    fresh();
    actions.updateProfile({ keepDeleted: true });
    await createVault(PW);
    await saveEntry(account("Steam", "steam-Pass-333!"));
    await saveEntry(account("Spotify", "spotify-Pass-444!"));
    const steam = getVault().entries.find((e) => e.name === "Steam")!;
    await deleteEntry(steam.id);
    ok(getVault().entries.length === 1 && getVault().bin.length === 1 && getVault().bin[0].deletedAt! > 0, "the account didn't move to Recently deleted");
    ok(!(disk.get(VAULT) || "").includes("steam-Pass-333!"), "the deleted account is readable in the file");
    lock(); await unlock(PW);
    ok(getVault().bin.length === 1 && getVault().bin[0].name === "Steam", "Recently deleted didn't survive locking");
    await restoreEntry(steam.id);
    ok(getVault().entries.length === 2 && getVault().bin.length === 0 && getVault().entries.some((e) => e.name === "Steam" && !e.deletedAt), "the account didn't come back");
    // one deleted long ago is gone at the next unlock; one deleted today stays
    await deleteEntry(steam.id);
    const spotify = getVault().entries.find((e) => e.name === "Spotify")!;
    await deleteEntry(spotify.id);
    const real = Date.now;
    Date.now = () => real() + 31 * 864e5;
    try { lock(); await unlock(PW); } finally { Date.now = real; }
    ok(getVault().bin.length === 0, "accounts older than 30 days were kept");
    await saveEntry(account("Twitch", "twitch-Pass-555!"));
    await deleteEntry(getVault().entries[0].id);
    await emptyBin();
    ok(getVault().bin.length === 0, "emptying Recently deleted left something");
    // switched off: deleting is final
    actions.updateProfile({ keepDeleted: false });
    await saveEntry(account("Xbox", "xbox-Pass-666!"));
    await deleteEntry(getVault().entries[0].id);
    ok(getVault().bin.length === 0 && getVault().entries.length === 0, "with the setting off, a deleted account was kept");
    actions.updateProfile({ keepDeleted: true });
  }],
  ["Stronger lock on and off: the vault opens both ways", async () => {
    fresh();
    await createVault(PW);
    await saveEntry(account("Apple ID", "strong-Lock-Test-4!"));
    actions.updateProfile({ strongLock: true });
    ok(!(await applyLockStrength("wrong-password-here-1!")), "a wrong password changed the lock");
    ok(await applyLockStrength(PW), "the stronger lock was not applied");
    ok(file().memoryKiB === 262144, "the vault is not at 256 MB");
    lock(); await unlock(PW);
    ok(getVault().entries.length === 1, "the account is gone under the stronger lock");
    actions.updateProfile({ strongLock: false });
    ok(await applyLockStrength(PW), "the normal lock was not restored");
    ok(file().memoryKiB === 65536, "the vault is not back at 64 MB");
    lock(); await unlock(PW);
    ok(getVault().entries.length === 1, "the account is gone after going back");
  }],
  ["key file: the vault needs the password AND the file", async () => {
    fresh();
    await createVault(PW);
    await saveEntry(account("Bank", "key-File-Test-5!"));
    const keyText = newKeyFile();
    const kf = readKeyFile(keyText)!;
    ok(kf && readKeyFile("hello") === null && readKeyFile(JSON.stringify({ "asterisk-key": 1, key: "c2hvcnQ=" })) === null, "key files are not recognised properly");
    ok((await setKeyFile("wrong-password-here-1!", kf)) === "wrong" && !file().kf, "a wrong password switched the key file on");
    ok((await setKeyFile(PW, kf)) === "ok", "the key file could not be switched on");
    ok(file().kf === 1 && (await needsKeyFile()) && getVault().keyFile, "the vault doesn't say it needs its key file");
    await saveEntry(account("Second", "saved-With-Key-6!"));
    ok(await isMasterPassword(PW), "the master password is no longer recognised while unlocked");
    lock();
    await refuses(() => unlock(PW), "the password without the key file", "need-key");
    await refuses(() => unlock(PW, readKeyFile(newKeyFile())), "the password with another key file");
    await refuses(() => unlock("wrong-password-here-1!", kf), "a wrong password with the right key file");
    await unlock(PW, kf);
    ok(getVault().entries.length === 2, "accounts are missing after unlocking with the key file");
    // a backup made now needs the key file too
    const backup = (await exportBackup())!;
    // changing the master password keeps the key file
    await changeMasterPassword(PW, "another-Master-Pass-8!");
    lock();
    await refuses(() => unlock("another-Master-Pass-8!"), "the new password without the key file", "need-key");
    await unlock("another-Master-Pass-8!", kf);
    // off again: the password alone opens it
    ok((await setKeyFile("another-Master-Pass-8!", null)) === "ok" && !file().kf, "the key file could not be switched off");
    lock();
    await unlock("another-Master-Pass-8!");
    ok(getVault().entries.length === 2, "accounts are missing after switching the key file off");
    fresh();
    await importBackup(backup);
    await refuses(() => unlock(PW), "a restored backup without its key file", "need-key");
    await unlock(PW, kf);
    ok(getVault().entries.length === 2, "the backup did not open with its key file");
  }],
  ["the check-up finds leaked, reused, weak and old passwords", async () => {
    ok(await isLeaked("password1"), "a well-known leaked password was not found");
    ok(!(await isLeaked("kV9#mQ2$wX7!pL4@")), "a random password was called leaked");
    const now = Date.now(), year = 365 * 864e5;
    const mk = (name: string, password: string, extra: object = {}) => ({ ...account(name, password), id: name, createdAt: now, updatedAt: now, ...extra });
    const h = await checkVault([
      mk("Leaked", "password1"), mk("TwinA", "Shared-Horse-Battery-99!"), mk("TwinB", "Shared-Horse-Battery-99!"),
      mk("Fine", "kV9#mQ2$wX7!pL4@"), mk("Old", "zT8&nB3^cR6*hJ1%", { pwAt: now - year - 864e5 }),
      { ...mk("Card", "uE5!yA2@dG9#fK7$"), fields: [makeField("PIN", true, "1234"), makeField("Password", true, "uE5!yA2@dG9#fK7$")] },
    ]);
    const names = (l: { name: string }[]) => l.map((e) => e.name).join(",");
    ok(names(h.leaked) === "Leaked", `leaked: ${names(h.leaked)}`);
    ok(names(h.reused) === "TwinA,TwinB", `reused: ${names(h.reused)}`);
    ok(names(h.weak) === "Leaked", `weak: ${names(h.weak)}`);
    ok(names(h.old) === "Old", `old: ${names(h.old)}`);
  }],
  ["accounts from other password managers are read correctly", async () => {
    // Chrome: commas and quotes inside a value, and a line break inside a note
    const chrome = 'name,url,username,password,note\r\n' +
      'Netflix,https://www.netflix.com/login,ana@example.com,"pa,ss""word",\r\n' +
      'shop.example.org,https://shop.example.org/,ana,hunter2,"two\nlines"\r\n';
    const rows = parseCsv(chrome);
    ok(rows.length === 3 && rows[1][3] === 'pa,ss"word' && rows[2][4] === "two\nlines", "quotes, commas or line breaks were read wrongly");
    const c = readExport(chrome)!;
    ok(c.length === 2 && c[0].name === "Netflix" && c[0].username === "ana@example.com" && c[0].password === 'pa,ss"word', "a Chrome export was read wrongly");
    // Bitwarden: other column names, a 2FA key, a favourite, and a card that must stay out
    const bitwarden = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n' +
      ',1,login,Mail,my note,,0,https://mail.example.com,ana@example.com,s3cret!,JBSWY3DPEHPK3PXP\n' +
      ',,card,My card,,,0,,,,\n';
    const b = readExport(bitwarden)!;
    ok(b.length === 1 && b[0].fav && b[0].totp === "JBSWY3DPEHPK3PXP" && b[0].notes === "my note" && b[0].url === "https://mail.example.com", "a Bitwarden export was read wrongly");
    // semicolons, and a web address where the name should be
    const other = 'Title;Username;Password;URL\nhttps://accounts.example.com/signin;bob;pw1;https://accounts.example.com/signin\n';
    const o = readExport(other)!;
    ok(o.length === 1 && o[0].name === "accounts.example.com" && o[0].password === "pw1", "a semicolon file was read wrongly");
    ok(readExport("just some text\nwith two lines") === null && readExport("a,b\n1,2") === null, "a file without passwords was taken for an export");
    // the account it becomes, and no doubles when the same file comes twice
    const e = toEntry(b[0]);
    ok(e.name === "Mail" && e.fav && e.notes === "my note" && e.fields.some((f) => f.secret && f.value === "s3cret!") && e.fields.some((f) => f.kind === "totp"), "the imported account is missing something");
    const first = splitNew(c, []);
    ok(first.fresh.length === 2 && first.known === 0, "new accounts were left out");
    const again = splitNew(c, first.fresh.map(toEntry));
    ok(again.fresh.length === 0 && again.known === 2, "the same accounts would be imported twice");
    // exporting and reading the export back gives the same accounts (awkward characters included)
    const back = readExport(toCsv([...c, ...b].map(toEntry)))!;
    ok(back.length === 3, `the export lost accounts: ${back.length}`);
    ok(back[0].name === "Netflix" && back[0].password === 'pa,ss"word' && back[0].username === "ana@example.com" && back[0].url === "https://www.netflix.com/login", "the export changed an account");
    ok(back[1].notes === "two\nlines" && back[2].totp === "JBSWY3DPEHPK3PXP" && back[2].notes === "my note", "the export lost a note or a 2FA key");
  }],
  ["the generator makes strong, different passwords", async () => {
    const a = generatePassword({ length: 20, lower: true, upper: true, digits: true, symbols: true });
    const b = generatePassword({ length: 20, lower: true, upper: true, digits: true, symbols: true });
    ok(a.length === 20 && a !== b && strength(a) === 4, "a generated password is weak or repeated");
    ok(/[a-z]/.test(a) && /[A-Z]/.test(a) && /[0-9]/.test(a) && /[^a-zA-Z0-9]/.test(a), "a kind of character is missing");
  }],
];

(async () => {
  let failed = 0;
  const started = Date.now();
  for (const [name, run] of tests) {
    try { await run(); console.log(`  ok    ${name}`); }
    catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${(e as Error).message}`); }
  }
  console.log(failed ? `\n${failed} of ${tests.length} tests failed. The build stops here.` : `\nAll ${tests.length} tests passed in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  process.exit(failed ? 1 : 0);
})();
