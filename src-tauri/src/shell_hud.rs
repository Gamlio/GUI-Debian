//! Debian Aether Desktop Shell (Mẫu 1 — Bottom Pure Capsule + Center Clock + Top Corner Pills + Split Wi-Fi/Audio):
//! - Bottom-Center Floating Capsule (`island`, no redundant clock!) + Slide-up `notch_drawer`
//! - Top-Left Workspace Micro-Pill (`corner_ws`) + Top-Right Telemetry Micro-Pill (`corner_tel`)
//! - Center Desktop Clock (`desktop_clock`) + Dedicated `wifi_flyout` & `audio_flyout`
//! - Fullscreen & manual-collapse auto-hide with bottom-edge mouse peek (`y >= screen_h - 4`)
//! - Real X11/EWMH window switcher (`wmctrl` / `xdotool` / `xprop`), installed `.desktop` search,
//!   4K wallpaper sync (`feh` / `gsettings` / `plasma-apply-wallpaperimage`), and Freedesktop autostart

use jwalk::WalkDir;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use sysinfo::{ProcessesToUpdate, System};
use tauri::{
    window::Color, AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledApp {
    pub name: String,
    pub path: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenWindowItem {
    pub hwnd: isize,
    pub title: String,
    pub process_name: String,
    pub pid: u32,
    pub is_focused: bool,
    pub is_minimized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HudStatus {
    pub island_open: bool,
    pub drawer_open: bool,
    pub clock_open: bool,
    pub spotlight_open: bool,
    pub backdrop_mode: String,
    pub autostart_enabled: bool,
    pub session_name: String,
}

pub struct BackdropState(pub Mutex<String>);

impl BackdropState {
    pub fn new() -> Self {
        Self(Mutex::new("matte".to_string()))
    }
}

pub fn log_line(msg: &str) {
    let dir = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("aether-debian");
    let _ = fs::create_dir_all(&dir);
    if let Ok(mut f) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("aether.log"))
    {
        let ts = chrono::Local::now().format("%H:%M:%S");
        let _ = writeln!(f, "[{}] {}", ts, msg);
    }
}

pub fn detect_desktop_session_linux() -> String {
    if let Ok(v) = std::env::var("AETHER_SESSION") {
        let trimmed = v.trim();
        if !trimmed.is_empty() {
            return if trimmed == "1" {
                "Aether XSession".into()
            } else {
                trimmed.to_string()
            };
        }
    }
    std::env::var("XDG_CURRENT_DESKTOP")
        .or_else(|_| std::env::var("DESKTOP_SESSION"))
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Debian X11".into())
}

fn active_x11_window_id() -> Option<isize> {
    let out = Command::new("xdotool").arg("getactivewindow").output().ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout).trim().parse::<isize>().ok()
}

pub fn get_active_window_title_linux() -> String {
    if let Ok(out) = Command::new("xdotool")
        .args(["getactivewindow", "getwindowname"])
        .output()
    {
        if out.status.success() {
            let t = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !t.is_empty() && !t.starts_with("Aether ") {
                return t;
            }
        }
    }
    "Desktop".into()
}

/// Enumerates real visible X11 client windows via EWMH (`wmctrl -lp`).
pub fn list_open_windows_linux() -> Vec<OpenWindowItem> {
    let Ok(out) = Command::new("wmctrl").args(["-lp"]).output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }

    let fg_id = active_x11_window_id().unwrap_or(0);
    let self_pid = std::process::id();
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, false);
    let pid_map: HashMap<u32, String> = sys
        .processes()
        .iter()
        .map(|(p, proc_)| (p.as_u32(), proc_.name().to_string_lossy().to_string()))
        .collect();

    let mut items = Vec::new();
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        // Format: 0x01e00003  0 12345  hostname Window Title...
        let parts: Vec<&str> = line.splitn(5, |c: char| c.is_whitespace()).collect();
        if parts.len() < 5 {
            continue;
        }
        let wid_hex = parts[0].trim().trim_start_matches("0x");
        let Ok(wid) = isize::from_str_radix(wid_hex, 16) else {
            continue;
        };
        let rest_tokens: Vec<&str> = line.split_whitespace().collect();
        if rest_tokens.len() < 5 {
            continue;
        }
        let pid = rest_tokens[2].parse::<u32>().unwrap_or(0);
        if pid == self_pid {
            continue;
        }
        let title = rest_tokens[4..].join(" ");
        if title.trim().is_empty() || title.starts_with("Aether ") {
            continue;
        }
        let pname = pid_map
            .get(&pid)
            .cloned()
            .unwrap_or_else(|| "App".into());
        items.push(OpenWindowItem {
            hwnd: wid,
            title,
            process_name: pname,
            pid,
            is_focused: wid == fg_id,
            is_minimized: false,
        });
        if items.len() >= 12 {
            break;
        }
    }
    items
}

pub fn activate_window_linux(wid: isize) -> Result<(), String> {
    let fg = active_x11_window_id().unwrap_or(0);
    if fg == wid {
        let _ = Command::new("xdotool")
            .args(["windowminimize", &wid.to_string()])
            .output();
    } else {
        let hex = format!("0x{:x}", wid);
        let _ = Command::new("wmctrl").args(["-ia", &hex]).output();
    }
    Ok(())
}

