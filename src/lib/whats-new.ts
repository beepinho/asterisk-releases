// What changed in each version, shown once after an update (Settings → About → What's new
// shows it again). English text is the key, so these lines are translated like the rest.
export const WHATS_NEW: Record<string, string[]> = {
  "0.5.9": [
    "Undoes the change from 0.5.8: with Windows \"Animation effects\" off, the \"Welcome back\" box fades in again when Asterisk opens, as in 0.5.7.",
  ],
  "0.5.8": [
    "With Windows \"Animation effects\" off, the \"Welcome back\" box is simply there when Asterisk opens, instead of flashing in half-faded.",
  ],
  "0.5.7": [
    "Windows: opening Asterisk no longer shows a white frame now and then. The window has your theme's colour from the moment it is made.",
  ],
  "0.5.6": [
    "Logo intro: the ASTERISK text no longer shows a thin line above or below it while it moves.",
    "Opening Asterisk no longer flashes a white window: the window is painted in your theme's background colour from the very first moment.",
    "Custom theme colours: the text on coloured buttons stays white while you move the sliders, instead of switching between black and white. Very pale colours still get black text.",
  ],
  "0.5.5": [
    "The logo intro now also plays each time Asterisk is opened, before \"Welcome back\". It doesn't play when you lock, and a click or a key skips it.",
    "Pop-up boxes, menus and short messages open smoothly: the background no longer shows sharp through them for a moment, and boxes no longer bounce into place.",
  ],
  "0.5.4": [
    "A short logo intro now plays the very first time Asterisk is opened, before the vault is created. A click or a key skips it.",
    "Setting up a USB stick looks cleaner: the stick's own icon at the top, with a check mark when it's ready or a red cross if it failed, numbered steps and shorter notes.",
    "Appearance: a new Transparency switch. Turned off, panels are solid and nothing shows through them.",
  ],
  "0.5.3": [
    "Windows: after setting up a USB stick, Asterisk says to unplug it and plug it back in to see its icon. Windows only reads a stick's icon when it is plugged in.",
  ],
  "0.5.2": [
    "Windows: a second try at showing the USB stick's own icon straight after setup. Asterisk now tells Windows the stick was taken out and plugged back in, which is what makes Windows read its icon.",
    "Recently deleted: a deleted account or document now waits 30 days before it's gone, so it can be put back. You can switch this off in Settings.",
  ],
  "0.5.1": [
    "Right-clicking in Asterisk no longer opens the browser's menu (Back, Refresh, Save as, Print), and the browser's own keys for those do nothing. Text boxes keep Copy and Paste.",
    "Windows: the USB stick's own icon now shows as soon as the stick is set up, without unplugging it first.",
  ],
  "0.5.0": [
    "Special themes: making the window full size or small again no longer shows an empty strip or a background that is too small for a moment.",
    "Windows: copying a password no longer makes Windows ask whether Asterisk may see what is on the clipboard. The copied password is still wiped after a while.",
  ],
  "0.4.9": [
    "Your Asterisk USB stick has its own icon now: Asterisk's mark on a little stick, so you can tell the stick from the app. A stick you already set up gets it the next time it is plugged in.",
    "Caps Lock: a password box now says \"Caps Lock is on\" in a line under it. On Mac, the small marker that sat on the corner of the box is gone.",
    "Every page now opens at its top. Before, Security and Settings opened as far down as the page before had been scrolled.",
  ],
  "0.4.8": [
    "Rainbow theme: page titles now wear the same soft blend as the buttons, so they fit the theme.",
  ],
  "0.4.7": [
    "Locking is now just as smooth in the special themes (Hacker, Deep space, Gold vault, Rainbow): their background stays in place instead of going dark for a moment.",
    "Rainbow theme: page titles now show all seven colours across the words themselves, and the Generator's slider knob no longer shows thin stripes.",
  ],
  "0.4.6": [
    "Locking is smoother: the vault fades out, the background stays as it is, and the lock screen fades in.",
    "Rainbow theme: its buttons and switches are calmer. The seven colours are evened out, and the small switches show three of them instead of thin stripes. The background is unchanged.",
  ],
  "0.4.5": [
    "This computer: the Security tab now shows whether your computer's own protection is switched on (antivirus and firewall on Windows; firewall, app checking and disk encryption on Mac). Asterisk doesn't look for viruses itself.",
  ],
  "0.4.4": [
    "Export to another password manager: Settings → Backup can now save your accounts as a CSV file, so you are never locked in. It asks for your master password and warns that the file isn't encrypted.",
    "Locking no longer shows the lock screen twice: the window goes plain for a moment, then the lock screen appears once.",
    "The Asterisk icon on Windows is bigger: it now fills its whole space on the taskbar and the desktop, like other apps.",
  ],
  "0.4.3": [
    "Import from another password manager: Settings → Backup now brings in the accounts from a file saved by Chrome, Bitwarden, 1Password, KeePass and others.",
    "When Asterisk locks, its window now starts afresh, so the memory your opened passwords sat in is handed back at once instead of lingering.",
    "Two of the ready-made pieces Asterisk is built from were updated to their fixed versions, after the automatic security scan flagged them.",
  ],
  "0.4.2": [
    "Protected typing on Windows: the private screen is now prepared in the background, so it opens at once instead of after a few seconds.",
    "The private screen is now closed to every other program on your computer, and it tells you when Caps Lock is on.",
  ],
  "0.4.1": [
    "Protected typing on Windows: a long sentence on the private screen now wraps instead of being cut off at both ends.",
    "Protected typing on Windows: the blank white box that could cover the button is gone, and the private screen no longer opens empty.",
  ],
  "0.4.0": [
    "Key file on a USB stick: a new protection on the Security tab. Unlocking then needs your master password and a small file on your USB stick. You save a spare copy when you switch it on.",
    "Protected typing now also covers creating a vault and changing the master password.",
    "Every version is now tested automatically before it is built: old vaults must still open, wrong passwords must be refused, and backups must restore.",
  ],
  "0.3.9": [
    "Key file on a USB stick: a new protection on the Security tab. Unlocking then needs your master password and a small file on your USB stick. You save a spare copy when you switch it on.",
    "Protected typing now also covers creating a vault and changing the master password.",
    "Every version is now tested automatically before it is built: old vaults must still open, wrong passwords must be refused, and backups must restore.",
  ],
  "0.3.8": [
    "Protected typing: a new protection, off until you switch it on. On Windows you type your master password on a private screen that other apps can't watch; on Mac the lock screen looks the same and other apps can't read your keys.",
    "Password history: an account keeps the passwords it had before. Open the account and press Previous passwords under the password.",
    "Backup reminder: on the Security tab, Last backup turns orange when it is over 30 days old, and pressing it saves a new one.",
    "Settings: Backup now sits under Appearance, so the two columns are even.",
    "An open menu (like the Auto-lock times) now closes when you scroll, instead of staying stuck over the page.",
  ],
  "0.3.6": [
    "A new Security tab: a check-up of your passwords, your master password, a few facts about your vault, and every protection in one place. It all works offline.",
    "Needs attention: Asterisk finds leaked, reused, weak and old passwords. The leaked check uses a list of the 100,000 passwords seen most often in data breaches, built into the app.",
    "New protections: Check Asterisk at start, Stronger lock, Panic key, and Show passwords only while held.",
    "Vault facts: when you last saved a backup, when the vault was opened before, and how many wrong master passwords were typed in between.",
    "The safety options moved from Settings to the Security tab: auto-lock, clear clipboard, lock on sleep, hide from screen recording, change master password and the emergency sheet.",
  ],
  "0.3.5": [
    "Custom theme: the two colour sliders are the rainbow again. For black and white, use the Black & white circle.",
  ],
  "0.3.4": [
    "Mac (Catalina): the special themes now move there too, and the logo on the lock screen no longer has a dark square behind it.",
    "The Windows installer and the Mac disk window now carry the Asterisk look.",
  ],
  "0.3.3": [
    "Deep space and Gold vault now move on every computer. They stood still when Windows had its animation effects switched off.",
    "The logo inside the app is plain white or black, like the app icon.",
    "Custom theme: the two colour sliders now have black at one end and white at the other.",
    "A new Black & white theme, first under Theme color. New installs start with it; your own theme is not changed.",
    "Rainbow is now a special theme, with colours that drift across the window. It works in light and dark.",
    "Windows: after an update, the desktop and taskbar icons refresh by themselves.",
  ],
  "0.3.2": [
    "Deep space and Gold vault now move on every computer. They stood still when Windows had its animation effects switched off.",
    "The logo inside the app is plain white or black, like the app icon.",
    "Custom theme: the two colour sliders now have black at one end and white at the other.",
    "A new Black & white theme, first under Theme color. New installs start with it; your own theme is not changed.",
    "Rainbow is now a special theme, with colours that drift across the window. It works in light and dark.",
  ],
  "0.3.1": [
    "A new logo: the asterisk, split in two like a lock opening. It is in the sidebar, on the lock screen and as the app icon.",
    "Special themes: Deep space and Gold vault move more clearly now, and all three also move on the lock screen. Moving glow still switches the movement on or off.",
  ],
  "0.3.0": [
    "USB stick: each time it's plugged in, Asterisk checks the app file on it. If it was changed, it is replaced with a clean copy and you are told.",
    "Windows: copied passwords stay out of the clipboard history (Win+V) and the cloud clipboard.",
    "Saving a backup, setting up a stick, erasing the vault or weakening a protection now asks for your master password again.",
    "Three special themes in Settings: Hacker, Deep space and Gold vault. Their backgrounds move when Moving glow is on.",
    "The logo in the sidebar now takes your theme colours.",
    "Settings: the custom colour sliders stay closed until you press the Custom circle.",
    "Pages slide in again like before. The Generator tab stays still, so it no longer jumps or shows a scroll bar.",
  ],
  "0.2.9": [
    "Pages fade in calmly: no more scroll bar flashing or the page jumping sideways when you switch tabs.",
    "Windows: the emergency sheet's buttons no longer sit under the window's close button.",
    "Windows: password boxes show one eye button instead of two.",
  ],
  "0.2.8": [
    "Hidden from screen recording: other programs, screen sharing and recordings now see a black window instead of your passwords (Settings → Security).",
    "Locks when the computer sleeps, when the screen locks, and when your USB stick is unplugged.",
    "This window: after an update, Asterisk tells you what changed.",
  ],
};
