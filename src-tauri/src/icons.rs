// Account icons that arrive after install.
//
// beepinho publishes a small catalog (names + PNG pictures) in the public asterisk-releases
// repository. Asterisk fetches it at the same moments it checks for updates, and only when
// that is switched on. Nothing about the user is sent: it is a plain download.
//
// The catalog is signed with the same private key as the updates, and this file refuses
// anything that doesn't carry a valid signature. So even someone who took over the GitHub
// account could not plant pictures: they don't have the key. On top of that every picture
// must be a PNG, small, and match the checksum written in the signed catalog.
//
// Icons are kept in the app's own folder (icons/) and used offline from then on.

use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const BASE_URL: &str = "https://raw.githubusercontent.com/beepinho/asterisk-releases/main/icons/";
const MAX_CATALOG_BYTES: usize = 256 * 1024;
const MAX_ICON_BYTES: u64 = 100 * 1024;
const MAX_ICONS: usize = 500;
const MAX_PIXELS: u32 = 1024;
const DIR: &str = "icons";
const CATALOG_FILE: &str = "catalog.json";

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct CatalogIcon {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub file: String,
    pub sha256: String,
    pub size: u64,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct Catalog {
    pub v: u32,
    pub version: String,
    pub icons: Vec<CatalogIcon>,
}

// What the app window gets: the catalog with each picture inlined, ready to show
#[derive(Serialize, Clone, Debug)]
pub struct IconOut {
    pub id: String,
    pub name: String,
    pub aliases: Vec<String>,
    pub data: String, // data:image/png;base64,...
}
#[derive(Serialize, Clone, Debug)]
pub struct CatalogOut {
    pub version: String,
    pub icons: Vec<IconOut>,
}

// The update public key from tauri.conf.json, so there is exactly one key to trust
fn public_key() -> Result<PublicKey, String> {
    let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).map_err(|e| e.to_string())?;
    let b64 = conf["plugins"]["updater"]["pubkey"].as_str().ok_or("no update key in the app")?;
    decode_public_key(b64)
}

fn decode_public_key(b64: &str) -> Result<PublicKey, String> {
    let text = base64::engine::general_purpose::STANDARD.decode(b64.trim()).map_err(|e| e.to_string())?;
    let text = String::from_utf8(text).map_err(|e| e.to_string())?;
    PublicKey::decode(&text).map_err(|e| e.to_string())
}

fn verify(data: &[u8], sig_b64: &str) -> Result<(), String> {
    verify_with(&public_key()?, data, sig_b64)
}

// The .sig file is what `tauri signer sign` writes: the minisign signature, base64-encoded
fn verify_with(key: &PublicKey, data: &[u8], sig_b64: &str) -> Result<(), String> {
    let sig_text = base64::engine::general_purpose::STANDARD.decode(sig_b64.trim()).map_err(|_| "signature isn't base64")?;
    let sig_text = String::from_utf8(sig_text).map_err(|_| "signature isn't text")?;
    let sig = Signature::decode(&sig_text).map_err(|e| e.to_string())?;
    key.verify(data, &sig, true).map_err(|_| "the catalog's signature doesn't match".to_string())
}

fn good_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 40 && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') && !s.starts_with('-')
}
fn good_hex(s: &str) -> bool {
    s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit())
}
fn good_version(s: &str) -> bool {
    !s.is_empty() && s.len() <= 32 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
}

fn check_catalog(c: &Catalog) -> Result<(), String> {
    if c.v != 1 { return Err("unknown catalog version".into()); }
    if !good_version(&c.version) { return Err("bad catalog version".into()); }
    if c.icons.len() > MAX_ICONS { return Err("too many icons".into()); }
    let mut seen = std::collections::HashSet::new();
    for i in &c.icons {
        if !good_id(&i.id) || !seen.insert(i.id.clone()) { return Err(format!("bad icon id: {}", i.id)); }
        if i.name.trim().is_empty() || i.name.chars().count() > 60 { return Err(format!("bad name for {}", i.id)); }
        if i.aliases.len() > 20 || i.aliases.iter().any(|a| a.chars().count() > 40) { return Err(format!("bad aliases for {}", i.id)); }
        if i.file != format!("{}.png", i.id) { return Err(format!("bad file name for {}", i.id)); }
        if !good_hex(&i.sha256) { return Err(format!("bad checksum for {}", i.id)); }
        if i.size == 0 || i.size > MAX_ICON_BYTES { return Err(format!("{} is too big", i.id)); }
    }
    Ok(())
}

