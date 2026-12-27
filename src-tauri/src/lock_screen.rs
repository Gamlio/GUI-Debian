//! Debian Lock Screen Engine (Mẫu 4 Zen Notch OLED):
//! - Verifies real Linux account password via Debian's official `/sbin/unix_chkpwd` PAM helper
//! - Optional custom BLAKE3 local password (4–32 chars)
//! - Never unlocks on empty input

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;

fn default_auth_mode() -> String {
    "system".to_string()
}

fn default_display_name() -> String {
    "Chủ nhân".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockConfig {
    pub display_name: String,
    #[serde(default = "default_auth_mode")]
    pub auth_mode: String,
    pub pin_hash: String,
    pub pin_length: usize,
    pub show_on_startup: bool,
    pub idle_minutes: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockPublicState {
    pub display_name: String,
    pub auth_mode: String,
    pub has_pin: bool,
    pub pin_length: usize,
    pub show_on_startup: bool,
    pub idle_minutes: u32,
}

pub struct LockIdleState(pub Arc<AtomicU32>);

impl LockIdleState {
    pub fn new() -> Self {
        let cfg = load_lock_config_sync();
        Self(Arc::new(AtomicU32::new(cfg.idle_minutes)))
    }
}

impl Default for LockConfig {
    fn default() -> Self {
        Self {
            display_name: default_display_name(),
            auth_mode: default_auth_mode(),
            pin_hash: String::new(),
            pin_length: 0,
            show_on_startup: false,
            idle_minutes: 0,
        }
    }
}

impl LockConfig {
    pub fn to_public(&self) -> LockPublicState {
        let mode = if self.auth_mode == "custom" {
            "custom".to_string()
        } else {
            "system".to_string()
        };
        LockPublicState {
            display_name: if self.display_name.trim().is_empty() {
                default_display_name()
            } else {
                self.display_name.clone()
            },
            auth_mode: mode,
            has_pin: !self.pin_hash.is_empty(),
            pin_length: if self.pin_hash.is_empty() {
                0
            } else {
                self.pin_length.clamp(4, 32)
            },
            show_on_startup: self.show_on_startup,
            idle_minutes: self.idle_minutes,
        }
    }
}

fn config_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("aether-debian")
        .join("lock_config.json")
}

fn hash_secret(secret: &str) -> String {
    let salted = format!("aether-debian-zen-notch-lock-v1:{}", secret);
    blake3::hash(salted.as_bytes()).to_hex().to_string()
}

pub fn load_lock_config_sync() -> LockConfig {
    let mut cfg = fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str::<LockConfig>(&s).ok())
        .unwrap_or_default();
    if cfg.display_name.trim().is_empty() {
        cfg.display_name = default_display_name();
    }
    cfg
}

fn save_lock_config_raw(cfg: &LockConfig) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

pub fn get_lock_public_state_sync() -> LockPublicState {
    load_lock_config_sync().to_public()
}

pub fn save_lock_settings_sync(
    display_name: String,
    show_on_startup: bool,
    idle_minutes: u32,
    idle_atomic: &AtomicU32,
) -> Result<LockPublicState, String> {
    let mut cfg = load_lock_config_sync();
    let clean = display_name.trim().to_string();
    if !clean.is_empty() {
        cfg.display_name = clean;
    }
    cfg.show_on_startup = show_on_startup;
    cfg.idle_minutes = idle_minutes.min(120);
    save_lock_config_raw(&cfg)?;
    idle_atomic.store(cfg.idle_minutes, Ordering::SeqCst);
    Ok(cfg.to_public())
}

pub fn set_lock_auth_mode_sync(mode: String) -> Result<LockPublicState, String> {
    let mut cfg = load_lock_config_sync();
    cfg.auth_mode = if mode == "custom" {
        "custom".to_string()
    } else {
        "system".to_string()
    };
    save_lock_config_raw(&cfg)?;
    Ok(cfg.to_public())
}

pub fn set_lock_pin_sync(new_secret: String) -> Result<LockPublicState, String> {
    let mut cfg = load_lock_config_sync();
    let trimmed = new_secret.trim();
    if trimmed.len() < 4 || trimmed.len() > 32 {
        return Err("Mật khẩu phải gồm 4 đến 32 ký tự".into());
    }
    cfg.pin_hash = hash_secret(trimmed);
    cfg.pin_length = trimmed.len();
    cfg.auth_mode = "custom".to_string();
    save_lock_config_raw(&cfg)?;
    Ok(cfg.to_public())
}

/// Verifies the current Debian user's real Linux account password using standard PAM helper `unix_chkpwd`.
pub fn verify_linux_password(password: &str) -> Result<bool, String> {
    if password.is_empty() {
        return Ok(false);
    }

    let user = std::env::var("USER")
        .or_else(|_| std::env::var("LOGNAME"))
        .unwrap_or_else(|_| {
            Command::new("id")
                .arg("-un")
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default()
        });
    if user.is_empty() {
        return Err("Không xác định được tài khoản Linux".into());
    }

    let helper = ["/sbin/unix_chkpwd", "/usr/sbin/unix_chkpwd", "unix_chkpwd"]
        .into_iter()
        .find(|p| p == &"unix_chkpwd" || PathBuf::from(p).exists())
        .unwrap_or("/sbin/unix_chkpwd");

    let mut child = Command::new(helper)
        .args([&user, "nullok"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Không chạy được unix_chkpwd: {}", e))?;

    if let Some(mut stdin) = child.stdin.take() {
        let mut payload = password.as_bytes().to_vec();
        payload.push(0);
        let _ = stdin.write_all(&payload);
    }

    let status = child
        .wait()
        .map_err(|e| format!("Lỗi chờ xác thực PAM: {}", e))?;
    Ok(status.success())
}

pub fn verify_lock_credential_sync(secret: &str) -> Result<bool, String> {
    if secret.is_empty() {
        return Ok(false);
    }
    let cfg = load_lock_config_sync();
    if cfg.auth_mode == "custom" {
        if cfg.pin_hash.is_empty() {
            return Ok(false);
        }
        return Ok(hash_secret(secret.trim()) == cfg.pin_hash);
    }
    verify_linux_password(secret)
}

/// Returns idle seconds on X11 via `xprintidle` (0 if unavailable).
pub fn get_system_idle_seconds_linux() -> u64 {
    Command::new("xprintidle")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse::<u64>().ok())
        .map(|ms| ms / 1000)
        .unwrap_or(0)
}

/// Syncs Zen Notch wallpaper to desktop/lock settings (GNOME/KDE/feh).
pub fn sync_linux_lock_wallpaper() -> Result<String, String> {
    crate::shell_hud::apply_silk_wallpaper_linux()
}