fn check_fullscreen_and_bottom_cursor_linux(screen_h: f64) -> (bool, bool, bool) {
    let mut is_fs = false;
    if let Some(wid) = active_x11_window_id() {
        // Ignore Aether's own windows (e.g. Lock Curtain / Main) so they never falsely trigger fullscreen-hide
        let title = Command::new("xdotool")
            .args(["getwindowname", &wid.to_string()])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default();
        if !title.starts_with("Aether ") {
            if let Ok(out) = Command::new("xprop")
                .args(["-id", &wid.to_string(), "_NET_WM_STATE"])
                .output()
            {
                let txt = String::from_utf8_lossy(&out.stdout);
                if txt.contains("_NET_WM_STATE_FULLSCREEN") {
                    is_fs = true;
                }
            }
        }
    }

    let sh = screen_h.round() as i32;
    let mut near_bottom_edge = false;
    let mut in_dock_zone = false;
    if let Ok(out) = Command::new("xdotool")
        .args(["getmouselocation", "--shell"])
        .output()
    {
        if out.status.success() {
            let txt = String::from_utf8_lossy(&out.stdout);
            let mut y = 0i32;
            for line in txt.lines() {
                if let Some(v) = line.strip_prefix("Y=") {
                    y = v.trim().parse::<i32>().unwrap_or(0);
                }
            }
            near_bottom_edge = y >= (sh - 4).max(0);
            in_dock_zone = y >= (sh - 82).max(0);
        }
    }
    (is_fs, near_bottom_edge, in_dock_zone)
}

static MANUAL_ISLAND_HIDDEN: AtomicBool = AtomicBool::new(false);
static LAST_MANUAL_HIDE: OnceLock<Mutex<Option<std::time::Instant>>> = OnceLock::new();
static LAST_OVERLAY_BLUR: OnceLock<Mutex<Option<(String, std::time::Instant)>>> = OnceLock::new();
static LAST_OVERLAY_OPEN: OnceLock<Mutex<Option<(String, std::time::Instant)>>> = OnceLock::new();

fn record_overlay_open(label: &str) {
    if let Ok(mut g) = LAST_OVERLAY_OPEN.get_or_init(|| Mutex::new(None)).lock() {
        *g = Some((label.to_string(), std::time::Instant::now()));
    }
}

fn opened_recently(label: &str, within_ms: u128) -> bool {
    if let Ok(g) = LAST_OVERLAY_OPEN.get_or_init(|| Mutex::new(None)).lock() {
        if let Some((ref lbl, ts)) = *g {
            if lbl == label && ts.elapsed().as_millis() <= within_ms {
                return true;
            }
        }
    }
    false
}

fn record_overlay_blur(label: &str) {
    if let Ok(mut g) = LAST_OVERLAY_BLUR.get_or_init(|| Mutex::new(None)).lock() {
        *g = Some((label.to_string(), std::time::Instant::now()));
    }
}

fn blurred_recently(label: &str, within_ms: u128) -> bool {
    if let Ok(mut g) = LAST_OVERLAY_BLUR.get_or_init(|| Mutex::new(None)).lock() {
        if let Some((ref lbl, ts)) = *g {
            if lbl == label && ts.elapsed().as_millis() <= within_ms {
                *g = None;
                return true;
            }
        }
    }
    false
}

pub fn collapse_island_manual(app: &AppHandle) {
    MANUAL_ISLAND_HIDDEN.store(true, Ordering::SeqCst);
    if let Ok(mut g) = LAST_MANUAL_HIDE.get_or_init(|| Mutex::new(None)).lock() {
        *g = Some(std::time::Instant::now());
    }
    for m in [
        "notch_drawer",
        "tray_overflow",
        "wifi_flyout",
        "audio_flyout",
        "calendar_flyout",
        "perf_bento",
    ] {
        if let Some(mw) = app.get_webview_window(m) {
            let _ = mw.hide();
        }
    }
    if let Some(island) = app.get_webview_window("island") {
        let _ = island.hide();
    }
    log_line("bottom dock collapsed manually");
}

