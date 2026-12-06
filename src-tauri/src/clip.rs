// Copying a password so that Windows doesn't keep it.
//
// Windows has a clipboard history (Win+V) and can sync the clipboard to a Microsoft account.
// Both would keep a copied password long after Asterisk wipes the clipboard. Windows lets an
// app mark what it copies as "don't keep, don't upload": three extra clipboard formats put
// next to the text. This file does that, and it takes the password off the clipboard again
// later (only if the clipboard still holds it), so the app's window never has to ask Windows
// for permission to read the clipboard.
//
// The Windows functions are declared here by hand (no extra library): eight calls from
// user32 and kernel32 that have had the same shape for decades.

#[cfg(target_os = "windows")]
mod win {
    use std::ffi::c_void;

    type Handle = *mut c_void;
    const CF_UNICODETEXT: u32 = 13;
    const GMEM_MOVEABLE: u32 = 0x0002;

    #[link(name = "user32")]
    extern "system" {
        fn OpenClipboard(owner: Handle) -> i32;
        fn CloseClipboard() -> i32;
        fn EmptyClipboard() -> i32;
        fn SetClipboardData(format: u32, mem: Handle) -> Handle;
        fn RegisterClipboardFormatW(name: *const u16) -> u32;
        fn GetClipboardData(format: u32) -> Handle;
        fn IsClipboardFormatAvailable(format: u32) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalAlloc(flags: u32, bytes: usize) -> Handle;
        fn GlobalLock(mem: Handle) -> *mut c_void;
        fn GlobalUnlock(mem: Handle) -> i32;
        fn GlobalFree(mem: Handle) -> Handle;
    }

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    // Hand a block of bytes to the open clipboard under one format
    unsafe fn put(format: u32, bytes: &[u8]) -> bool {
        if format == 0 || bytes.is_empty() {
            return false;
        }
        let mem = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if mem.is_null() {
            return false;
        }
        let at = GlobalLock(mem) as *mut u8;
        if at.is_null() {
            GlobalFree(mem);
            return false;
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), at, bytes.len());
        GlobalUnlock(mem);
        if SetClipboardData(format, mem).is_null() {
            GlobalFree(mem); // the clipboard didn't take it, so it is still ours to free
            return false;
        }
        true // the clipboard owns the block now
    }

    unsafe fn open() -> bool {
        // another program may be holding the clipboard for a moment: try a few times
        for _ in 0..10 {
            if OpenClipboard(std::ptr::null_mut()) != 0 {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        false
    }

    // Empty the clipboard, but only if it still holds exactly this text: whatever the person
    // copied since then is left alone. true = it was ours and is gone now.
    pub fn wipe(text: &str) -> bool {
        let want = wide(text);
        unsafe {
            if !open() {
                return false;
            }
            let mut ours = false;
            if IsClipboardFormatAvailable(CF_UNICODETEXT) != 0 {
                let mem = GetClipboardData(CF_UNICODETEXT);
                if !mem.is_null() {
                    let at = GlobalLock(mem) as *const u16;
                    if !at.is_null() {
                        // compare up to and including the closing zero, never reading past it
                        ours = true;
                        for (i, w) in want.iter().enumerate() {
                            let have = *at.add(i);
                            if have != *w { ours = false; break; }
                            if have == 0 { break; }
                        }
                        GlobalUnlock(mem);
                    }
                }
            }
            if ours {
                EmptyClipboard();
            }
            CloseClipboard();
            ours
        }
    }

    pub fn copy(text: &str) -> Result<(), String> {
        let utf16 = wide(text);
        let text_bytes: Vec<u8> = utf16.iter().flat_map(|u| u.to_le_bytes()).collect();
        let zero = 0u32.to_le_bytes();
        unsafe {
            if !open() {
                return Err("clipboard busy".into());
            }
            EmptyClipboard();
            // the marks go on first, so there is no moment where the text is there without them
            let marks = [
                "ExcludeClipboardContentFromMonitorProcessing", // clipboard managers: skip this
                "CanIncludeInClipboardHistory",                 // 0 = not in the Win+V history
                "CanUploadToCloudClipboard",                    // 0 = not synced to other devices
            ];
            for name in marks {
                put(RegisterClipboardFormatW(wide(name).as_ptr()), &zero);
            }
            let ok = put(CF_UNICODETEXT, &text_bytes);
            CloseClipboard();
            if ok { Ok(()) } else { Err("clipboard refused the text".into()) }
        }
    }
}

// Ok(true): copied with the marks. Ok(false): nothing to do on this system (the app then
// copies the usual way). Err: it couldn't be copied here, so the app also falls back.
#[cfg(target_os = "windows")]
pub fn copy_secret(text: &str) -> Result<bool, String> {
    if text.is_empty() || text.len() > 100_000 {
        return Ok(false);
    }
    win::copy(text)?;
    Ok(true)
}

#[cfg(not(target_os = "windows"))]
pub fn copy_secret(_text: &str) -> Result<bool, String> {
    Ok(false)
}

// Take a copied password off the clipboard again, if it is still there. Ok(true): this
// system did the check itself (whether or not anything was wiped). Ok(false): not on this
// system; the app wipes the usual way.
#[cfg(target_os = "windows")]
pub fn wipe_secret(text: &str) -> Result<bool, String> {
    if !text.is_empty() && text.len() <= 100_000 {
        win::wipe(text);
    }
    Ok(true)
}

#[cfg(not(target_os = "windows"))]
pub fn wipe_secret(_text: &str) -> Result<bool, String> {
    Ok(false)
}
