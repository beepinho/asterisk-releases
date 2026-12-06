// "This computer" (Security tab): is the protection that comes with the computer switched on?
//
// Asterisk does not look for viruses and never claims to. It only asks the system what it
// already knows about itself, and shows the answer:
//   Windows  the antivirus Windows Security reports (Microsoft Defender or another one),
//            and the firewall
//   Mac      the firewall, the check of apps before they start (Gatekeeper), and the
//            encryption of the disk (FileVault)
// Nothing is changed and nothing leaves the computer. A question the system doesn't answer
// is shown as "couldn't check", never as "on".

use serde::Serialize;
use std::process::Command;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Item {
    pub id: String,     // "antivirus", "firewall", "gatekeeper", "filevault"
    pub state: String,  // "on", "off", "stale" (on, but its virus list is out of date), "unknown"
    pub detail: String, // the product's name, where the system gives one
}

fn item(id: &str, state: &str, detail: &str) -> Item {
    Item { id: id.into(), state: state.into(), detail: detail.into() }
}

fn run(cmd: &mut Command) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no black console window
    }
    let out = cmd.output().ok()?;
    // some of these tools answer on the error channel, or with a non-zero code for "off"
    Some(format!("{}\n{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)))
}

// ---------------------------------------------------------------- Windows

// What the script below prints, one line each:
//   AV|<state number>|<name>     an antivirus known to Windows Security
//   FP|<state number>|<name>     a firewall from another maker
//   FW|True or False|<profile>   Windows' own firewall, per network kind
// The state number is Windows Security's own code: one of its bits says "switched on",
// another says "its list is out of date".
#[cfg(any(target_os = "windows", test))]
fn read_windows(text: &str) -> Vec<Item> {
    let on = |state: u32| state & 0x1000 != 0;
    let stale = |state: u32| state & 0x10 != 0;
    let mut av: Vec<(u32, String)> = vec![];
    let mut other_firewall_on = false;
    let mut profiles: Vec<bool> = vec![];
    for line in text.lines() {
        let parts: Vec<&str> = line.trim().splitn(3, '|').collect();
        if parts.len() != 3 { continue; }
        match parts[0] {
            "AV" => { if let Ok(n) = parts[1].trim().parse::<u32>() { av.push((n, parts[2].trim().to_string())); } }
            "FP" => { if let Ok(n) = parts[1].trim().parse::<u32>() { if on(n) { other_firewall_on = true; } } }
            "FW" => match parts[1].trim().to_ascii_lowercase().as_str() {
                "true" | "1" => profiles.push(true),
                "false" | "0" => profiles.push(false),
                _ => {}
            },
            _ => {}
        }
    }
    let running: Vec<&(u32, String)> = av.iter().filter(|(n, _)| on(*n)).collect();
    let antivirus = if av.is_empty() {
        item("antivirus", "unknown", "")
    } else if running.is_empty() {
        item("antivirus", "off", "")
    } else {
        let names = running.iter().map(|(_, name)| name.as_str()).collect::<Vec<_>>().join(", ");
        // out of date only if every running one is
        item("antivirus", if running.iter().all(|(n, _)| stale(*n)) { "stale" } else { "on" }, &names)
    };
    let firewall = if other_firewall_on || (!profiles.is_empty() && profiles.iter().all(|p| *p)) {
        item("firewall", "on", "")
    } else if profiles.is_empty() {
        item("firewall", "unknown", "")
    } else {
        item("firewall", "off", "")
    };
    vec![antivirus, firewall]
}

#[cfg(target_os = "windows")]
pub fn check() -> Vec<Item> {
    let script = "$a=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue | ForEach-Object { 'AV|' + $_.productState + '|' + $_.displayName }); \
                  $p=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct -ErrorAction SilentlyContinue | ForEach-Object { 'FP|' + $_.productState + '|' + $_.displayName }); \
                  $f=@(Get-NetFirewallProfile -ErrorAction SilentlyContinue | ForEach-Object { 'FW|' + $_.Enabled + '|' + $_.Name }); \
                  ($a + $p + $f) -join \"`n\"";
    let text = run(Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script])).unwrap_or_default();
    read_windows(&text)
}

