// Setting up and updating a USB stick.
//
// Safety rules, enforced here (the window never passes a file path, only a drive id):
//  • Only USB sticks are ever listed or touched: removable USB drives up to 300 GB.
//    The computer's own disks and big external hard drives are never offered.
//  • Before erasing, the drive is checked again, in case something changed since it was listed.
//  • Only a fixed set of files is ever written, at the top of the stick, and every file is
//    read back afterwards to make sure the stick really saved it.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const MAX_BYTES: u64 = 300_000_000_000;
const APP_FILE: &str = "Asterisk.html";
const VAULT_FILE: &str = "asterisk-vault.json";
const MARKER_FILE: &str = ".asterisk-stick";
const APP_VERSION_FILE: &str = ".asterisk-app"; // which Asterisk version put Asterisk.html on the stick
const OLDER_DIR: &str = "Older copies";
const DOCS_DIR: &str = "Documents"; // the encrypted documents, one file each
const KEEP_OLDER: usize = 3;

// The stick shows its own icon in Finder and in Windows Explorer: Asterisk's mark on a little
// USB stick, so it reads as "Asterisk on a stick" and not as the app itself.
const ICON_MAC: &[u8] = include_bytes!("../icons/usb.icns");
const ICON_WIN: &[u8] = include_bytes!("../icons/usb.ico");

#[derive(Serialize, Clone, Debug)]
pub struct Drive {
    pub id: String,            // "disk2" on a Mac, "E" on Windows
    pub name: String,          // the stick's label
    pub mount: String,         // where its files are
    pub size: u64,             // bytes (0 if unknown)
    pub stick: Option<String>, // the id Asterisk wrote on it, if it was set up before
    pub readable: bool,        // false: plugged in but damaged or blank; erasing repairs it
}

fn run(cmd: &mut Command) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no black console window
    }
    let out = cmd.output().map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    if out.status.success() {
        Ok(text)
    } else {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if err.is_empty() { text.trim().to_string() } else { err })
    }
}

fn marker_of(mount: &str) -> Option<String> {
    let text = fs::read_to_string(Path::new(mount).join(MARKER_FILE)).ok()?;
    let id = text.trim();
    if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return None;
    }
    Some(id.to_string())
}

// ---------------------------------------------------------------- Mac

// "diskutil info" prints lines like "   Protocol:   USB"
#[cfg(any(target_os = "macos", test))]
fn info_field(info: &str, key: &str) -> Option<String> {
    info.lines().find_map(|line| {
        let (k, v) = line.split_once(':')?;
        if k.trim() == key { Some(v.trim().to_string()) } else { None }
    })
}

// "15.5 GB (15518924800 Bytes) (exactly 30310400 512-Byte-Units)" -> 15518924800
#[cfg(any(target_os = "macos", test))]
fn info_bytes(value: &str) -> u64 {
    value
        .split('(')
        .filter_map(|part| part.split_whitespace().next()?.parse::<u64>().ok())
        .next()
        .unwrap_or(0)
}

// "diskutil list external physical" prints one "/dev/disk2 (external, physical):" line per disk
#[cfg(any(target_os = "macos", test))]
fn parse_disk_list(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|line| {
            let id = line.trim().strip_prefix("/dev/")?.split_whitespace().next()?;
            if is_disk_id(id) { Some(id.to_string()) } else { None }
        })
        .collect()
}

#[cfg(any(target_os = "macos", test))]
fn is_disk_id(id: &str) -> bool {
    id.len() > 4 && id.len() <= 8 && id.starts_with("disk") && id[4..].chars().all(|c| c.is_ascii_digit())
}

// A whole disk we are willing to touch: an external USB stick of a sensible size
#[cfg(any(target_os = "macos", test))]
fn mac_is_stick(info: &str) -> bool {
    let protocol = info_field(info, "Protocol").unwrap_or_default();
    let location = info_field(info, "Device Location").unwrap_or_default();
    let internal = info_field(info, "Internal").unwrap_or_default();
    let virtual_ = info_field(info, "Virtual").unwrap_or_default();
    let size = info_bytes(&info_field(info, "Disk Size").or_else(|| info_field(info, "Total Size")).unwrap_or_default());
    protocol == "USB"
        && location != "Internal"
        && internal != "Yes"
        && virtual_ != "Yes"
        && (location == "External" || internal == "No")
        && size > 0
        && size <= MAX_BYTES
}

