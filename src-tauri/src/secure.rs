// "Protected typing" (Security tab): keeping other programs from reading the master
// password while it is typed.
//
// macOS has a switch for this ("secure input"): while it is on, the system hands key
// presses to this app only. Asterisk turns it on while the master password box has the
// cursor and off again the moment it loses it.
//
// Windows has no such switch: any program may ask to be told about every key. What it has
// is separate desktops. The master password is typed on a desktop of its own, where the
// programs running on your normal desktop are simply not present. That desktop shows one
// window, drawn here with plain Windows calls: the Asterisk mark, the title, a password
// box and the Unlock button.
//
// What neither can do: stop a program that has taken over the whole computer.
//
// Everything on the Windows side is written to end by itself: every path switches back to
// the normal desktop, and the private screen closes on its own after two minutes.

use serde::Deserialize;

// The words on the private screen (the app passes them in the chosen language)
#[derive(Deserialize)]
pub struct Texts {
    pub title: String,
    pub sub: String,
    pub button: String,
    pub hint: String,
    pub back: String,
    pub error: String,
    // shown under the card while Caps Lock is on
    #[serde(default)]
    pub caps: String,
}

// Ok(Some(password)), Ok(None) = closed without one, Err = the private screen couldn't be shown
#[cfg(target_os = "windows")]
pub fn prompt(texts: Texts) -> Result<Option<String>, String> {
    win::ask(texts)
}

#[cfg(not(target_os = "windows"))]
pub fn prompt(_texts: Texts) -> Result<Option<String>, String> {
    Err("not available on this system".into())
}

// Windows needs a few seconds to set a private screen up the first time. This gets it ready
// ahead of time (when the lock screen appears), so it opens at once when it's asked for.
#[cfg(target_os = "windows")]
pub fn warm() {
    win::warm()
}

#[cfg(not(target_os = "windows"))]
pub fn warm() {}

// macOS: secure input on or off. Calls are kept in balance, so "off" twice is harmless.
#[cfg(target_os = "macos")]
pub fn secure_input(on: bool) {
    use std::sync::atomic::{AtomicBool, Ordering};
    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn EnableSecureEventInput() -> i32;
        fn DisableSecureEventInput() -> i32;
    }
    static ON: AtomicBool = AtomicBool::new(false);
    if on {
        if !ON.swap(true, Ordering::SeqCst) {
            unsafe { EnableSecureEventInput() };
        }
    } else if ON.swap(false, Ordering::SeqCst) {
        unsafe { DisableSecureEventInput() };
    }
}

#[cfg(not(target_os = "macos"))]
pub fn secure_input(_on: bool) {}

