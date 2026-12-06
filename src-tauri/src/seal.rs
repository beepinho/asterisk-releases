// "Check Asterisk at start" (Security tab): the fingerprint of Asterisk's own program file.
// The app remembers it once per version and compares it at every start, so a program file
// that was changed behind your back is noticed before you type your master password.
//
// What it can and can't do: it catches a changed program file. Someone who replaces the
// whole app with their own can leave this check out, so it is an extra, not a guarantee.
use sha2::{Digest, Sha256};
use std::io::Read;

pub fn app_seal() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut file = std::fs::File::open(&exe).map_err(|e| e.to_string())?;
    let mut hash = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
    }
    Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
}