#[cfg(target_os = "macos")]
fn list() -> Vec<Drive> {
    let mut drives: Vec<Drive> = Vec::new();
    let Ok(entries) = fs::read_dir("/Volumes") else { return drives };
    for entry in entries.flatten() {
        let mount = entry.path();
        let Some(mount_str) = mount.to_str() else { continue };
        let Ok(vol) = run(Command::new("/usr/sbin/diskutil").arg("info").arg(mount_str)) else { continue };
        let Some(whole) = info_field(&vol, "Part of Whole") else { continue };
        if !is_disk_id(&whole) || drives.iter().any(|d| d.id == whole) {
            continue;
        }
        let Ok(disk) = run(Command::new("/usr/sbin/diskutil").arg("info").arg(format!("/dev/{whole}"))) else { continue };
        if !mac_is_stick(&disk) {
            continue;
        }
        let size = info_bytes(&info_field(&disk, "Disk Size").or_else(|| info_field(&disk, "Total Size")).unwrap_or_default());
        let name = entry.file_name().to_string_lossy().to_string();
        drives.push(Drive { id: whole, name, mount: mount_str.to_string(), size, stick: marker_of(mount_str), readable: true });
    }
    // Sticks that are plugged in but can't be read (blank, or left half-erased when one was
    // pulled out too early) have no folder in /Volumes. They are listed too, so they can be repaired.
    if let Ok(all) = run(Command::new("/usr/sbin/diskutil").args(["list", "external", "physical"])) {
        for id in parse_disk_list(&all) {
            if drives.iter().any(|d| d.id == id) {
                continue;
            }
            let Ok(disk) = run(Command::new("/usr/sbin/diskutil").arg("info").arg(format!("/dev/{id}"))) else { continue };
            if !mac_is_stick(&disk) {
                continue;
            }
            let size = info_bytes(&info_field(&disk, "Disk Size").or_else(|| info_field(&disk, "Total Size")).unwrap_or_default());
            let name = info_field(&disk, "Device / Media Name").filter(|n| !n.is_empty()).unwrap_or_else(|| "USB".to_string());
            drives.push(Drive { id, name, mount: String::new(), size, stick: None, readable: false });
        }
    }
    drives
}

#[cfg(target_os = "macos")]
fn format(id: &str, label: &str) -> Result<(), String> {
    if !is_disk_id(id) {
        return Err("not a disk".into());
    }
    // check again right before erasing
    let disk = run(Command::new("/usr/sbin/diskutil").arg("info").arg(format!("/dev/{id}")))?;
    if !mac_is_stick(&disk) {
        return Err("This drive is not a USB stick, so it was left alone.".into());
    }
    let erase = |format: &str| run(Command::new("/usr/sbin/diskutil").args(["eraseDisk", format, label, "MBRFormat"]).arg(format!("/dev/{id}")));
    // exFAT first; a few sticks refuse it, and plain FAT32 works on every computer too
    if let Err(first) = erase("ExFAT") {
        erase("FAT32").map_err(|_| first)?;
    }
    Ok(())
}

// ---------------------------------------------------------------- Windows

#[cfg(target_os = "windows")]
fn powershell(script: &str) -> Result<String, String> {
    run(Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]))
}

#[cfg(any(target_os = "windows", test))]
fn is_letter(id: &str) -> bool {
    id.len() == 1 && id.chars().all(|c| c.is_ascii_uppercase()) && id != "C"
}

// The JSON that "Get-Volume ... | ConvertTo-Json" prints: nothing, one object, or a list
#[cfg(any(target_os = "windows", test))]
fn parse_volumes(json: &str) -> Vec<(String, String, u64, String)> {
    let value: serde_json::Value = match serde_json::from_str(json.trim()) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let items = match value {
        serde_json::Value::Array(a) => a,
        serde_json::Value::Object(_) => vec![value],
        _ => Vec::new(),
    };
    items
        .iter()
        .filter_map(|v| {
            let letter = match &v["DriveLetter"] {
                serde_json::Value::String(s) => s.to_uppercase(),
                serde_json::Value::Number(n) => char::from_u32(n.as_u64()? as u32)?.to_ascii_uppercase().to_string(),
                _ => return None,
            };
            if !is_letter(&letter) {
                return None;
            }
            let label = v["FileSystemLabel"].as_str().unwrap_or("").to_string();
            let size = v["Size"].as_u64().unwrap_or(0);
            let fs = v["FileSystem"].as_str().or_else(|| v["FileSystemType"].as_str()).unwrap_or("").to_string();
            Some((letter, label, size, fs))
        })
        .collect()
}