// A real PNG, and not absurdly large in pixels
fn looks_like_png(bytes: &[u8]) -> bool {
    if bytes.len() < 33 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" || &bytes[12..16] != b"IHDR" { return false; }
    let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    (1..=MAX_PIXELS).contains(&w) && (1..=MAX_PIXELS).contains(&h)
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{:02x}", b)).collect()
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join(DIR);
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

fn read_catalog(dir: &Path) -> Option<Catalog> {
    let text = fs::read_to_string(dir.join(CATALOG_FILE)).ok()?;
    let c: Catalog = serde_json::from_str(&text).ok()?;
    check_catalog(&c).ok()?;
    Some(c)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

async fn fetch(client: &reqwest::Client, name: &str, limit: usize) -> Result<Vec<u8>, String> {
    let res = client.get(format!("{BASE_URL}{name}")).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() { return Err(format!("{name}: {}", res.status())); }
    if let Some(len) = res.content_length() {
        if len as usize > limit { return Err(format!("{name} is too big")); }
    }
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > limit { return Err(format!("{name} is too big")); }
    Ok(bytes.to_vec())
}

fn client() -> Result<reqwest::Client, String> {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .user_agent(format!("Asterisk/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())
}

// Fetch the catalog; keep it only if the signature is right. Returns the new version when
// something changed, None when the stored catalog is already the latest.
pub async fn refresh(app: AppHandle) -> Result<Option<String>, String> {
    let dir = dir(&app)?;
    let client = client()?;
    let data = fetch(&client, CATALOG_FILE, MAX_CATALOG_BYTES).await?;
    let sig = fetch(&client, "catalog.json.sig", 4096).await?;
    verify(&data, std::str::from_utf8(&sig).map_err(|_| "signature isn't text")?)?;
    let catalog: Catalog = serde_json::from_slice(&data).map_err(|e| e.to_string())?;
    check_catalog(&catalog)?;
    if read_catalog(&dir).map(|c| c.version) == Some(catalog.version.clone()) {
        return Ok(None);
    }
    // pictures: download the ones we don't have, verify each against the signed checksum
    for icon in &catalog.icons {
        let path = dir.join(format!("{}.png", icon.sha256));
        if let Ok(meta) = fs::metadata(&path) {
            if meta.len() == icon.size { continue; }
        }
        let bytes = fetch(&client, &icon.file, MAX_ICON_BYTES as usize).await?;
        if bytes.len() as u64 != icon.size || sha256_hex(&bytes) != icon.sha256 {
            return Err(format!("{} doesn't match its checksum", icon.file));
        }
        if !looks_like_png(&bytes) {
            return Err(format!("{} isn't a PNG picture", icon.file));
        }
        write_atomic(&path, &bytes)?;
    }
    write_atomic(&dir.join(CATALOG_FILE), &data)?;
    // tidy: pictures no catalog refers to any more
    let keep: std::collections::HashSet<String> = catalog.icons.iter().map(|i| format!("{}.png", i.sha256)).collect();
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.ends_with(".png") && !keep.contains(&name) { let _ = fs::remove_file(e.path()); }
        }
    }
    Ok(Some(catalog.version))
}

// The stored catalog with its pictures, for the app window (None until the first download)
pub fn current(app: AppHandle) -> Option<CatalogOut> {
    let dir = dir(&app).ok()?;
    let c = read_catalog(&dir)?;
    let mut icons = Vec::with_capacity(c.icons.len());
    for i in c.icons {
        let Ok(bytes) = fs::read(dir.join(format!("{}.png", i.sha256))) else { continue };
        if bytes.len() as u64 != i.size || !looks_like_png(&bytes) || sha256_hex(&bytes) != i.sha256 { continue; }
        icons.push(IconOut {
            id: i.id, name: i.name, aliases: i.aliases,
            data: format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes)),
        });
    }
    Some(CatalogOut { version: c.version, icons })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn png_check() {
        let mut png = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
        png.extend_from_slice(&64u32.to_be_bytes());
        png.extend_from_slice(&64u32.to_be_bytes());
        png.extend_from_slice(&[0; 20]);
        assert!(looks_like_png(&png));
        assert!(!looks_like_png(b"GIF89a..........................................."));
        let mut huge = png.clone();
        huge[16..20].copy_from_slice(&5000u32.to_be_bytes());
        assert!(!looks_like_png(&huge));
    }

    #[test]
    fn catalog_rules() {
        let ok = Catalog { v: 1, version: "20261125-1a2b3c".into(), icons: vec![CatalogIcon { id: "starbucks".into(), name: "Starbucks".into(), aliases: vec!["coffee".into()], file: "starbucks.png".into(), sha256: "a".repeat(64), size: 1234 }] };
        assert!(check_catalog(&ok).is_ok());
        let mut bad = ok.clone(); bad.icons[0].file = "../etc/passwd".into(); assert!(check_catalog(&bad).is_err());
        let mut bad = ok.clone(); bad.icons[0].id = "Star Bucks".into(); assert!(check_catalog(&bad).is_err());
        let mut bad = ok.clone(); bad.icons[0].size = 10 * 1024 * 1024; assert!(check_catalog(&bad).is_err());
        let mut bad = ok.clone(); bad.icons.push(ok.icons[0].clone()); assert!(check_catalog(&bad).is_err());
    }

    // A catalog signed with `tauri signer sign` and a throwaway key (made in the test folder)
    #[test]
    fn accepts_a_real_signature_and_nothing_else() {
        let Ok(dir) = std::env::var("ASTERISK_SIG_TEST_DIR") else { return };
        let dir = Path::new(&dir);
        let key = decode_public_key(&fs::read_to_string(dir.join("testkey.pub")).unwrap()).unwrap();
        let data = fs::read(dir.join("catalog.json")).unwrap();
        let sig = fs::read_to_string(dir.join("catalog.json.sig")).unwrap();
        assert!(verify_with(&key, &data, &sig).is_ok(), "a correctly signed catalog is accepted");
        let mut tampered = data.clone();
        tampered[0] = b' ';
        assert!(verify_with(&key, &tampered, &sig).is_err(), "one changed byte is refused");
        // the same file signed by someone else's key (the app's real key) is refused
        assert!(verify_with(&public_key().unwrap(), &data, &sig).is_err());
    }

    #[test]
    fn rejects_unsigned_or_tampered() {
        // the real public key must load, and a made-up signature must fail
        assert!(public_key().is_ok());
        assert!(verify(b"{}", "bm90IGEgc2lnbmF0dXJl").is_err());
    }
}