#[cfg(target_os = "windows")]
mod win {
    use super::Texts;
    use std::ffi::c_void;
    use std::ptr::{null, null_mut};
    use std::sync::mpsc::{channel, Receiver, Sender};
    use std::sync::Mutex;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW;
    use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
    use windows_sys::Win32::UI::Input::Ime::ImmDisableIME;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::{
        BeginPaint, CreateFontW, InvalidateRect, GetDC, ReleaseDC, UpdateWindow, DT_CALCRECT, CreatePen, CreateSolidBrush, DeleteObject, DrawTextW, EndPaint, FillRect, RoundRect,
        SelectObject, SetBkColor, SetBkMode, SetStretchBltMode, SetTextColor, StretchDIBits, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, CLEARTYPE_QUALITY, DEFAULT_CHARSET, DIB_RGB_COLORS, DT_CENTER, DT_NOPREFIX, DT_SINGLELINE, DT_VCENTER,
        DT_WORDBREAK, HALFTONE, HBRUSH, HDC, HFONT, HPEN, PAINTSTRUCT, PS_SOLID, SRCCOPY, TRANSPARENT,
    };
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::StationsAndDesktops::{
        CloseDesktop, CreateDesktopW, GetThreadDesktop, SetThreadDesktop, SwitchDesktop, HDESK,
    };
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;
    use windows_sys::Win32::UI::HiDpi::GetDpiForSystem;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetKeyState, SetFocus, VK_CAPITAL, VK_ESCAPE, VK_RETURN};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallWindowProcW, CreateWindowExW, DefWindowProcW, MoveWindow, PeekMessageW, PM_REMOVE, SW_HIDE, WM_QUIT, GWLP_WNDPROC, WNDPROC, DispatchMessageW, GetMessageW, GetSystemMetrics, GetWindowLongPtrW,
        GetWindowTextLengthW, GetWindowTextW, KillTimer, LoadCursorW, PostQuitMessage, RegisterClassW, SendMessageW,
        SetForegroundWindow, SetTimer, SetWindowLongPtrW, SetWindowTextW, ShowWindow, TranslateMessage,
        ES_AUTOHSCROLL, ES_PASSWORD, GWLP_USERDATA, IDC_ARROW, MSG, SM_CXSCREEN, SM_CXVIRTUALSCREEN, SM_CYSCREEN,
        SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SW_SHOW, WM_CLOSE, WM_CTLCOLOREDIT,
        WM_ERASEBKGND, WM_KEYDOWN, WM_KEYUP, WM_LBUTTONUP, WM_PAINT, WM_SETFOCUS, WM_SETFONT, WM_TIMER, WNDCLASSW, WS_CHILD,
        WS_POPUP, WS_VISIBLE,
    };

    // The mark, 128 x 128, already laid on the card's colour (blue, green, red, unused per dot)
    static MARK: &[u8] = include_bytes!("../windows/secure-mark.bgra");
    const MARK_SIZE: i32 = 128;
    const EM_SETLIMITTEXT: u32 = 0x00C5;
    const EM_SHOWBALLOONTIP: u32 = 0x1503;
    // the password box's own handler, kept so ours can pass everything else on to it
    static EDIT_PROC: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);
    const GENERIC_ALL: u32 = 0x1000_0000;
    const CLOSE_AFTER_MS: u32 = 120_000;

    // colours as Windows wants them: 0x00BBGGRR
    const fn rgb(r: u32, g: u32, b: u32) -> u32 { r | (g << 8) | (b << 16) }
    const BACK: u32 = rgb(7, 7, 10);
    const CARD: u32 = rgb(20, 20, 23);
    const CARD_EDGE: u32 = rgb(48, 48, 54);
    const FIELD: u32 = rgb(38, 38, 43);
    const WHITE: u32 = rgb(255, 255, 255);
    const MUTED: u32 = rgb(160, 160, 170);
    const BUTTON: u32 = rgb(238, 238, 242);
    const BUTTON_TEXT: u32 = rgb(12, 12, 14);
    const DANGER: u32 = rgb(255, 99, 88);

    fn wide(text: &str) -> Vec<u16> { text.encode_utf16().chain(std::iter::once(0)).collect() }

    struct State {
        edit: HWND,
        title: Vec<u16>, sub: Vec<u16>, button: Vec<u16>, hint: Vec<u16>, back: Vec<u16>, error: Vec<u16>, caps: Vec<u16>,
        f_title: HFONT, f_text: HFONT, f_small: HFONT, f_button: HFONT,
        b_back: HBRUSH, b_card: HBRUSH, b_field: HBRUSH, b_button: HBRUSH, p_card: HPEN, p_none: HPEN,
        card: RECT, mark: RECT, r_title: RECT, r_sub: RECT, field: RECT, r_error: RECT, r_button: RECT, r_hint: RECT, r_back: RECT, r_caps: RECT,
        radius: i32,
        answer: Option<String>,
    }

    // The private screen is set up once, on a thread of its own (a thread that already owns
    // windows can't move to another desktop), and then kept: the desktop, the window and the
    // password box stay ready, hidden, and each request only fills in the words and shows them.
    type Reply = Result<Option<String>, String>;
    struct Job { texts: Texts, reply: Sender<Reply> }
    static WORKER: Mutex<Option<Sender<Job>>> = Mutex::new(None);

    fn worker() -> Option<Sender<Job>> {
        let mut guard = WORKER.lock().ok()?;
        if guard.is_none() {
            let (tx, rx) = channel::<Job>();
            std::thread::spawn(move || unsafe { serve(rx) });
            *guard = Some(tx);
        }
        guard.clone()
    }

    fn forget() { if let Ok(mut guard) = WORKER.lock() { *guard = None; } }

    pub fn warm() { let _ = worker(); }

    pub fn ask(texts: Texts) -> Reply {
        let stopped = || "the private screen stopped unexpectedly".to_string();
        let (tx, rx) = channel::<Reply>();
        let Some(to_worker) = worker() else { return Err(stopped()) };
        if to_worker.send(Job { texts, reply: tx }).is_err() { forget(); return Err(stopped()); }
        match rx.recv() { Ok(reply) => reply, Err(_) => { forget(); Err(stopped()) } }
    }

    struct Stage { home: HDESK, private: HDESK, hwnd: HWND, state: *mut State, dpi: i32 }

    unsafe fn serve(jobs: Receiver<Job>) {
        let stage = build();
        for job in jobs {
            let reply = match &stage { Ok(stage) => show(stage, &job.texts), Err(why) => Err(why.clone()) };
            let _ = job.reply.send(reply);
        }
    }

    unsafe fn font(px: i32, weight: i32) -> HFONT {
        let face = wide("Segoe UI");
        CreateFontW(-px, 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET as u32, 0, 0, CLEARTYPE_QUALITY as u32, 0, face.as_ptr())
    }

    // Once: the private desktop, the window that covers it and the password box. Nothing is
    // shown yet; the screen stays on the normal desktop.
    unsafe fn build() -> Result<Stage, String> {
        let home: HDESK = GetThreadDesktop(GetCurrentThreadId());
        if home.is_null() { return Err("no desktop".into()); }
        let name = wide(&format!("AsteriskPrivate{}", std::process::id()));
        // The private desktop is closed to every other program: its access list names nobody
        // but Windows itself, and takes away the owner's usual right to change that list.
        // Asterisk keeps working on it through the handle it gets here. (Without this, any
        // program running as you could open the desktop by its name.)
        let rules = wide("D:P(A;;GA;;;SY)(A;;RC;;;OW)");
        let mut descriptor: *mut c_void = null_mut();
        let locked = ConvertStringSecurityDescriptorToSecurityDescriptorW(rules.as_ptr(), 1, &mut descriptor, null_mut()) != 0;
        let attributes = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor,
            bInheritHandle: 0,
        };
        let mut private: HDESK = CreateDesktopW(name.as_ptr(), null(), null(), 0, GENERIC_ALL, if locked { &attributes } else { null() });
        // a PC that refuses the closed desktop still gets the ordinary one
        if private.is_null() && locked { private = CreateDesktopW(name.as_ptr(), null(), null(), 0, GENERIC_ALL, null()); }
        if locked { LocalFree(descriptor); }
        if private.is_null() { return Err("the private screen couldn't be made".into()); }
        if SetThreadDesktop(private) == 0 {
            CloseDesktop(private);
            return Err("the private screen couldn't be entered".into());
        }
        // a password box has no use for typing helpers for other scripts, and starting them
        // on a desktop where they don't run is slow
        ImmDisableIME(0);

        let instance = GetModuleHandleW(null());
        let class = wide("AsteriskPrivateScreen");
        let wc = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: instance,
            hIcon: null_mut(),
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            hbrBackground: null_mut(),
            lpszMenuName: null(),
            lpszClassName: class.as_ptr(),
        };
        if RegisterClassW(&wc) == 0 { return Err("the private window couldn't be prepared".into()); }

        // sizes follow the screen's scaling (100 % = 96)
        let dpi = match GetDpiForSystem() { 0 => 96, d => d as i32 };
        let s = |v: i32| v * dpi / 96;
        let none = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        let state = Box::into_raw(Box::new(State {
            edit: null_mut(),
            title: wide(""), sub: wide(""), button: wide(""), hint: wide(""), back: wide(""), error: wide(""), caps: wide(""),
            f_title: font(s(27), 700), f_text: font(s(15), 400), f_small: font(s(13), 400), f_button: font(s(16), 700),
            b_back: CreateSolidBrush(BACK), b_card: CreateSolidBrush(CARD), b_field: CreateSolidBrush(FIELD), b_button: CreateSolidBrush(BUTTON),
            p_card: CreatePen(PS_SOLID, 1, CARD_EDGE), p_none: CreatePen(PS_SOLID, 1, FIELD),
            card: none, mark: none, r_title: none, r_sub: none, field: none, r_error: none, r_button: none, r_hint: none, r_back: none, r_caps: none,
            radius: s(28),
            answer: None,
        }));

        let empty = wide("");
        let hwnd = CreateWindowExW(0, class.as_ptr(), empty.as_ptr(), WS_POPUP, 0, 0, 1, 1, null_mut(), null_mut(), instance, null());
        if hwnd.is_null() { return Err("the private window couldn't be opened".into()); }
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, state as isize);

        // the password box: a plain Windows text box that shows dots, inside the drawn field
        let edit_class = wide("EDIT");
        let edit = CreateWindowExW(
            0, edit_class.as_ptr(), empty.as_ptr(),
            WS_CHILD | WS_VISIBLE | (ES_AUTOHSCROLL as u32) | (ES_PASSWORD as u32),
            0, 0, 1, 1, hwnd, null_mut(), instance, null(),
        );
        if edit.is_null() { return Err("the password box couldn't be made".into()); }
        (*state).edit = edit;
        SendMessageW(edit, WM_SETFONT, (*state).f_text as usize, 1);
        SendMessageW(edit, EM_SETLIMITTEXT, 256, 0);
        // no Windows balloon over the box: its "Caps Lock is on" one shows up blank here and
        // covers the button. The private screen writes that note itself, under the card.
        EDIT_PROC.store(SetWindowLongPtrW(edit, GWLP_WNDPROC, edit_proc as *const () as isize), std::sync::atomic::Ordering::SeqCst);
        Ok(Stage { home, private, hwnd, state, dpi })
    }

    // Each time: lay the words out, draw, switch the screen over, wait for the password,
    // switch back. Whatever happens in between, the screen ends on the normal desktop.
    unsafe fn show(stage: &Stage, texts: &Texts) -> Reply {
        let (hwnd, state, dpi) = (stage.hwnd, stage.state, stage.dpi);
        let st = &mut *state;
        let s = |v: i32| v * dpi / 96;
        // the window covers every screen; the card sits in the middle of the main one
        let (vx, vy) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN));
        let (vw, vh) = (GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1), GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1));
        let (pw, ph) = (GetSystemMetrics(SM_CXSCREEN).max(1), GetSystemMetrics(SM_CYSCREEN).max(1));
        let has_error = !texts.error.is_empty();
        st.title = wide(&texts.title); st.sub = wide(&texts.sub); st.button = wide(&texts.button);
        st.hint = wide(&texts.hint); st.back = wide(&texts.back); st.error = wide(&texts.error); st.caps = wide(&texts.caps);
        st.answer = None;
        // the line under the title wraps when it's long: measure how tall it gets (3 lines at most)
        let mut sub_h = s(24);
        let screen = GetDC(null_mut());
        if !screen.is_null() {
            let old = SelectObject(screen, st.f_text as _);
            let mut m = RECT { left: 0, top: 0, right: s(400) - s(64), bottom: 0 };
            let h = DrawTextW(screen, st.sub.as_ptr(), -1, &mut m, DT_CALCRECT | DT_CENTER | DT_WORDBREAK | DT_NOPREFIX);
            SelectObject(screen, old);
            ReleaseDC(null_mut(), screen);
            sub_h = h.clamp(s(24), s(66));
        }
        let (cw, ch) = (s(400), s(if has_error { 368 } else { 340 }) + sub_h - s(24));
        let (cx, cy) = (-vx + (pw - cw) / 2, -vy + (ph - ch) / 2 - s(20));
        let rect = |l: i32, t: i32, w: i32, h: i32| RECT { left: l, top: t, right: l + w, bottom: t + h };
        let inner = (cx + s(32), cw - s(64));
        let mut y = cy + s(34);
        st.card = rect(cx, cy, cw, ch);
        st.mark = rect(cx + (cw - s(62)) / 2, y, s(62), s(62)); y += s(62) + s(14);
        st.r_title = rect(cx, y, cw, s(38)); y += s(38) + s(2);
        st.r_sub = rect(inner.0, y, inner.1, sub_h); y += sub_h + s(20);
        st.field = rect(inner.0, y, inner.1, s(50)); y += s(50);
        st.r_error = rect(inner.0, y + s(8), inner.1, s(20)); if has_error { y += s(28); }
        y += s(16);
        st.r_button = rect(inner.0, y, inner.1, s(50));
        st.r_hint = rect(cx - s(120), cy + ch + s(18), cw + s(240), s(22));
        st.r_back = rect(cx - s(120), cy + ch + s(42), cw + s(240), s(22));
        st.r_caps = rect(cx - s(120), cy + ch + s(74), cw + s(240), s(22));

        let empty = wide("");
        let eh = s(24);
        SetWindowTextW(st.edit, empty.as_ptr());
        MoveWindow(hwnd, vx, vy, vw, vh, 0);
        MoveWindow(st.edit, st.field.left + s(18), st.field.top + (s(50) - eh) / 2, inner.1 - s(36), eh, 0);

        // drawn first, shown after: the private screen never appears empty
        ShowWindow(hwnd, SW_SHOW);
        InvalidateRect(hwnd, null(), 1);
        UpdateWindow(hwnd);
        if SwitchDesktop(stage.private) == 0 {
            ShowWindow(hwnd, SW_HIDE);
            return Err("the private screen couldn't be shown".into());
        }
        SetForegroundWindow(hwnd);
        SetFocus(st.edit);
        SetTimer(hwnd, 1, CLOSE_AFTER_MS, None);

        let mut msg: MSG = std::mem::zeroed();
        // nothing left over from the last time may close this one or type into it
        while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
            if msg.message == WM_KEYDOWN || msg.message == WM_QUIT { continue; }
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            // Caps Lock pressed: the note under the card appears or goes
            if (msg.message == WM_KEYDOWN || msg.message == WM_KEYUP) && msg.wParam == VK_CAPITAL as usize {
                InvalidateRect(hwnd, &(*state).r_caps, 1);
            }
            if msg.message == WM_KEYDOWN {
                if msg.wParam == VK_RETURN as usize { submit(state); continue; }
                if msg.wParam == VK_ESCAPE as usize { PostQuitMessage(0); continue; }
            }
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        KillTimer(hwnd, 1);
        SwitchDesktop(stage.home);
        SetWindowTextW((*state).edit, empty.as_ptr());
        ShowWindow(hwnd, SW_HIDE);
        Ok((*state).answer.take())
    }

    // Take what was typed, wipe the box, close. An empty box does nothing.
    unsafe fn submit(state: *mut State) {
        let edit = (*state).edit;
        let len = GetWindowTextLengthW(edit);
        if len <= 0 { return; }
        let mut buf = vec![0u16; len as usize + 1];
        let got = GetWindowTextW(edit, buf.as_mut_ptr(), buf.len() as i32).max(0) as usize;
        (*state).answer = Some(String::from_utf16_lossy(&buf[..got.min(buf.len())]));
        for c in buf.iter_mut() { *c = 0; }
        let empty = wide("");
        SetWindowTextW(edit, empty.as_ptr());
        PostQuitMessage(0);
    }

    unsafe fn line(hdc: HDC, text: &[u16], rect: &RECT, font: HFONT, colour: u32, flags: u32) {
        if text.len() <= 1 { return; }
        SelectObject(hdc, font as _);
        SetTextColor(hdc, colour);
        let mut r = *rect;
        DrawTextW(hdc, text.as_ptr(), -1, &mut r, flags | DT_NOPREFIX);
    }

    unsafe fn paint(hwnd: HWND, st: &State) {
        let mut ps: PAINTSTRUCT = std::mem::zeroed();
        let hdc = BeginPaint(hwnd, &mut ps);
        if hdc.is_null() { return; }
        FillRect(hdc, &ps.rcPaint, st.b_back);
        SetBkMode(hdc, TRANSPARENT as i32);

        // the card
        SelectObject(hdc, st.b_card as _);
        SelectObject(hdc, st.p_card as _);
        RoundRect(hdc, st.card.left, st.card.top, st.card.right, st.card.bottom, st.radius * 2, st.radius * 2);

        // the mark
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = MARK_SIZE;
        info.bmiHeader.biHeight = -MARK_SIZE; // top row first
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB as u32;
        SetStretchBltMode(hdc, HALFTONE as i32);
        if MARK.len() == (MARK_SIZE * MARK_SIZE * 4) as usize {
            StretchDIBits(
                hdc, st.mark.left, st.mark.top, st.mark.right - st.mark.left, st.mark.bottom - st.mark.top,
                0, 0, MARK_SIZE, MARK_SIZE, MARK.as_ptr() as *const c_void, &info, DIB_RGB_COLORS, SRCCOPY,
            );
        }

        let centred = DT_CENTER | DT_SINGLELINE | DT_VCENTER;
        line(hdc, &st.title, &st.r_title, st.f_title, WHITE, centred);
        line(hdc, &st.sub, &st.r_sub, st.f_text, MUTED, DT_CENTER | DT_WORDBREAK);

        // the field behind the password box
        SelectObject(hdc, st.b_field as _);
        SelectObject(hdc, st.p_none as _);
        let fr = (st.field.bottom - st.field.top) * 16 / 50 * 2;
        RoundRect(hdc, st.field.left, st.field.top, st.field.right, st.field.bottom, fr, fr);

        line(hdc, &st.error, &st.r_error, st.f_small, DANGER, centred);

        // the button
        SelectObject(hdc, st.b_button as _);
        let pen = CreatePen(PS_SOLID, 1, BUTTON);
        SelectObject(hdc, pen as _);
        let h = st.r_button.bottom - st.r_button.top;
        RoundRect(hdc, st.r_button.left, st.r_button.top, st.r_button.right, st.r_button.bottom, h, h);
        SelectObject(hdc, st.p_none as _);
        DeleteObject(pen as _);
        line(hdc, &st.button, &st.r_button, st.f_button, BUTTON_TEXT, centred);

        line(hdc, &st.hint, &st.r_hint, st.f_small, MUTED, DT_CENTER | DT_WORDBREAK);
        line(hdc, &st.back, &st.r_back, st.f_small, MUTED, centred);
        if GetKeyState(VK_CAPITAL as i32) & 1 != 0 { line(hdc, &st.caps, &st.r_caps, st.f_small, WHITE, centred); }
        EndPaint(hwnd, &ps);
    }

    unsafe extern "system" fn edit_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if msg == EM_SHOWBALLOONTIP { return 0; }
        let old: WNDPROC = std::mem::transmute(EDIT_PROC.load(std::sync::atomic::Ordering::SeqCst));
        CallWindowProcW(old, hwnd, msg, wparam, lparam)
    }

    unsafe extern "system" fn proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        let state = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut State;
        match msg {
            WM_PAINT if !state.is_null() => { paint(hwnd, &*state); 0 }
            WM_ERASEBKGND => 1,
            // the password box: white text on the field's colour
            WM_CTLCOLOREDIT if !state.is_null() => {
                let hdc = wparam as HDC;
                SetTextColor(hdc, WHITE);
                SetBkColor(hdc, FIELD);
                (*state).b_field as LRESULT
            }
            WM_SETFOCUS if !state.is_null() && !(*state).edit.is_null() => { SetFocus((*state).edit); 0 }
            WM_LBUTTONUP if !state.is_null() => {
                let (x, y) = ((lparam & 0xFFFF) as i16 as i32, ((lparam >> 16) & 0xFFFF) as i16 as i32);
                let b = &(*state).r_button;
                if x >= b.left && x < b.right && y >= b.top && y < b.bottom { submit(state); }
                else { SetFocus((*state).edit); }
                0
            }
            // nobody there for two minutes: close, back to the normal desktop
            WM_TIMER => { KillTimer(hwnd, 1); PostQuitMessage(0); 0 }
            WM_CLOSE => { PostQuitMessage(0); 0 }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }
}