pub fn sync_island_fullscreen_state(app: &AppHandle, hidden_by_fs: &AtomicBool) {
    if is_lock_curtain_visible(app) {
        if let Some(lw) = app.get_webview_window("lock_curtain") {
            let _ = lw.set_always_on_top(true);
            if !lw.is_focused().unwrap_or(true) {
                let _ = lw.set_focus();
            }
        }
        return;
    }

    let Some(island) = app.get_webview_window("island") else {
        return;
    };

    let overlay_open = [
        "spotlight",
        "notch_drawer",
        "tray_overflow",
        "wifi_flyout",
        "audio_flyout",
        "calendar_flyout",
        "perf_bento",
    ]
    .iter()
    .any(|lbl| {
        app.get_webview_window(lbl)
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false)
    });

    let (_, screen_h) = monitor_logical_size(app);
    let (is_fs, near_bottom_edge, in_dock_zone) = check_fullscreen_and_bottom_cursor_linux(screen_h);

    if MANUAL_ISLAND_HIDDEN.load(Ordering::SeqCst) {
        let grace_ok = LAST_MANUAL_HIDE
            .get_or_init(|| Mutex::new(None))
            .lock()
            .ok()
            .and_then(|g| g.map(|ts| ts.elapsed().as_millis() >= 900))
            .unwrap_or(true);
        if overlay_open || (grace_ok && near_bottom_edge) {
            MANUAL_ISLAND_HIDDEN.store(false, Ordering::SeqCst);
            hidden_by_fs.store(false, Ordering::SeqCst);
            let _ = island.show();
            let _ = island.set_always_on_top(true);
        }
        return;
    }

    let was_hidden = hidden_by_fs.load(Ordering::SeqCst);
    if is_fs && !overlay_open {
        if was_hidden {
            if near_bottom_edge {
                let _ = island.show();
                let _ = island.set_always_on_top(true);
                hidden_by_fs.store(false, Ordering::SeqCst);
            }
        } else if !in_dock_zone {
            let _ = island.hide();
            for c in ["corner_ws", "corner_tel"] {
                if let Some(cw) = app.get_webview_window(c) {
                    let _ = cw.hide();
                }
            }
            hidden_by_fs.store(true, Ordering::SeqCst);
        }
    } else if was_hidden {
        let _ = island.show();
        let _ = island.set_always_on_top(true);
        let cfg = crate::taskbar_v2::load_island_config_sync();
        if cfg.show_workspaces {
            if let Some(cw) = app.get_webview_window("corner_ws") {
                let _ = cw.show();
            }
        }
        if cfg.show_telemetry_pill {
            if let Some(ct) = app.get_webview_window("corner_tel") {
                let _ = ct.show();
            }
        }
        hidden_by_fs.store(false, Ordering::SeqCst);
    }
}

pub fn is_lock_curtain_visible(app: &AppHandle) -> bool {
    app.get_webview_window("lock_curtain")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

fn hide_other_overlays(app: &AppHandle, keep: &str) {
    for m in [
        "spotlight",
        "notch_drawer",
        "tray_overflow",
        "wifi_flyout",
        "audio_flyout",
        "calendar_flyout",
        "perf_bento",
    ] {
        if m != keep {
            if let Some(mw) = app.get_webview_window(m) {
                let _ = mw.hide();
            }
        }
    }
}

pub fn toggle_notch_drawer(app: &AppHandle) -> Result<bool, String> {
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if app.get_webview_window("notch_drawer").is_none() {
        let _ = ensure_hud_window(app, "notch_drawer", false)?;
    }
    if let Some(win) = app.get_webview_window("notch_drawer") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        if blurred_recently("notch_drawer", 240) {
            return Ok(false);
        }
        hide_other_overlays(app, "notch_drawer");
        record_overlay_open("notch_drawer");
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.emit("notch_drawer-opened", ());
        log_line("notch_drawer opened");
        return Ok(true);
    }
    Ok(false)
}

pub fn hide_notch_drawer(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("notch_drawer") {
        let _ = win.hide();
    }
}

pub fn toggle_wifi_flyout(app: &AppHandle) -> Result<bool, String> {
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if app.get_webview_window("wifi_flyout").is_none() {
        let _ = ensure_hud_window(app, "wifi_flyout", false)?;
    }
    if let Some(win) = app.get_webview_window("wifi_flyout") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        if blurred_recently("wifi_flyout", 240) {
            return Ok(false);
        }
        hide_other_overlays(app, "wifi_flyout");
        record_overlay_open("wifi_flyout");
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.emit("wifi_flyout-opened", ());
        log_line("wifi_flyout opened");
        return Ok(true);
    }
    Ok(false)
}

pub fn hide_wifi_flyout(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("wifi_flyout") {
        let _ = win.hide();
    }
}

pub fn toggle_audio_flyout(app: &AppHandle) -> Result<bool, String> {
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if app.get_webview_window("audio_flyout").is_none() {
        let _ = ensure_hud_window(app, "audio_flyout", false)?;
    }
    if let Some(win) = app.get_webview_window("audio_flyout") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        if blurred_recently("audio_flyout", 240) {
            return Ok(false);
        }
        hide_other_overlays(app, "audio_flyout");
        record_overlay_open("audio_flyout");
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.emit("audio_flyout-opened", ());
        log_line("audio_flyout opened");
        return Ok(true);
    }
    Ok(false)
}

pub fn hide_audio_flyout(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("audio_flyout") {
        let _ = win.hide();
    }
}

pub fn toggle_calendar_flyout(app: &AppHandle) -> Result<bool, String> {
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if app.get_webview_window("calendar_flyout").is_none() {
        let _ = ensure_hud_window(app, "calendar_flyout", false)?;
    }
    if let Some(win) = app.get_webview_window("calendar_flyout") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        if blurred_recently("calendar_flyout", 240) {
            return Ok(false);
        }
        hide_other_overlays(app, "calendar_flyout");
        record_overlay_open("calendar_flyout");
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.emit("calendar_flyout-opened", ());
        log_line("calendar_flyout opened");
        return Ok(true);
    }
    Ok(false)
}

pub fn hide_calendar_flyout(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("calendar_flyout") {
        let _ = win.hide();
    }
}

pub fn open_quick_flyout(app: &AppHandle, tab: &str) -> Result<bool, String> {
    if tab == "audio" {
        toggle_audio_flyout(app)
    } else {
        toggle_wifi_flyout(app)
    }
}

