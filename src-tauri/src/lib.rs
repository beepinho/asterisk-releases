#[allow(unused_imports)]
use tauri::{AppHandle, Manager, RunEvent};

mod usb;
mod icons;
mod clip;
mod seal;
mod secure;
mod keyfile;
mod guard;

// USB stick: list sticks, set one up (erase + install), and keep its vault copy fresh.
// These run off the main thread, so the window stays responsive while a stick is formatted.
#[tauri::command(async)]
fn usb_drives() -> Vec<usb::Drive> {
    usb::drives()
}

#[tauri::command(async)]
fn usb_setup(id: String, erase: bool, label: String, app_html: String, version: String, vault: String, stick_id: String) -> Result<usb::Drive, String> {
    usb::setup(&id, erase, &label, &app_html, &version, &vault, &stick_id)
}

#[tauri::command(async)]
fn usb_sync(stick_ids: Vec<String>, vault: String, day: String) -> Vec<usb::Synced> {
    usb::sync(&stick_ids, &vault, &day)
}

#[tauri::command(async)]
fn usb_refresh_app(stick_id: String, app_html: String, version: String) -> Result<bool, String> {
    usb::refresh_app(&stick_id, &app_html, &version)
}

#[tauri::command(async)]
fn usb_put_doc(stick_id: String, name: String, contents: String) -> Result<bool, String> {
    usb::put_doc(&stick_id, &name, &contents)
}

#[tauri::command(async)]
fn usb_remove_doc(stick_id: String, name: String) -> Result<bool, String> {
    usb::remove_doc(&stick_id, &name)
}

// Account icons published by beepinho (signed): fetch new ones, or hand over the stored set
#[tauri::command]
async fn icons_refresh(app: AppHandle) -> Result<Option<String>, String> {
    icons::refresh(app).await
}

#[tauri::command(async)]
fn icons_current(app: AppHandle) -> Option<icons::CatalogOut> {
    icons::current(app)
}

// Copy a password so Windows keeps it out of the clipboard history and the cloud clipboard
#[tauri::command]
fn copy_secret(text: String) -> Result<bool, String> {
    clip::copy_secret(&text)
}

// ...and take it off the clipboard again later, if it is still there
#[tauri::command]
fn wipe_secret(text: String) -> Result<bool, String> {
    clip::wipe_secret(&text)
}

// The fingerprint of Asterisk's own program file, for the check at start (seal.rs)
#[tauri::command(async)]
fn app_seal() -> Result<String, String> {
    seal::app_seal()
}

// The key file on a USB stick (keyfile.rs): find it, or put it on a stick
#[tauri::command(async)]
fn keyfile_read() -> Option<String> {
    keyfile::read()
}

#[tauri::command(async)]
fn keyfile_write(id: String, content: String) -> Result<bool, String> {
    keyfile::write(&id, &content)
}

// "This computer" on the Security tab (guard.rs): is the system's own protection on?
#[tauri::command(async)]
fn computer_guard() -> Vec<guard::Item> {
    guard::check()
}

#[tauri::command(async)]
fn computer_guard_open() {
    guard::open_settings()
}

// Protected typing (secure.rs). Windows: ask for the master password on a private desktop.
#[tauri::command(async)]
fn secure_prompt(texts: secure::Texts) -> Result<Option<String>, String> {
    secure::prompt(texts)
}

// Protected typing, Windows: get the private screen ready ahead of time, so it opens at once
#[tauri::command]
fn secure_warm() {
    secure::warm()
}

// Protected typing, macOS: secure input on while the master password box has the cursor
#[tauri::command]
fn secure_input(on: bool) {
    secure::secure_input(on)
}

// Opens the system's print window for what is on screen (the emergency sheet)
#[tauri::command]
fn print_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

// Windows: whether apps are set to light mode (read from the registry; no window exists yet to ask).
// Elsewhere this only matters on the very first start, which then begins dark.
#[cfg(windows)]
fn system_is_light() -> bool {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("reg")
        .args(["query", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "/v", "AppsUseLightTheme"])
        .creation_flags(0x0800_0000) // no console window
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).contains("0x1"))
        .unwrap_or(false)
}
#[cfg(not(windows))]
fn system_is_light() -> bool {
    false
}

// The colour the window was last time (the app writes it to asterisk-window.json whenever its
// background changes); on the very first start, the light or dark one that matches the computer.
fn start_colour(app: &AppHandle) -> tauri::window::Color {
    let saved = app
        .path()
        .app_data_dir()
        .ok()
        .and_then(|d| std::fs::read_to_string(d.join("asterisk-window.json")).ok())
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| {
            let c = v.get("bg")?.as_array()?;
            let n = |i: usize| c.get(i).and_then(|x| x.as_u64()).map(|x| x.min(255) as u8);
            Some((n(0)?, n(1)?, n(2)?))
        });
    let (r, g, b) = saved.unwrap_or_else(|| if system_is_light() { (0xf3, 0xf1, 0xf6) } else { (0x07, 0x07, 0x0a) });
    tauri::window::Color(r, g, b, 255)
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

// Asterisk keeps the desktop side as small as possible: no tray, no background mode,
// no notifications. Closing the window quits the app, which also wipes the unlocked vault
// from memory. The one system-wide shortcut is the panic key, and only while its switch
// on the Security tab is on.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Opening Asterisk again just brings the window to the front
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        // Remembers the window's size and position between launches
        // (not "visible": the app shows the window itself once it's drawn)
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        & !tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                .build(),
        )
        // Save / open dialogs for encrypted backups
        .plugin(tauri_plugin_dialog::init())
        // The encrypted vault file, inside the app's own folder only
        .plugin(tauri_plugin_fs::init())
        // Updates: checks GitHub Releases for a newer signed version, installs it, restarts
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // Opens exactly two things outside the app: the support page and an email to support
        .plugin(tauri_plugin_opener::init())
        // The panic key (registered by the window only while its switch is on)
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![usb_drives, usb_setup, usb_sync, usb_refresh_app, usb_put_doc, usb_remove_doc, print_window, icons_refresh, icons_current, copy_secret, wipe_secret, app_seal, secure_prompt, secure_warm, secure_input, keyfile_read, keyfile_write, computer_guard, computer_guard_open])
        .setup(|app| {
            // The window is painted in Asterisk's own background colour from the very start, so
            // nothing white shows while the page is still loading when the window appears.
            // (The window is made here, not from the config file, so the page area gets the colour
            // when it is created: set afterwards, Windows could still show white for a frame.)
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .cloned()
                .ok_or("no main window in the config")?;
            let colour = start_colour(app.handle());
            let w = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                .background_color(colour)
                .build()?;
            let _ = w.set_background_color(Some(colour));
            // The window starts hidden (no white flash) and the app shows it once it's drawn.
            // Safety net: if that hasn't happened after 6 seconds, show it anyway.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(6));
                if let Some(w) = handle.get_webview_window("main") {
                    if !w.is_visible().unwrap_or(true) {
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while running Asterisk");

    app.run(|app, event| {
        // Mac: clicking Asterisk in the Dock while its window is hidden opens it again
        #[cfg(target_os = "macos")]
        if let RunEvent::Reopen { .. } = event {
            show_main(app);
        }
        let _ = (&app, &event);
    });
}