#[cfg(target_os = "windows")]
fn windows_volumes() -> Vec<(String, String, u64, String)> {
    let script = "Get-Volume | Where-Object { $_.DriveType -eq 'Removable' -and $_.DriveLetter } | \
                  Select-Object DriveLetter,FileSystemLabel,Size,@{n='FileSystem';e={[string]$_.FileSystem}} | ConvertTo-Json -Compress";
    let system = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()).to_uppercase();
    parse_volumes(&powershell(script).unwrap_or_default())
        .into_iter()
        .filter(|(letter, _, size, _)| !system.starts_with(letter.as_str()) && *size <= MAX_BYTES)
        .collect()
}

#[cfg(target_os = "windows")]
fn list() -> Vec<Drive> {
    windows_volumes()
        .into_iter()
        .map(|(letter, label, size, fs)| {
            let mount = format!("{letter}:\\");
            let readable = !fs.is_empty(); // no file system = blank or damaged
            Drive {
                name: if label.is_empty() { format!("USB ({letter}:)") } else { format!("{label} ({letter}:)") },
                stick: marker_of(&mount),
                id: letter,
                mount,
                size,
                readable,
            }
        })
        .collect()
}

#[cfg(target_os = "windows")]
fn format(id: &str, label: &str) -> Result<(), String> {
    if !is_letter(id) {
        return Err("not a drive".into());
    }
    // check again right before erasing
    if !windows_volumes().iter().any(|(letter, _, _, _)| letter == id) {
        return Err("This drive is not a USB stick, so it was left alone.".into());
    }
    let job = format!("Format-Volume -DriveLetter {id} -FileSystem exFAT -NewFileSystemLabel {label} -Force -Confirm:$false");
    let done = || {
        windows_volumes()
            .iter()
            .any(|(letter, name, _, fs)| letter == id && name.eq_ignore_ascii_case(label) && fs.to_lowercase().contains("exfat"))
    };
    // First without asking for extra rights; if Windows refuses, ask for administrator permission.
    let first = powershell(&format!("{job} | Out-Null"));
    if first.is_ok() && done() {
        return Ok(());
    }
    let elevated = format!(
        "Start-Process -FilePath powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','{job}'"
    );
    let second = powershell(&elevated);
    if done() {
        return Ok(());
    }
    Err(match second {
        Err(e) if !e.is_empty() => e,
        _ => "Windows didn't format the stick. Administrator permission is needed.".into(),
    })
}

// ---------------------------------------------------------------- other systems

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn list() -> Vec<Drive> {
    Vec::new()
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn format(_id: &str, _label: &str) -> Result<(), String> {
    Err("Setting up a USB stick works on Windows and Mac.".into())
}

// ---------------------------------------------------------------- shared

fn write_file(dir: &Path, name: &str, contents: &[u8]) -> Result<(), String> {
    // write next to the real file first, then swap, so a pulled-out stick never leaves half a file
    let tmp: PathBuf = dir.join(format!("{name}.tmp"));
    fs::write(&tmp, contents).map_err(|e| e.to_string())?;
    let target = dir.join(name);
    let _ = fs::remove_file(&target);
    fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
    // read it back: cheap or worn-out sticks can lose data without reporting an error
    match fs::read(&target) {
        Ok(saved) if saved == contents => Ok(()),
        _ => Err(format!("The stick didn't save {name} correctly. It may be faulty; try another stick.")),
    }
}

fn valid_stick_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

// A stick name every system accepts: up to 11 capital letters, digits, "-" or "_"
fn valid_label(label: &str) -> bool {
    !label.is_empty()
        && label.len() <= 11
        && label.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

// "2026-11-15"
fn valid_day(day: &str) -> bool {
    day.len() == 10 && day.chars().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() })
}