pub fn hide_quick_flyout(app: &AppHandle) {
    hide_wifi_flyout(app);
    hide_audio_flyout(app);
}

pub fn toggle_perf_bento(app: &AppHandle) -> Result<bool, String> {
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if app.get_webview_window("perf_bento").is_none() {
        let _ = ensure_hud_window(app, "perf_bento", false)?;
    }
    if let Some(win) = app.get_webview_window("perf_bento") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        if blurred_recently("perf_bento", 240) {
            return Ok(false);
        }
        hide_other_overlays(app, "perf_bento");
        record_overlay_open("perf_bento");
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.emit("perf_bento-opened", ());
        log_line("perf_bento opened");
        return Ok(true);
    }
    Ok(false)
}

pub fn hide_perf_bento(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("perf_bento") {
        let _ = win.hide();
    }
}

pub fn toggle_tray_overflow(app: &AppHandle) -> Result<bool, String> {
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if app.get_webview_window("tray_overflow").is_none() {
        let _ = ensure_hud_window(app, "tray_overflow", false)?;
    }
    if let Some(win) = app.get_webview_window("tray_overflow") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return Ok(false);
        }
        if blurred_recently("tray_overflow", 240) {
            return Ok(false);
        }
        hide_other_overlays(app, "tray_overflow");
        record_overlay_open("tray_overflow");
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.emit("tray_overflow-opened", ());
        log_line("tray_overflow opened");
        return Ok(true);
    }
    Ok(false)
}

pub fn hide_tray_overflow(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("tray_overflow") {
        let _ = win.hide();
    }
}

pub fn set_spotlight_visible(app: &AppHandle, show: bool) {
    if show {
        // Hide desktop_clock behind Spotlight so giant 120px clock never bleeds through Spotlight!
        if let Some(clk) = app.get_webview_window("desktop_clock") {
            let _ = clk.hide();
        }
        hide_other_overlays(app, "spotlight");
        if let Some(win) = app.get_webview_window("spotlight") {
            record_overlay_open("spotlight");
            let _ = win.show();
            let _ = win.set_always_on_top(true);
            let _ = win.set_focus();
            let _ = win.emit("spotlight-opened", ());
        }
    } else {
        if let Some(win) = app.get_webview_window("spotlight") {
            let _ = win.hide();
        }
        if !is_lock_curtain_visible(app) {
            if let Some(clk) = app.get_webview_window("desktop_clock") {
                let _ = clk.show();
                let _ = clk.set_always_on_bottom(true);
            }
        }
    }
}

/// Deterministic Spotlight toggle for Super / Alt+Space / Ctrl+Shift+Space hotkeys
/// (bypasses mouse-blur debounce so keyboard toggling never drops a press!).
pub fn toggle_spotlight_from_hotkey(app: &AppHandle) -> Result<bool, String> {
    log_line("toggle_spotlight_from_hotkey");
    if is_lock_curtain_visible(app) {
        return Ok(false);
    }
    if let Some(existing) = app.get_webview_window("spotlight") {
        if existing.is_visible().unwrap_or(false) {
            set_spotlight_visible(app, false);
            return Ok(false);
        }
        set_spotlight_visible(app, true);
        return Ok(true);
    }
    let _ = ensure_hud_window(app, "spotlight", false)?;
    set_spotlight_visible(app, true);
    Ok(true)
}

pub fn set_lock_curtain_visible(app: &AppHandle, show: bool) {
    if show {
        for lbl in [
            "spotlight",
            "notch_drawer",
            "tray_overflow",
            "wifi_flyout",
            "audio_flyout",
            "calendar_flyout",
            "perf_bento",
            "desktop_clock",
            "corner_ws",
            "corner_tel",
            "island",
        ] {
            if let Some(w) = app.get_webview_window(lbl) {
                let _ = w.hide();
            }
        }
        if app.get_webview_window("lock_curtain").is_none() {
            let _ = ensure_hud_window(app, "lock_curtain", false);
        }
        if let Some(win) = app.get_webview_window("lock_curtain") {
            let (sw, sh) = monitor_logical_size(app);
            let _ = win.set_size(LogicalSize::new(sw, sh));
            let _ = win.set_position(LogicalPosition::new(0.0, 0.0));
            let _ = win.set_fullscreen(true);
            let _ = win.show();
            let _ = win.set_always_on_top(true);
            let _ = win.set_focus();
            let _ = win.emit("lock_curtain-opened", ());
            log_line("lock_curtain shown");
        }
    } else {
        if let Some(win) = app.get_webview_window("lock_curtain") {
            let _ = win.set_fullscreen(false);
            let _ = win.hide();
        }
        MANUAL_ISLAND_HIDDEN.store(false, Ordering::SeqCst);
        if let Some(island) = app.get_webview_window("island") {
            let _ = island.show();
            let _ = island.set_always_on_top(true);
        }
        let cfg = crate::taskbar_v2::load_island_config_sync();
        if cfg.show_workspaces {
            if let Some(cw) = app.get_webview_window("corner_ws") {
                let _ = cw.show();
                let _ = cw.set_always_on_top(true);
            }
        }
        if cfg.show_telemetry_pill {
            if let Some(ct) = app.get_webview_window("corner_tel") {
                let _ = ct.show();
                let _ = ct.set_always_on_top(true);
            }
        }
        if let Some(clk) = app.get_webview_window("desktop_clock") {
            let _ = clk.show();
            let _ = clk.set_always_on_bottom(true);
        }
        log_line("lock_curtain unlocked");
    }
}

