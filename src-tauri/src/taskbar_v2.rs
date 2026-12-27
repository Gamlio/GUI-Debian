//! Debian Zen Notch Taskbar v2 Backend:
//! - Persistent Notch/Taskbar visibility & pin configuration (`island_config.json`)
//! - Real Linux `.desktop` pinned apps synced from GNOME/KDE favorites or common installed apps with real PNG/SVG icons
//! - Smart Background / Tray Apps grouping via `sysinfo` + EWMH window mapping
//! - Real EWMH Workspace switcher (`wmctrl -d` / `wmctrl -s`)

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct IslandConfig {
    pub show_pinned_apps: bool,
    pub hidden_pinned_names: Vec<String>,
    pub show_perf_button: bool,
    pub show_tray_button: bool,
    pub show_hide_button: bool,
    pub show_telemetry_pill: bool,
    pub show_clock_seconds: bool,
    pub show_workspaces: bool,
}

impl Default for IslandConfig {
    fn default() -> Self {
        Self {
            show_pinned_apps: true,
            hidden_pinned_names: Vec::new(),
            show_perf_button: true,
            show_tray_button: true,
            show_hide_button: true,
            show_telemetry_pill: true,
            show_clock_seconds: true,
            show_workspaces: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedAppItem {
    pub name: String,
    pub lnk_path: String,
    pub target_path: String,
    pub process_key: String,
    pub icon_data_uri: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundAppItem {
    pub name: String,
    pub exe_name: String,
    pub exe_path: String,
    pub ram_mb: f64,
    pub process_count: usize,
    pub hwnd: Option<isize>,
    pub is_tray_only: bool,
    pub icon_data_uri: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    pub current: usize,
    pub total: usize,
    pub names: Vec<String>,
}

static PINNED_CACHE: OnceLock<Mutex<Option<Vec<PinnedAppItem>>>> = OnceLock::new();
static ICON_MEM_CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

fn config_dir() -> PathBuf {
    let dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("aether-debian");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn island_config_path() -> PathBuf {
    config_dir().join("island_config.json")
}

pub fn load_island_config_sync() -> IslandConfig {
    if let Ok(text) = fs::read_to_string(island_config_path()) {
        if let Ok(cfg) = serde_json::from_str::<IslandConfig>(&text) {
            return cfg;
        }
    }
    IslandConfig::default()
}

pub fn save_island_config_sync(cfg: IslandConfig) -> Result<IslandConfig, String> {
    let json = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(island_config_path(), json)
        .map_err(|e| format!("Không thể lưu cấu hình Notch: {}", e))?;
    Ok(cfg)
}

pub fn get_workspaces_linux() -> WorkspaceInfo {
    if let Ok(out) = Command::new("wmctrl").arg("-d").output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut current = 0usize;
            let mut names = Vec::new();
            for (idx, line) in text.lines().enumerate() {
                let cols: Vec<&str> = line.split_whitespace().collect();
                if cols.len() >= 2 {
                    if cols[1] == "*" {
                        current = idx;
                    }
                    let label = cols.last().copied().unwrap_or("").trim();
                    names.push(if label.is_empty() || label == "N/A" {
                        format!("{}", idx + 1)
                    } else {
                        label.to_string()
                    });
                }
            }
            if !names.is_empty() {
                let total = names.len().min(6);
                names.truncate(total);
                return WorkspaceInfo {
                    current: current.min(total.saturating_sub(1)),
                    total,
                    names,
                };
            }
        }
    }
    WorkspaceInfo {
        current: 0,
        total: 3,
        names: vec!["1".into(), "2".into(), "3".into()],
    }
}

pub fn switch_workspace_linux(index: usize) -> Result<(), String> {
    let _ = Command::new("wmctrl")
        .args(["-s", &index.to_string()])
        .output();
    Ok(())
}

/// Resolves a Freedesktop icon name or file path into a base64 PNG/SVG data URI cleanly in pure Rust.
pub fn resolve_linux_icon_data_uri(icon_name: &str) -> Option<String> {
    let clean = icon_name.trim();
    if clean.is_empty() {
        return None;
    }

    let mem = ICON_MEM_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(g) = mem.lock() {
        if let Some(cached) = g.get(clean) {
            return Some(cached.clone());
        }
    }

    let mut candidate_paths: Vec<PathBuf> = Vec::new();
    let direct = PathBuf::from(clean);
    if direct.is_absolute() && direct.exists() {
        candidate_paths.push(direct);
    } else {
        let home_icons = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("/tmp"))
            .join("icons");
        let roots = [
            home_icons,
            PathBuf::from("/usr/share/icons/Papirus-Dark"),
            PathBuf::from("/usr/share/icons/Papirus"),
            PathBuf::from("/usr/share/icons/breeze-dark"),
            PathBuf::from("/usr/share/icons/Adwaita"),
            PathBuf::from("/usr/share/icons/hicolor"),
        ];
        let subdirs = [
            "48x48/apps",
            "32x32/apps",
            "64x64/apps",
            "128x128/apps",
            "scalable/apps",
            "apps/48",
            "apps/32",
            "apps/scalable",
        ];
        for root in &roots {
            if !root.exists() {
                continue;
            }
            for sub in &subdirs {
                let base = root.join(sub);
                for ext in ["png", "svg"] {
                    let p = base.join(format!("{}.{}", clean, ext));
                    if p.exists() {
                        candidate_paths.push(p);
                        break;
                    }
                }
                if !candidate_paths.is_empty() {
                    break;
                }
            }
            if !candidate_paths.is_empty() {
                break;
            }
        }
        if candidate_paths.is_empty() {
            for ext in ["png", "svg"] {
                let p = PathBuf::from("/usr/share/pixmaps").join(format!("{}.{}", clean, ext));
                if p.exists() {
                    candidate_paths.push(p);
                    break;
                }
            }
        }
    }

    let found = candidate_paths.into_iter().next()?;
    let bytes = fs::read(&found).ok()?;
    if bytes.is_empty() || bytes.len() > 512 * 1024 {
        return None;
    }
    let ext = found
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = if ext == "svg" {
        "image/svg+xml"
    } else {
        "image/png"
    };
    let uri = format!(
        "data:{};base64,{}",
        mime,
        base64::engine::general_purpose::STANDARD.encode(&bytes)
    );
    if let Ok(mut g) = mem.lock() {
        g.insert(clean.to_string(), uri.clone());
    }
    Some(uri)
}

#[derive(Debug, Clone)]
pub struct ParsedDesktopEntry {
    pub file_name: String,
    pub path: String,
    pub name: String,
    pub exec: String,
    pub icon: String,
    pub category: String,
    pub no_display: bool,
}

pub fn clean_desktop_exec(raw: &str) -> String {
    raw.split_whitespace()
        .filter(|tok| !tok.starts_with('%'))
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn parse_desktop_file(path: &Path) -> Option<ParsedDesktopEntry> {
    let text = fs::read_to_string(path).ok()?;
    let mut in_main = false;
    let mut name = String::new();
    let mut exec = String::new();
    let mut icon = String::new();
    let mut category = String::from("Ứng dụng");
    let mut no_display = false;
    let mut entry_type = String::new();

    for line in text.lines() {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        if t.starts_with('[') {
            in_main = t == "[Desktop Entry]";
            continue;
        }
        if !in_main {
            continue;
        }
        let Some((k, v)) = t.split_once('=') else {
            continue;
        };
        let key = k.trim();
        let val = v.trim();
        match key {
            "Type" => entry_type = val.to_string(),
            "Name" if name.is_empty() => name = val.to_string(),
            "Exec" if exec.is_empty() => exec = clean_desktop_exec(val),
            "Icon" if icon.is_empty() => icon = val.to_string(),
            "Categories" => {
                if let Some(first) = val.split(';').find(|s| !s.is_empty()) {
                    category = first.to_string();
                }
            }
            "NoDisplay" | "Hidden" => {
                if val.eq_ignore_ascii_case("true") {
                    no_display = true;
                }
            }
            _ => {}
        }
    }

    if entry_type != "Application" || name.is_empty() || exec.is_empty() {
        return None;
    }
    let file_name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();

    Some(ParsedDesktopEntry {
        file_name,
        path: path.to_string_lossy().to_string(),
        name,
        exec,
        icon,
        category,
        no_display,
    })
}

pub fn scan_all_desktop_entries() -> Vec<ParsedDesktopEntry> {
    let mut dirs_to_scan = vec![PathBuf::from("/usr/share/applications")];
    if let Some(local) = dirs::data_local_dir() {
        dirs_to_scan.push(local.join("applications"));
    }
    dirs_to_scan.push(PathBuf::from("/var/lib/flatpak/exports/share/applications"));

    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for dir in dirs_to_scan {
        if !dir.exists() {
            continue;
        }
        if let Ok(rd) = fs::read_dir(&dir) {
            for ent in rd.flatten() {
                let p = ent.path();
                if p.extension().and_then(|s| s.to_str()) != Some("desktop") {
                    continue;
                }
                if let Some(parsed) = parse_desktop_file(&p) {
                    if !parsed.no_display && seen.insert(parsed.name.to_lowercase()) {
                        entries.push(parsed);
                    }
                }
            }
        }
    }
    entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    entries
}

fn read_gnome_favorite_desktop_ids() -> Vec<String> {
    if let Ok(out) = Command::new("gsettings")
        .args(["get", "org.gnome.shell", "favorite-apps"])
        .output()
    {
        if out.status.success() {
            let txt = String::from_utf8_lossy(&out.stdout);
            let mut ids = Vec::new();
            for part in txt.split('\'') {
                if part.ends_with(".desktop") {
                    ids.push(part.to_string());
                }
            }
            return ids;
        }
    }
    Vec::new()
}

fn derive_process_key(exec_cmd: &str, fallback_name: &str) -> String {
    let first = exec_cmd.split_whitespace().next().unwrap_or("");
    let stem = Path::new(first)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(fallback_name);
    stem.trim().to_ascii_lowercase()
}

pub fn list_pinned_taskbar_apps_sync(force_rescan: bool) -> Vec<PinnedAppItem> {
    let cache = PINNED_CACHE.get_or_init(|| Mutex::new(None));
    if !force_rescan {
        if let Ok(g) = cache.lock() {
            if let Some(ref items) = *g {
                return items.clone();
            }
        }
    } else if let Ok(mut mem) = ICON_MEM_CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock() {
        mem.clear();
    }

    let all = scan_all_desktop_entries();
    let by_file: HashMap<String, &ParsedDesktopEntry> = all
        .iter()
        .map(|e| (e.file_name.to_lowercase(), e))
        .collect();

    let mut chosen: Vec<&ParsedDesktopEntry> = Vec::new();
    let mut picked_names = HashSet::new();

    // 1. Honor GNOME pinned favorites if present
    for fav in read_gnome_favorite_desktop_ids() {
        if let Some(entry) = by_file.get(&fav.to_lowercase()) {
            if picked_names.insert(entry.name.to_lowercase()) {
                chosen.push(entry);
            }
        }
    }

    // 2. Smart Debian defaults if GNOME favorites are empty (standalone XSession / KDE / fresh Debian)
    if chosen.is_empty() {
        const PREFERRED_KEYS: &[&str] = &[
            "firefox",
            "chromium",
            "google-chrome",
            "brave",
            "code",
            "terminal",
            "konsole",
            "alacritty",
            "kitty",
            "docker",
            "libreoffice",
            "telegram",
            "discord",
            "vlc",
            "gimp",
            "steam",
            "nautilus",
            "dolphin",
            "thunar",
        ];
        for pref in PREFERRED_KEYS {
            if chosen.len() >= 8 {
                break;
            }
            if let Some(entry) = all.iter().find(|e| {
                let fl = e.file_name.to_lowercase();
                let nl = e.name.to_lowercase();
                (fl.contains(pref) || nl.contains(pref)) && !picked_names.contains(&nl)
            }) {
                picked_names.insert(entry.name.to_lowercase());
                chosen.push(entry);
            }
        }
    }

    // Fill up to 6 entries from installed apps if fewer matched
    if chosen.len() < 6 {
        for entry in &all {
            if chosen.len() >= 6 {
                break;
            }
            if picked_names.insert(entry.name.to_lowercase()) {
                chosen.push(entry);
            }
        }
    }

    let result: Vec<PinnedAppItem> = chosen
        .into_iter()
        .take(10)
        .map(|e| PinnedAppItem {
            name: e.name.clone(),
            lnk_path: e.path.clone(),
            target_path: e.exec.clone(),
            process_key: derive_process_key(&e.exec, &e.name),
            icon_data_uri: resolve_linux_icon_data_uri(&e.icon),
        })
        .collect();

    if let Ok(mut g) = cache.lock() {
        *g = Some(result.clone());
    }
    result
}

fn is_excluded_background_process(exe_lower: &str) -> bool {
    const BLOCKED: &[&str] = &[
        "aether-debian",
        "systemd",
        "dbus-daemon",
        "dbus-broker",
        "dbus-launch",
        "openbox",
        "picom",
        "xorg",
        "xvfb",
        "xwayland",
        "webkitwebprocess",
        "webkitnetworkprocess",
        "webkitgpup",
        "xdg-desktop-portal",
        "xdg-document-portal",
        "xdg-permission-store",
        "at-spi",
        "gvfs",
        "pipewire",
        "wireplumber",
        "pulseaudio",
        "networkmanager",
        "polkitd",
        "udisksd",
        "upowerd",
        "rtkit-daemon",
        "avahi-daemon",
        "bluetoothd",
        "cron",
        "rsyslogd",
        "sshd",
        "agetty",
        "login",
        "sudo",
        "su",
        "bash",
        "sh",
        "zsh",
        "fish",
        "dash",
        "sleep",
        "cat",
        "grep",
        "ps",
        "wmctrl",
        "xdotool",
        "xprop",
        "nmcli",
        "pactl",
        "node",
        "cargo",
        "rustc",
        "kworker",
        "ksoftirqd",
        "kswapd",
        "migration",
        "rcu_",
        "init",
        "tini",
    ];
    exe_lower.is_empty() || BLOCKED.iter().any(|b| exe_lower.contains(b))
}

fn friendly_linux_app_name(exe_name: &str) -> String {
    match exe_name.to_ascii_lowercase().as_str() {
        "firefox-esr" | "firefox" => "Firefox".into(),
        "code" => "Visual Studio Code".into(),
        "dockerd" | "docker-desktop" => "Docker".into(),
        "fcitx5" | "fcitx" => "Fcitx5".into(),
        "ibus-daemon" => "IBus".into(),
        "telegram-desktop" => "Telegram".into(),
        "discord" => "Discord".into(),
        "spotify" => "Spotify".into(),
        "steam" => "Steam".into(),
        "obs" => "OBS Studio".into(),
        "vlc" => "VLC".into(),
        _ => {
            let mut ch = exe_name.chars();
            match ch.next() {
                None => exe_name.to_string(),
                Some(first) => first.to_uppercase().collect::<String>() + ch.as_str(),
            }
        }
    }
}

pub fn list_background_apps_sync() -> Vec<BackgroundAppItem> {
    let self_pid = std::process::id();
    let open_wins = crate::shell_hud::list_open_windows_linux();
    let mut wid_by_pid: HashMap<u32, isize> = HashMap::new();
    let mut visible_pids: HashSet<u32> = HashSet::new();
    for w in &open_wins {
        visible_pids.insert(w.pid);
        wid_by_pid.insert(w.pid, w.hwnd);
    }

    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        false,
        ProcessRefreshKind::nothing()
            .with_memory()
            .with_exe(UpdateKind::OnlyIfNotSet),
    );

    struct Group {
        exe_name: String,
        exe_path: String,
        ram_bytes: u64,
        count: usize,
        hwnd: Option<isize>,
        has_visible_window: bool,
    }

    let mut groups: HashMap<String, Group> = HashMap::new();
    for (pid, proc_) in sys.processes() {
        let p_u32 = pid.as_u32();
        if p_u32 <= 1 || p_u32 == self_pid {
            continue;
        }
        let exe_name = proc_.name().to_string_lossy().to_string();
        let exe_lower = exe_name.to_ascii_lowercase();
        if is_excluded_background_process(&exe_lower) {
            continue;
        }
        let exe_path = proc_
            .exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();

        let is_vis = visible_pids.contains(&p_u32);
        let win_h = wid_by_pid.get(&p_u32).copied();

        let entry = groups.entry(exe_lower).or_insert_with(|| Group {
            exe_name: exe_name.clone(),
            exe_path: exe_path.clone(),
            ram_bytes: 0,
            count: 0,
            hwnd: None,
            has_visible_window: false,
        });
        entry.ram_bytes = entry.ram_bytes.saturating_add(proc_.memory());
        entry.count += 1;
        if is_vis {
            entry.has_visible_window = true;
            if let Some(h) = win_h {
                entry.hwnd = Some(h);
            }
        } else if entry.hwnd.is_none() {
            entry.hwnd = win_h;
        }
    }

    let mut ranked: Vec<Group> = groups.into_values().collect();
    ranked.sort_by(|a, b| {
        a.has_visible_window
            .cmp(&b.has_visible_window)
            .then_with(|| b.ram_bytes.cmp(&a.ram_bytes))
    });
    ranked.truncate(16);

    ranked
        .into_iter()
        .map(|g| {
            let icon_uri = resolve_linux_icon_data_uri(&g.exe_name.to_ascii_lowercase());
            let ram_mb = ((g.ram_bytes as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0;
            BackgroundAppItem {
                name: friendly_linux_app_name(&g.exe_name),
                exe_name: g.exe_name,
                exe_path: g.exe_path,
                ram_mb,
                process_count: g.count,
                hwnd: g.hwnd,
                is_tray_only: !g.has_visible_window,
                icon_data_uri: icon_uri,
            }
        })
        .collect()
}

pub fn quit_background_app_sync(exe_name: String) -> Result<usize, String> {
    let target = exe_name.trim().to_ascii_lowercase();
    if target.is_empty() {
        return Err("Tên tiến trình trống".into());
    }
    const PROTECTED: &[&str] = &[
        "systemd",
        "init",
        "xorg",
        "openbox",
        "picom",
        "dbus-daemon",
        "aether-debian",
    ];
    if PROTECTED.contains(&target.as_str()) {
        return Err("Không thể tắt tiến trình hệ thống cốt lõi".into());
    }

    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        false,
        ProcessRefreshKind::nothing(),
    );
    let mut killed = 0usize;
    for proc_ in sys.processes().values() {
        if proc_.name().to_string_lossy().to_ascii_lowercase() == target {
            if proc_.kill() {
                killed += 1;
            }
        }
    }
    Ok(killed)
}

pub fn open_native_tray_linux() -> Result<(), String> {
    // Open system settings / tray helper gracefully if present
    for cmd in ["gnome-control-center", "systemsettings", "pavucontrol"] {
        if Command::new(cmd).spawn().is_ok() {
            return Ok(());
        }
    }
    Ok(())
}