// A stick set up by an earlier version carries an older icon: bring it up to date. Only the
// two icon files are touched, and only when they differ. Cosmetic, so failures are ignored.
fn refresh_icon(root: &Path) {
    for (name, icon) in [(".VolumeIcon.icns", ICON_MAC), ("Asterisk.ico", ICON_WIN)] {
        let path = root.join(name);
        if !path.is_file() || fs::read(&path).map(|old| old == icon).unwrap_or(false) {
            continue; // not a stick with icon files, or already the current one
        }
        // (Windows won't replace a hidden file: show it, write it, hide it again)
        #[cfg(target_os = "windows")]
        let _ = run(Command::new("attrib.exe").arg("-h").arg(&path));
        let _ = write_file(root, name, icon);
        #[cfg(target_os = "windows")]
        let _ = run(Command::new("attrib.exe").arg("+h").arg(&path));
        #[cfg(target_os = "macos")]
        if name == "Asterisk.ico" {
            let _ = run(Command::new("/usr/bin/chflags").arg("hidden").arg(&path));
        }
    }
}

// Give the stick its icon. Purely cosmetic, so nothing here is allowed to fail the setup.
fn decorate(root: &Path, label: &str) {
    let _ = write_file(root, ".VolumeIcon.icns", ICON_MAC);
    let _ = write_file(root, "Asterisk.ico", ICON_WIN);
    let _ = write_file(root, "autorun.inf", format!("[autorun]\r\nicon=Asterisk.ico\r\nlabel={label}\r\n").as_bytes());
    #[cfg(target_os = "macos")]
    {
        // tell Finder this volume has its own icon, and keep the Windows-only files out of sight
        let _ = run(Command::new("/usr/bin/xattr")
            .args(["-wx", "com.apple.FinderInfo", "0000000000000000040000000000000000000000000000000000000000000000"])
            .arg(root));
        let _ = run(Command::new("/usr/bin/chflags").arg("hidden").arg(root.join("autorun.inf")).arg(root.join("Asterisk.ico")));
    }
    #[cfg(target_os = "windows")]
    {
        for name in ["autorun.inf", "Asterisk.ico", ".VolumeIcon.icns", MARKER_FILE, APP_VERSION_FILE] {
            let _ = run(Command::new("attrib.exe").arg("+h").arg(root.join(name)));
        }
    }
}

// Before the vault on the stick is replaced, keep the version it had at the start of the day,
// and only the newest few of those. A mistake can then be undone from "Older copies".
fn keep_older(root: &Path, day: &str) {
    if !valid_day(day) {
        return;
    }
    let current = root.join(VAULT_FILE);
    let Ok(existing) = fs::read(&current) else { return };
    let dir = root.join(OLDER_DIR);
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let name = format!("asterisk-vault {day}.json");
    if !dir.join(&name).exists() {
        let _ = write_file(&dir, &name, &existing);
    }
    let mut copies: Vec<String> = fs::read_dir(&dir)
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|e| e.file_name().into_string().ok())
                .filter(|n| n.starts_with("asterisk-vault ") && n.ends_with(".json") && n.len() == name.len())
                .collect()
        })
        .unwrap_or_default();
    copies.sort();
    while copies.len() > KEEP_OLDER {
        let _ = fs::remove_file(dir.join(copies.remove(0)));
    }
}

pub fn drives() -> Vec<Drive> {
    list()
}