pub fn sync_corner_pills_visibility(app: &AppHandle, cfg: &crate::taskbar_v2::IslandConfig) {
    if is_lock_curtain_visible(app) {
        return;
    }
    if let Some(cw) = app.get_webview_window("corner_ws") {
        if cfg.show_workspaces {
            let _ = cw.show();
        } else {
            let _ = cw.hide();
        }
    }
    if let Some(ct) = app.get_webview_window("corner_tel") {
        if cfg.show_telemetry_pill {
            let _ = ct.show();
        } else {
            let _ = ct.hide();
        }
    }
}

pub fn quick_file_search_sync(query: String) -> Vec<crate::fs_engine::SearchHit> {
    use nucleo_matcher::pattern::{CaseMatching, Normalization, Pattern};
    use nucleo_matcher::{Config, Matcher, Utf32Str};

    let q = query.trim();
    if q.len() < 2 {
        return Vec::new();
    }
    let roots: Vec<PathBuf> = [
        dirs::desktop_dir(),
        dirs::download_dir(),
        dirs::document_dir(),
        dirs::home_dir(),
    ]
    .into_iter()
    .flatten()
    .filter(|p| p.exists())
    .collect();

    let mut matcher = Matcher::new(Config::DEFAULT.match_paths());
    let pattern = Pattern::parse(q, CaseMatching::Ignore, Normalization::Smart);
    let mut buf = Vec::new();
    let mut hits = Vec::new();
    let mut visited = 0usize;

    'outer: for root in roots {
        for entry in WalkDir::new(&root)
            .max_depth(3)
            .skip_hidden(true)
            .into_iter()
            .flatten()
        {
            visited += 1;
            if visited > 12_000 {
                break 'outer;
            }
            if entry.depth() == 0 {
                continue;
            }
            let name = entry.file_name().to_string_lossy();
            let hay = Utf32Str::new(&name, &mut buf);
            if let Some(score) = pattern.score(hay, &mut matcher) {
                let is_dir = entry.file_type().is_dir();
                let size = if is_dir {
                    0
                } else {
                    entry.metadata().map(|m| m.len()).unwrap_or(0)
                };
                hits.push(crate::fs_engine::SearchHit {
                    name: name.to_string(),
                    path: entry.path().to_string_lossy().to_string(),
                    is_dir,
                    size,
                    score,
                });
            }
        }
    }

    hits.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.name.len().cmp(&b.name.len())));
    hits.truncate(8);
    hits
}

pub fn list_installed_apps_sync() -> Vec<InstalledApp> {
    crate::taskbar_v2::scan_all_desktop_entries()
        .into_iter()
        .map(|e| InstalledApp {
            name: e.name,
            path: e.exec,
            category: e.category,
        })
        .collect()
}

pub fn system_power_action_linux(action: &str) -> Result<(), String> {
    log_line(&format!("system_power: {}", action));
    match action {
        "lock" => {
            let _ = Command::new("loginctl").arg("lock-session").spawn();
        }
        "sleep" => {
            let _ = Command::new("systemctl").arg("suspend").spawn();
        }
        "restart" => {
            crate::linux_perf::reset_xrandr_gamma_linux();
            let _ = Command::new("systemctl").arg("reboot").spawn();
        }
        "shutdown" => {
            crate::linux_perf::reset_xrandr_gamma_linux();
            let _ = Command::new("systemctl").arg("poweroff").spawn();
        }
        "wifi" => {
            let _ = Command::new("nm-connection-editor").spawn();
        }
        "sound" => {
            let _ = Command::new("pavucontrol").spawn();
        }
        "settings" => {
            // Handled directly inside cmd_system_power via focus_main_and_switch("settings")
        }
        _ => return Err(format!("Hành động không hỗ trợ: {}", action)),
    }
    Ok(())
}

fn monitor_logical_size(app: &AppHandle) -> (f64, f64) {
    match app.primary_monitor() {
        Ok(Some(m)) => {
            let sf = m.scale_factor();
            let sz = m.size();
            (sz.width as f64 / sf, sz.height as f64 / sf)
        }
        _ => (1920.0, 1080.0),
    }
}