#[cfg(target_os = "windows")]
pub fn open_settings() {
    // Windows Security, the app that shows and changes all of this
    let _ = run(Command::new("cmd").args(["/C", "start", "", "windowsdefender:"]));
}

// ---------------------------------------------------------------- Mac

// Each tool answers with a short sentence; the words looked for are the ones Apple's tools print.
#[cfg(any(target_os = "macos", test))]
fn read_mac(id: &str, text: Option<String>, on: &[&str], off: &[&str]) -> Item {
    let Some(text) = text else { return item(id, "unknown", "") };
    let low = text.to_lowercase();
    if off.iter().any(|w| low.contains(w)) { item(id, "off", "") }
    else if on.iter().any(|w| low.contains(w)) { item(id, "on", "") }
    else { item(id, "unknown", "") }
}

#[cfg(target_os = "macos")]
pub fn check() -> Vec<Item> {
    vec![
        read_mac("firewall", run(Command::new("/usr/libexec/ApplicationFirewall/socketfilterfw").arg("--getglobalstate")), &["enabled", "state = 1", "state = 2"], &["disabled", "state = 0"]),
        read_mac("gatekeeper", run(Command::new("/usr/sbin/spctl").arg("--status")), &["assessments enabled"], &["assessments disabled"]),
        read_mac("filevault", run(Command::new("/usr/bin/fdesetup").arg("status")), &["filevault is on"], &["filevault is off"]),
    ]
}

#[cfg(target_os = "macos")]
pub fn open_settings() {
    // System Settings → Privacy & Security
    let _ = run(Command::new("/usr/bin/open").arg("x-apple.systempreferences:com.apple.preference.security"));
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn check() -> Vec<Item> { vec![] }
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn open_settings() {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_answers() {
        // Defender on and up to date (397568 = 0x61100), all three firewall profiles on
        let r = read_windows("AV|397568|Windows Defender\nFW|True|Domain\nFW|True|Private\nFW|True|Public\n");
        assert_eq!(r, vec![item("antivirus", "on", "Windows Defender"), item("firewall", "on", "")]);
        // Defender off (393472 = 0x60100), another antivirus on (266240 = 0x41000), one profile off
        let r = read_windows("AV|393472|Windows Defender\r\nAV|266240|Other AV\r\nFW|True|Domain\r\nFW|False|Private\r\nFW|True|Public");
        assert_eq!(r, vec![item("antivirus", "on", "Other AV"), item("firewall", "off", "")]);
        // on, but its list is out of date (397584 = 0x61110)
        assert_eq!(read_windows("AV|397584|Windows Defender")[0], item("antivirus", "stale", "Windows Defender"));
        // nothing switched on; Windows' firewall off but another maker's on (0x1000 set)
        let r = read_windows("AV|393472|Windows Defender\nFP|266240|Other firewall\nFW|False|Public");
        assert_eq!(r, vec![item("antivirus", "off", ""), item("firewall", "on", "")]);
        // the system said nothing: never shown as on
        assert_eq!(read_windows(""), vec![item("antivirus", "unknown", ""), item("firewall", "unknown", "")]);
        assert_eq!(read_windows("some error text | with | bars"), vec![item("antivirus", "unknown", ""), item("firewall", "unknown", "")]);
    }

    #[test]
    fn mac_answers() {
        let fw = |t: &str| read_mac("firewall", Some(t.into()), &["enabled", "state = 1", "state = 2"], &["disabled", "state = 0"]).state;
        assert_eq!(fw("Firewall is enabled. (State = 1)"), "on");
        assert_eq!(fw("Firewall is disabled. (State = 0)"), "off");
        assert_eq!(fw("something else"), "unknown");
        let fv = |t: &str| read_mac("filevault", Some(t.into()), &["filevault is on"], &["filevault is off"]).state;
        assert_eq!(fv("FileVault is On.\n"), "on");
        assert_eq!(fv("FileVault is Off.\n"), "off");
        let gk = |t: &str| read_mac("gatekeeper", Some(t.into()), &["assessments enabled"], &["assessments disabled"]).state;
        assert_eq!(gk("assessments enabled\n"), "on");
        assert_eq!(gk("assessments disabled\n"), "off");
        assert_eq!(read_mac("gatekeeper", None, &["a"], &["b"]).state, "unknown");
    }
}