// Erase (if asked), then put the app, the encrypted vault and the stick's id on it.
pub fn setup(id: &str, erase: bool, label: &str, app_html: &str, version: &str, vault: &str, stick_id: &str) -> Result<Drive, String> {
    if !valid_stick_id(stick_id) || !valid_version(version) {
        return Err("bad id".into());
    }
    if !valid_label(label) {
        return Err("The name can have up to 11 letters or numbers.".into());
    }
    if app_html.len() < 1000 || vault.is_empty() {
        return Err("Nothing to install.".into());
    }
    let Some(before) = list().into_iter().find(|d| d.id == id) else {
        return Err("That USB stick isn't plugged in anymore.".into());
    };
    if !before.readable && !erase {
        return Err("This stick can't be read, so it has to be erased first.".into());
    }
    if erase {
        format(id, label)?;
    }
    // the stick can take a moment to come back after formatting
    let mut found = None;
    for _ in 0..40 {
        if let Some(d) = list().into_iter().find(|d| d.id == id && d.readable && !d.mount.is_empty()) {
            found = Some(d);
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
    let drive = found.ok_or("The stick didn't come back after erasing. Unplug it, plug it in again and retry.")?;
    let root = Path::new(&drive.mount);
    write_file(root, APP_FILE, app_html.as_bytes())?;
    write_file(root, VAULT_FILE, vault.as_bytes())?;
    write_file(root, MARKER_FILE, stick_id.as_bytes())?;
    let _ = write_file(root, APP_VERSION_FILE, version.as_bytes());
    if erase {
        decorate(root, label); // only on a stick that is ours alone
    }
    Ok(Drive { stick: Some(stick_id.to_string()), ..drive })
}

// The sticks that carry Asterisk's own id file, and where their files are. Used for the
// frequent "is my stick here?" check, so on a Mac it only looks at the top of each volume
// instead of asking the system about every disk. Writing is still safe: a stick is only
// updated when the id on it matches one this computer created.
#[cfg(target_os = "macos")]
fn marked() -> Vec<(String, PathBuf)> {
    let Ok(entries) = fs::read_dir("/Volumes") else { return Vec::new() };
    entries
        .flatten()
        .filter_map(|e| {
            let path = e.path();
            let id = marker_of(path.to_str()?)?;
            Some((id, path))
        })
        .collect()
}

#[cfg(not(target_os = "macos"))]
fn marked() -> Vec<(String, PathBuf)> {
    list().into_iter().filter_map(|d| Some((d.stick?, PathBuf::from(d.mount)))).collect()
}

// "0.1.9"
// "0.2.4", or "0.2.4+20261125-211539-ab12cd3" when an icon set is baked into the stick's app
fn valid_version(v: &str) -> bool {
    !v.is_empty() && v.len() <= 64 && v.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '+' || c == '-')
}

#[derive(Serialize, Clone, Debug)]
pub struct Synced {
    pub id: String,              // the stick's id
    pub ok: bool,                // its vault copy is now up to date
    pub app: String,             // the Asterisk version of the app file on it ("" if unknown)
    pub hash: String,            // SHA-256 of the app file as it is on the stick now ("" if it can't be read)
    pub problem: Option<String>, // why it couldn't be updated
    pub docs: Vec<String>,       // the encrypted document files on it
}

// "doc-0123456789abcdef.asterisk": the only shape of file name the Documents folder ever gets
fn valid_doc_name(name: &str) -> bool {
    name.len() == 29
        && name.starts_with("doc-")
        && name.ends_with(".asterisk")
        && name[4..20].chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
}

fn docs_on(root: &Path) -> Vec<String> {
    fs::read_dir(root.join(DOCS_DIR))
        .map(|entries| entries.flatten().filter_map(|e| e.file_name().into_string().ok()).filter(|n| valid_doc_name(n)).collect())
        .unwrap_or_default()
}

// Refresh the vault copy on every stick this computer set up that is plugged in right now.
// Sticks that aren't plugged in are simply left out of the answer.
pub fn sync(stick_ids: &[String], vault: &str, day: &str) -> Vec<Synced> {
    if vault.is_empty() {
        return Vec::new();
    }
    let mut done = Vec::new();
    for (id, mount) in marked() {
        if !stick_ids.iter().any(|s| s == &id) || !valid_stick_id(&id) {
            continue;
        }
        let root = mount.as_path();
        let same = fs::read(root.join(VAULT_FILE)).map(|saved| saved == vault.as_bytes()).unwrap_or(false);
        let result = if same {
            Ok(())
        } else {
            keep_older(root, day);
            write_file(root, VAULT_FILE, vault.as_bytes())
        };
        let app = fs::read_to_string(root.join(APP_VERSION_FILE)).map(|v| v.trim().to_string()).unwrap_or_default();
        done.push(Synced { id, ok: result.is_ok(), app: if valid_version(&app) { app } else { String::new() }, hash: app_hash(root), problem: result.err(), docs: docs_on(root) });
    }
    done
}

// A fingerprint of the app file on the stick. The computer compares it with its own clean
// copy, so a file someone swapped or edited is noticed and put back (see usb.ts).
fn app_hash(root: &Path) -> String {
    match fs::read(root.join(APP_FILE)) {
        Ok(bytes) => {
            let mut h = Sha256::new();
            h.update(&bytes);
            h.finalize().iter().map(|b| format!("{b:02x}")).collect()
        }
        Err(_) => String::new(),
    }
}

// Put a newer Asterisk.html on a stick that is already set up. Nothing else on it is touched.
pub fn refresh_app(stick_id: &str, app_html: &str, version: &str) -> Result<bool, String> {
    if !valid_stick_id(stick_id) || !valid_version(version) || app_html.len() < 1000 {
        return Ok(false);
    }
    let Some((_, mount)) = marked().into_iter().find(|(id, _)| id == stick_id) else {
        return Ok(false);
    };
    let root = mount.as_path();
    write_file(root, APP_FILE, app_html.as_bytes())?;
    write_file(root, APP_VERSION_FILE, version.as_bytes())?;
    refresh_icon(root);
    Ok(true)
}

// Copy one encrypted document onto a stick, or take one off it. Only into the Documents
// folder, and only files with the fixed name shape.
pub fn put_doc(stick_id: &str, name: &str, contents: &str) -> Result<bool, String> {
    if !valid_stick_id(stick_id) || !valid_doc_name(name) || contents.is_empty() {
        return Ok(false);
    }
    let Some((_, mount)) = marked().into_iter().find(|(id, _)| id == stick_id) else {
        return Ok(false);
    };
    let dir = mount.join(DOCS_DIR);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    write_file(&dir, name, contents.as_bytes())?;
    Ok(true)
}

pub fn remove_doc(stick_id: &str, name: &str) -> Result<bool, String> {
    if !valid_stick_id(stick_id) || !valid_doc_name(name) {
        return Ok(false);
    }
    let Some((_, mount)) = marked().into_iter().find(|(id, _)| id == stick_id) else {
        return Ok(false);
    };
    let _ = fs::remove_file(mount.join(DOCS_DIR).join(name));
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    const STICK: &str = "   Device Identifier:         disk2\n   Device Node:               /dev/disk2\n   Whole:                     Yes\n   Part of Whole:             disk2\n   Device / Media Name:       Cruzer Blade\n\n   Protocol:                  USB\n   Disk Size:                 15.5 GB (15518924800 Bytes) (exactly 30310400 512-Byte-Units)\n   Device Location:           External\n   Removable Media:           Removable\n   Virtual:                   No\n";
    const INTERNAL: &str = "   Device Identifier:         disk0\n   Protocol:                  SATA\n   Disk Size:                 500.3 GB (500277790720 Bytes) (exactly 977105060 512-Byte-Units)\n   Device Location:           Internal\n   Removable Media:           Fixed\n   Virtual:                   No\n";
    const BIG_USB: &str = "   Protocol:                  USB\n   Disk Size:                 2.0 TB (2000398934016 Bytes) (exactly 3907029168 512-Byte-Units)\n   Device Location:           External\n   Virtual:                   No\n";
    const APFS_VOLUME: &str = "   Protocol:                  PCI-Express\n   Disk Size:                 250.0 GB (250000000000 Bytes)\n   Device Location:           Internal\n   Virtual:                   Yes\n";

    #[test]
    fn mac_only_sticks() {
        assert!(mac_is_stick(STICK));
        assert!(!mac_is_stick(INTERNAL));
        assert!(!mac_is_stick(BIG_USB));
        assert!(!mac_is_stick(APFS_VOLUME));
        assert!(!mac_is_stick(""));
        assert_eq!(info_field(STICK, "Part of Whole").as_deref(), Some("disk2"));
        assert_eq!(info_bytes("15.5 GB (15518924800 Bytes) (exactly 30310400 512-Byte-Units)"), 15518924800);
    }

    #[test]
    fn external_disks() {
        let text = "/dev/disk2 (external, physical):\n   #:                       TYPE NAME                    SIZE       IDENTIFIER\n   0:     FDisk_partition_scheme                        *15.5 GB    disk2\n   1:                 DOS_FAT_32 KINGSTON                15.5 GB    disk2s1\n\n/dev/disk3 (external, physical):\n   #:                       TYPE NAME                    SIZE       IDENTIFIER\n   0:                                                   *31.0 GB    disk3\n";
        assert_eq!(parse_disk_list(text), vec!["disk2", "disk3"]);
        assert!(parse_disk_list("").is_empty());
        assert!(parse_disk_list("/dev/disk2s1 x\n/dev/../etc y").is_empty());
    }

    #[test]
    fn disk_ids() {
        assert!(is_disk_id("disk2"));
        assert!(is_disk_id("disk12"));
        assert!(!is_disk_id("disk"));
        assert!(!is_disk_id("disk2s1"));
        assert!(!is_disk_id("disk2; rm -rf /"));
        assert!(is_letter("E"));
        assert!(!is_letter("C"));
        assert!(!is_letter("e"));
        assert!(!is_letter("E:"));
    }

    #[test]
    fn windows_json() {
        assert!(parse_volumes("").is_empty());
        let one = parse_volumes(r#"{"DriveLetter":"E","FileSystemLabel":"KINGSTON","Size":15518924800,"FileSystem":"FAT32"}"#);
        assert_eq!(one, vec![("E".to_string(), "KINGSTON".to_string(), 15518924800, "FAT32".to_string())]);
        let many = parse_volumes(r#"[{"DriveLetter":"C","FileSystemLabel":"","Size":1,"FileSystem":"NTFS"},{"DriveLetter":70,"FileSystemLabel":null,"Size":0,"FileSystem":""}]"#);
        assert_eq!(many.len(), 1);
        assert_eq!(many[0].0, "F");
    }

    #[test]
    fn files_and_marker() {
        let dir = std::env::temp_dir().join(format!("asterisk-usb-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        write_file(&dir, MARKER_FILE, b"abc-123").unwrap();
        write_file(&dir, VAULT_FILE, b"one").unwrap();
        write_file(&dir, VAULT_FILE, b"two").unwrap();
        assert_eq!(fs::read_to_string(dir.join(VAULT_FILE)).unwrap(), "two");
        assert_eq!(marker_of(dir.to_str().unwrap()).as_deref(), Some("abc-123"));
        write_file(&dir, MARKER_FILE, b"../../etc").unwrap();
        assert_eq!(marker_of(dir.to_str().unwrap()), None);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn names_and_days() {
        assert!(valid_label("ASTERISK"));
        assert!(valid_label("MY-KEYS_01"));
        assert!(!valid_label(""));
        assert!(!valid_label("lowercase"));
        assert!(!valid_label("TWELVE-CHARS"));
        assert!(!valid_label("A B"));
        assert!(!valid_label("A';rm"));
        assert!(valid_doc_name("doc-0123456789abcdef.asterisk"));
        assert!(!valid_doc_name("doc-0123456789abcdeg.asterisk"));
        assert!(!valid_doc_name("doc-0123456789abcde.asterisk"));
        assert!(!valid_doc_name("../doc-0123456789abcdef.aster"));
        assert!(!valid_doc_name("doc-../../../../..x.asterisk"));
        assert!(valid_version("0.1.9"));
        assert!(!valid_version(""));
        assert!(!valid_version("1.0; rm"));
        assert!(valid_day("2026-11-15"));
        assert!(!valid_day("2026-11-1"));
        assert!(!valid_day("../../../x"));
    }

    #[test]
    fn older_copies() {
        let dir = std::env::temp_dir().join(format!("asterisk-usb-older-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let older = dir.join(OLDER_DIR);
        for (i, day) in ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"].iter().enumerate() {
            write_file(&dir, VAULT_FILE, format!("vault {i}").as_bytes()).unwrap();
            keep_older(&dir, day);
            keep_older(&dir, day); // a second change the same day keeps the morning's copy
        }
        let mut names: Vec<String> = fs::read_dir(&older).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
        names.sort();
        assert_eq!(names, vec!["asterisk-vault 2026-11-12.json", "asterisk-vault 2026-11-13.json", "asterisk-vault 2026-11-14.json"]);
        assert_eq!(fs::read_to_string(older.join("asterisk-vault 2026-11-14.json")).unwrap(), "vault 4");
        keep_older(&dir, "../../evil");
        assert_eq!(fs::read_dir(&older).unwrap().count(), 3);
        fs::remove_dir_all(&dir).unwrap();
    }
}