fn compute_hud_geometry(label: &str, screen_w: f64, screen_h: f64) -> (f64, f64, f64, f64, bool, bool) {
    let dock_w = 680.0_f64.min(screen_w - 32.0);
    let dock_h = 56.0;
    let dock_margin = 16.0;
    let dock_top = screen_h - dock_h - dock_margin;
    let dock_right = (screen_w + dock_w) / 2.0;

    match label {
        "island" => (dock_w, dock_h, (screen_w - dock_w) / 2.0, dock_top, true, false),
        "corner_ws" => (116.0, 36.0, 20.0, 14.0, true, false),
        "corner_tel" => (248.0, 36.0, (screen_w - 248.0 - 20.0).max(140.0), 14.0, true, false),
        "desktop_clock" => {
            let w = 640.0_f64.min(screen_w - 40.0);
            let h = 280.0;
            (w, h, (screen_w - w) / 2.0, ((screen_h - h) * 0.43).max(80.0), false, true)
        }
        "notch_drawer" => {
            let w = 640.0_f64.min(screen_w - 28.0);
            let h = 152.0;
            (w, h, (screen_w - w) / 2.0, (dock_top - h - 10.0).max(56.0), true, false)
        }
        "spotlight" => {
            let w = 640.0_f64.min(screen_w - 40.0);
            let h = 496.0;
            (w, h, (screen_w - w) / 2.0, ((screen_h - h) * 0.36).max(58.0), true, false)
        }
        "tray_overflow" => {
            let w = 348.0_f64.min(screen_w - 24.0);
            let h = 408.0_f64.min(screen_h - 110.0);
            let x = (dock_right - w).max(12.0).min(screen_w - w - 12.0);
            (w, h, x, (dock_top - h - 10.0).max(56.0), true, false)
        }
        "wifi_flyout" => {
            let w = 368.0_f64.min(screen_w - 24.0);
            let h = 446.0_f64.min(screen_h - 110.0);
            let x = (dock_right - w).max(12.0).min(screen_w - w - 12.0);
            (w, h, x, (dock_top - h - 10.0).max(56.0), true, false)
        }
        "audio_flyout" => {
            let w = 352.0_f64.min(screen_w - 24.0);
            let h = 396.0_f64.min(screen_h - 110.0);
            let x = (dock_right - w).max(12.0).min(screen_w - w - 12.0);
            (w, h, x, (dock_top - h - 10.0).max(56.0), true, false)
        }
        "calendar_flyout" => {
            let w = 342.0_f64.min(screen_w - 24.0);
            let h = 422.0_f64.min(screen_h - 110.0);
            let x = (dock_right - w).max(12.0).min(screen_w - w - 12.0);
            (w, h, x, (dock_top - h - 10.0).max(56.0), true, false)
        }
        "perf_bento" => {
            let w = 920.0_f64.min(screen_w - 32.0);
            let h = 520.0_f64.min(screen_h - 110.0);
            (w, h, (screen_w - w) / 2.0, (dock_top - h - 10.0).max(56.0), true, false)
        }
        "lock_curtain" => (screen_w, screen_h, 0.0, 0.0, true, false),
        _ => (600.0, 400.0, 100.0, 100.0, true, false),
    }
}

/// Automatically repositions all HUD windows after multi-monitor / resolution changes in Displays settings.
pub fn reposition_all_hud_windows(app: &AppHandle) {
    let (screen_w, screen_h) = monitor_logical_size(app);
    for label in [
        "island",
        "corner_ws",
        "corner_tel",
        "desktop_clock",
        "notch_drawer",
        "spotlight",
        "tray_overflow",
        "wifi_flyout",
        "audio_flyout",
        "calendar_flyout",
        "perf_bento",
        "lock_curtain",
    ] {
        if let Some(win) = app.get_webview_window(label) {
            let (w, h, x, y, _, _) = compute_hud_geometry(label, screen_w, screen_h);
            let _ = win.set_size(LogicalSize::new(w, h));
            let _ = win.set_position(LogicalPosition::new(x, y));
        }
    }
    log_line(&format!("Repositioned HUD windows for {}x{}", screen_w as u32, screen_h as u32));
}

pub fn ensure_hud_window(app: &AppHandle, kind: &str, auto_show: bool) -> Result<WebviewWindow, String> {
    let label = match kind {
        "island"
        | "corner_ws"
        | "corner_tel"
        | "notch_drawer"
        | "desktop_clock"
        | "spotlight"
        | "tray_overflow"
        | "lock_curtain"
        | "wifi_flyout"
        | "audio_flyout"
        | "calendar_flyout"
        | "perf_bento" => kind,
        _ => return Err(format!("HUD window không hợp lệ: {}", kind)),
    };

    if let Some(existing) = app.get_webview_window(label) {
        if auto_show {
            let _ = existing.show();
            if label == "spotlight" {
                let _ = existing.set_focus();
            }
        }
        return Ok(existing);
    }

    let (screen_w, screen_h) = monitor_logical_size(app);
    // Mẫu 1 Approved Layout: Bottom Pure Capsule + Center Desktop Clock + 2 Top Corner Micro-Pills + Split Wi-Fi/Audio Slide-ups
    let (win_w, win_h, win_x, win_y, on_top, on_bottom) = compute_hud_geometry(label, screen_w, screen_h);

    let url = WebviewUrl::App("index.html".into());
    let is_opaque = label == "lock_curtain";
    let mut builder = WebviewWindowBuilder::new(app, label, url)
        .title(format!("Aether {}", label))
        .decorations(false)
        .transparent(!is_opaque)
        .background_color(if is_opaque {
            Color(5, 5, 7, 255)
        } else {
            Color(0, 0, 0, 0)
        })
        .visible(false)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .inner_size(win_w, win_h)
        .position(win_x, win_y);

    if on_top {
        builder = builder.always_on_top(true);
    }
    if on_bottom {
        builder = builder.always_on_bottom(true);
    }

    let win = builder
        .build()
        .map_err(|e| format!("Không tạo được cửa sổ {}: {}", label, e))?;

    let _ = win.set_size(LogicalSize::new(win_w, win_h));
    let _ = win.set_position(LogicalPosition::new(win_x, win_y));

    if label == "spotlight"
        || label == "notch_drawer"
        || label == "tray_overflow"
        || label == "wifi_flyout"
        || label == "audio_flyout"
        || label == "calendar_flyout"
        || label == "perf_bento"
    {
        let app_for_blur = app.clone();
        let lbl = label.to_string();
        win.on_window_event(move |ev| {
            if let tauri::WindowEvent::Focused(false) = ev {
                if opened_recently(&lbl, 180) {
                    return;
                }
                if app_for_blur
                    .get_webview_window(&lbl)
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false)
                {
                    record_overlay_blur(&lbl);
                    match lbl.as_str() {
                        "notch_drawer" => hide_notch_drawer(&app_for_blur),
                        "wifi_flyout" => hide_wifi_flyout(&app_for_blur),
                        "audio_flyout" => hide_audio_flyout(&app_for_blur),
                        "calendar_flyout" => hide_calendar_flyout(&app_for_blur),
                        "perf_bento" => hide_perf_bento(&app_for_blur),
                        "tray_overflow" => hide_tray_overflow(&app_for_blur),
                        _ => set_spotlight_visible(&app_for_blur, false),
                    }
                }
            }
        });
    }

    if label == "lock_curtain" {
        let app_for_close = app.clone();
        win.on_window_event(move |ev| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                if is_lock_curtain_visible(&app_for_close) {
                    api.prevent_close();
                }
            }
        });
    }

    log_line(&format!("created hud window: {} (auto_show={})", label, auto_show));
    Ok(win)
}

