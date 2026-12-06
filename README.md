# Asterisk

A private, offline password manager for Mac and Windows. Your accounts, 2FA codes and important documents live in an encrypted vault on your own computer, and optionally on a USB stick you set up from the app. Nothing is stored online, and nothing about you is ever sent anywhere.

Made by beepinho. Free.

![Your vault](screenshots/accounts.png)

## Download

Go to **[Releases](../../releases/latest)** and pick your installer:

- **Mac:** `Asterisk_x.x.x_universal.dmg` — open it and drag Asterisk to Applications. Works on macOS 10.15 Catalina and newer, Intel and Apple Silicon.
- **Windows:** `Asterisk_x.x.x_x64-setup.exe` — open it.

### Why your computer warns you the first time

Asterisk is a free app made by one person, so it isn't signed with a paid Apple or Microsoft certificate. Both systems warn about apps like that. You only see it the first time you open it.

- **Mac:** right-click Asterisk in Applications and choose **Open**, then **Open** again. On newer Macs you may need **System Settings → Privacy & Security → Open Anyway** instead.
- **Windows:** if it says *"Windows protected your PC"*, click **More info**, then **Run anyway**. If Windows Defender blocks it, that's a false alarm for the same reason: open **Windows Security → Protection history**, choose the Asterisk entry, then **Actions → Allow on device**.

Asterisk checks for updates when it opens and installs them with one click. Every update is signed, so the app only accepts real ones.

### Checking your download (optional)

Each release lists the fingerprint (SHA-256) of its installers in the `SHA256SUMS` files. To make sure your download is exactly the file that was built, compare:

- **Windows:** `certutil -hashfile Asterisk_x.x.x_x64-setup.exe SHA256`
- **Mac:** `shasum -a 256 Asterisk_x.x.x_universal.dmg`

Updates from inside Asterisk are checked automatically: each one is signed, and Asterisk refuses an update that doesn't match.

## What it does

| | |
|---|---|
| ![An account with its 2FA code](screenshots/account.png) | ![Adding an account](screenshots/add-account.png) |
| ![Documents](screenshots/documents.png) | ![Password generator](screenshots/generator.png) |

- **Accounts** — sign-ins, passwords and any fields you want, with a search box and a strong password generator.
- **2FA codes** — paste a setup key and Asterisk shows the 6-digit codes, offline.
- **Security check-up** — the Security tab finds leaked, reused, weak and old passwords. It works offline: the leaked check uses a list of the 100,000 passwords seen most often in data breaches, built into the app in scrambled form.
- **Password history** — an account keeps the passwords it had before, so a change a website didn't accept can be undone.
- **Documents** — keep recovery codes, scans, PDFs and photos (up to 20 MB each) in the same encrypted vault.
- **Recently deleted** — a deleted account or document waits 30 days before it's gone for good, so it can be put back. You can switch this off in Settings.
- **USB stick** — Settings can erase a stick and install a self-contained copy of Asterisk plus your vault and documents on it. Asterisk reads every file back to check it, then shows the steps to open it anywhere. It stays up to date whenever the stick is plugged in, and the stick's app works on any computer with a browser, with no internet and nothing written to that computer. The stick gets its own icon, so you can tell it apart.
- **Emergency sheet** — every account on paper or as a PDF, for the day no screen works. Asks for your master password first.
- **Backups** — an encrypted backup file you can restore on another computer with your master password. The Security tab reminds you when your last one is over 30 days old.
- **Import and export** — bring your accounts in from another password manager (a CSV file saved by Chrome, Bitwarden, 1Password, KeePass and others), or save them as a CSV file to move elsewhere. You are never locked in. An exported file is not encrypted, and Asterisk says so before it saves one.
- **Languages** — English, French, Portuguese, German and Spanish, following your computer.

![Recently deleted](screenshots/recently-deleted.png)

![The Security tab](screenshots/security.png)

![Settings](screenshots/settings.png)

![Emergency sheet](screenshots/emergency-sheet.png)

## How it's protected

- The vault is encrypted with **AES-256-GCM**. The key is never stored; it is derived from your master password with **Argon2id** (or PBKDF2 with 2,000,000 rounds on macOS Catalina, which can't run Argon2 fast enough).
- The master password is the only key. **It cannot be recovered or reset.** Write it down and keep it somewhere safe.
- The app only connects to the internet to check for updates and account icons, both signed with the same key. Switch off *Check for updates automatically* in Settings and it never connects at all. The USB stick app never connects.
- Wrong master passwords make the next try wait longer; the clipboard is wiped shortly after you copy a password (and kept out of the Windows clipboard history); the vault locks itself when you're away, when the computer sleeps and when your USB stick is unplugged.
- The window is hidden from screenshots, screen recording and screen sharing.
- At start, Asterisk checks that its own program file hasn't been changed, and warns you before you type your master password if it has.
- When the vault locks, the window starts afresh, so the memory your opened passwords sat in is handed back at once.
- **This computer** on the Security tab shows whether your computer's own protection is switched on: antivirus and firewall on Windows; firewall, app checking and disk encryption on Mac. Asterisk doesn't look for viruses itself.
- Optional extras on the Security tab: a **Key file on a USB stick** (unlocking then needs your master password and a small file on the stick), **Stronger lock** (each guess of the master password costs four times the memory), **Protected typing** (other apps can't read the master password while you type it), a **Panic key** that locks and hides Asterisk from any app, and **Show passwords only while held**.

- Every version is tested automatically before it is built: vaults made by older versions must still open, wrong passwords must be refused, backups must restore, and imported and exported accounts must come out right. The ready-made pieces Asterisk is built from are scanned for known security problems on every build.

Nothing is completely safe. Asterisk can't protect you from a computer that already has a virus, from a weak or shared master password, or from an emergency sheet or an exported file left lying around. Its code has not yet been reviewed by an outside security firm.

Light and dark, twelve colour themes, your own colours, and four special themes (Hacker, Deep space, Gold vault, Rainbow). A short logo animation plays when Asterisk opens, and you can switch off the glass transparency in Settings if you prefer solid panels:

| | |
|---|---|
| ![Light theme](screenshots/light.png) | ![Rainbow theme](screenshots/rainbow.png) |

## Privacy

Asterisk collects no data. There is no account, no server and no analytics. The only requests it makes are the update and icon checks to GitHub, which send nothing about you beyond the request itself.

## Support

Questions and problems: **beepinhobusiness@hotmail.com**

If Asterisk is useful to you: [buymeacoffee.com/beepinho](https://buymeacoffee.com/beepinho)

## Terms of use

Asterisk is provided as is, free of charge, without warranty of any kind. You are responsible for your master password, your backups and your printed sheets. beepinho is not liable for any loss of passwords, documents or data, or for any damage arising from the use of Asterisk. By using it you accept this.

Trademarks and logos shown as account icons belong to their respective owners and are used only to identify your own accounts.

---

Made by beepinho · © beepinho. All rights reserved.
