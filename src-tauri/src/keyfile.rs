// The key file (Security tab, "Key file on a USB stick"): a small text file on a stick that
// the vault needs besides the master password. This only finds, reads and writes that one
// file in the top folder of a USB stick. What is in it and how it is used: src/lib/vault.ts.
use crate::usb;
use std::fs;
use std::path::Path;

const NAME: &str = "asterisk-key.txt";
const MAX_BYTES: u64 = 4096;

// The key file on any plugged-in stick, if there is one
pub fn read() -> Option<String> {
    for drive in usb::drives() {
        if !drive.readable || drive.mount.is_empty() {
            continue;
        }
        let path = Path::new(&drive.mount).join(NAME);
        let small = fs::metadata(&path).map(|m| m.is_file() && m.len() <= MAX_BYTES).unwrap_or(false);
        if small {
            if let Ok(text) = fs::read_to_string(&path) {
                return Some(text);
            }
        }
    }
    None
}

// Put the key file on one stick, and read it back to be sure it is really there
pub fn write(id: &str, content: &str) -> Result<bool, String> {
    let drive = usb::drives()
        .into_iter()
        .find(|d| d.id == id)
        .ok_or_else(|| "That stick is no longer plugged in.".to_string())?;
    if !drive.readable || drive.mount.is_empty() {
        return Err("That stick can't be written to.".into());
    }
    let path = Path::new(&drive.mount).join(NAME);
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(fs::read_to_string(&path).map(|back| back == content).unwrap_or(false))
}