pub fn toggle_hud_window_impl(app: &AppHandle, kind: &str) -> Result<bool, String> {
    log_line(&format!("toggle_hud: {}", kind));
    match kind {
        "lock_curtain" => {
            set_lock_curtain_visible(app, true);
            return Ok(true);
        }
        "notch_drawer" => return toggle_notch_drawer(app),
        "tray_overflow" => return toggle_tray_overflow(app),
        "spotlight" => {
            if is_lock_curtain_visible(app) {
                return Ok(false);
            }
            if let Some(existing) = app.get_webview_window("spotlight") {
                if existing.is_visible().unwrap_or(false) {
                    set_spotlight_visible(app, false);
                    return Ok(false);
                }
                if blurred_recently("spotlight", 240) {
                    return Ok(false);
                }
                set_spotlight_visible(app, true);
                return Ok(true);
            }
            let _ = ensure_hud_window(app, "spotlight", false)?;
            set_spotlight_visible(app, true);
            return Ok(true);
        }
        "island" | "desktop_clock" | "corner_ws" | "corner_tel" => {
            if let Some(existing) = app.get_webview_window(kind) {
                let _ = existing.close();
                return Ok(false);
            }
            let _ = ensure_hud_window(app, kind, false)?;
            return Ok(true);
        }
        "wifi_flyout" => return toggle_wifi_flyout(app),
        "audio_flyout" => return toggle_audio_flyout(app),
        "calendar_flyout" => return toggle_calendar_flyout(app),
        _ => Err(format!("HUD window không hợp lệ: {}", kind)),
    }
}

pub fn set_desktop_bundle_linux(app: &AppHandle, enable: bool) -> Result<bool, String> {
    if enable {
        let _ = ensure_hud_window(app, "island", false);
        let _ = ensure_hud_window(app, "desktop_clock", false);
        let _ = ensure_hud_window(app, "corner_ws", false);
        let _ = ensure_hud_window(app, "corner_tel", false);
        for pre in [
            "notch_drawer",
            "spotlight",
            "tray_overflow",
            "wifi_flyout",
            "audio_flyout",
            "calendar_flyout",
            "perf_bento",
            "lock_curtain",
        ] {
            let _ = ensure_hud_window(app, pre, false);
        }
        Ok(true)
    } else {
        for w in ["island", "desktop_clock", "corner_ws", "corner_tel"] {
            if let Some(win) = app.get_webview_window(w) {
                let _ = win.close();
            }
        }
        for o in [
            "notch_drawer",
            "spotlight",
            "tray_overflow",
            "wifi_flyout",
            "audio_flyout",
            "calendar_flyout",
            "perf_bento",
            "lock_curtain",
        ] {
            if let Some(w) = app.get_webview_window(o) {
                let _ = w.hide();
            }
        }
        Ok(false)
    }
}

pub fn apply_silk_wallpaper_linux() -> Result<String, String> {
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("zen_notch_wallpaper.png")))
        .unwrap_or_default();
    let candidates = [
        exe_dir,
        PathBuf::from("/usr/share/aether-debian/zen_notch_wallpaper.png"),
        PathBuf::from("assets/zen_notch_wallpaper.png"),
        PathBuf::from("assets/obsidian_silk_wallpaper.png"),
    ];
    let wp = candidates
        .into_iter()
        .find(|p| p.exists())
        .ok_or("Không tìm thấy tệp hình nền Zen Notch")?;

    let wp_str = wp.to_string_lossy().to_string();
    let _ = Command::new("feh").args(["--bg-fill", &wp_str]).output();
    let _ = Command::new("xwallpaper").args(["--zoom", &wp_str]).output();
    let uri = format!("file://{}", wp_str);
    let _ = Command::new("gsettings")
        .args(["set", "org.gnome.desktop.background", "picture-uri-dark", &uri])
        .output();
    let _ = Command::new("gsettings")
        .args(["set", "org.gnome.desktop.background", "picture-uri", &uri])
        .output();
    let _ = Command::new("plasma-apply-wallpaperimage")
        .arg(&wp_str)
        .output();
    Ok(wp_str)
}

fn autostart_desktop_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("autostart")
        .join("aether-debian.desktop")
}

pub fn get_autostart_linux() -> bool {
    autostart_desktop_path().exists()
}

pub fn set_autostart_linux(enable: bool) -> Result<bool, String> {
    let p = autostart_desktop_path();
    if enable {
        if let Some(parent) = p.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let exe = std::env::current_exe()
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_else(|_| "/usr/local/bin/aether-debian".into());
        let content = format!(
            "[Desktop Entry]\nType=Application\nName=Aether Debian\nExec={} --startup\nX-GNOME-Autostart-enabled=true\n",
            exe
        );
        fs::write(&p, content).map_err(|e| format!("Không thể ghi autostart: {}", e))?;
        Ok(true)
    } else {
        let _ = fs::remove_file(&p);
        Ok(false)
    }
}

pub fn get_hud_status_impl(app: &AppHandle, backdrop: &BackdropState) -> HudStatus {
    let mode = backdrop
        .0
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "matte".into());
    HudStatus {
        island_open: app.get_webview_window("island").is_some(),
        drawer_open: app
            .get_webview_window("notch_drawer")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false),
        clock_open: app.get_webview_window("desktop_clock").is_some(),
        spotlight_open: app
            .get_webview_window("spotlight")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false),
        backdrop_mode: mode,
        autostart_enabled: get_autostart_linux(),
        session_name: detect_desktop_session_linux(),
    }
}

pub fn focus_main_and_switch(app: &AppHandle, module: String) -> Result<(), String> {
    log_line(&format!("focus_main_and_switch: {}", module));
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
        let _ = main_win.emit("switch-module", module);
    }
    Ok(())
}

/// Safe POSIX-like argv splitter that removes `.desktop` field codes (`%u`, `%U`, `%f`, ...)
/// and blocks shell metacharacter injection — eliminating `sh -c` completely.
pub fn parse_safe_exec_argv(raw: &str) -> Result<Vec<String>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Lệnh khởi chạy trống".into());
    }
    // Reject obvious shell chaining/substitution sequences outside quotes
    let mut args: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut chars = trimmed.chars().peekable();

    while let Some(c) = chars.next() {
        match c {
            '\'' if !in_double => in_single = !in_single,
            '"' if !in_single => in_double = !in_double,
            '\\' if !in_single => {
                if let Some(next) = chars.next() {
                    cur.push(next);
                }
            }
            ';' | '|' | '&' | '`' | '<' | '>' if !in_single && !in_double => {
                return Err("Từ chối lệnh chứa ký tự điều khiển shell không an toàn".into());
            }
            '$' if !in_single && chars.peek() == Some(&'(') => {
                return Err("Từ chối lệnh chứa biểu thức thực thi con $()".into());
            }
            c if c.is_whitespace() && !in_single && !in_double => {
                if !cur.is_empty() {
                    args.push(std::mem::take(&mut cur));
                }
            }
            _ => cur.push(c),
        }
    }
    if in_single || in_double {
        return Err("Lệnh khởi chạy có dấu ngoặc không khớp".into());
    }
    if !cur.is_empty() {
        args.push(cur);
    }

    // Strip freedesktop.org Exec field codes (%u, %U, %f, %F, %i, %c, %k, etc.)
    let cleaned: Vec<String> = args
        .into_iter()
        .filter(|a| !(a.len() == 2 && a.starts_with('%') && a.chars().nth(1).map(|c| c.is_ascii_alphabetic()).unwrap_or(false)))
        .collect();

    if cleaned.is_empty() {
        return Err("Không tìm thấy tệp thực thi hợp lệ".into());
    }
    Ok(cleaned)
}

pub fn launch_target_sync(target: String) -> Result<(), String> {
    let clean = target.trim();
    log_line(&format!("launch_target: {}", clean));
    if clean.is_empty() {
        return Err("Lệnh khởi chạy trống".into());
    }
    if clean.ends_with(".desktop") {
        if let Some(parsed) = crate::taskbar_v2::parse_desktop_file(std::path::Path::new(clean)) {
            let argv = parse_safe_exec_argv(&parsed.exec)?;
            Command::new(&argv[0])
                .args(&argv[1..])
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .map_err(|e| format!("Không thể mở {}: {}", parsed.name, e))?;
            return Ok(());
        }
    }
    if clean.starts_with("http://") || clean.starts_with("https://") || clean.starts_with('/') {
        if std::path::Path::new(clean).is_dir() || clean.starts_with("http") {
            Command::new("xdg-open")
                .arg(clean)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .map_err(|e| format!("Không thể mở {}: {}", clean, e))?;
            return Ok(());
        }
    }
    let argv = parse_safe_exec_argv(clean)?;
    Command::new(&argv[0])
        .args(&argv[1..])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Không thể chạy {}: {}", argv[0], e))?;
    Ok(())
}
