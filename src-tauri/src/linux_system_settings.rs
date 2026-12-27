use serde::{Deserialize, Serialize};
use std::fs;
use std::net::IpAddr;
use std::path::PathBuf;
use std::process::Command;
use sysinfo::System;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkConnectionItem {
    pub name: String,
    pub uuid: String,
    pub conn_type: String, // "wifi" | "ethernet" | "vpn" | "wireguard"
    pub device: String,
    pub active: bool,
    pub ip4: String,
    pub dns: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAdvancedOverview {
    pub airplane_mode: bool,
    pub active_interface: String,
    pub ipv4_address: String,
    pub gateway: String,
    pub dns_servers: String,
    pub connections: Vec<NetworkConnectionItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InputSettingsOverview {
    pub touchpad_name: Option<String>,
    pub touchpad_id: Option<u32>,
    pub tap_to_click: bool,
    pub natural_scrolling: bool,
    pub disable_while_typing: bool,
    pub pointer_speed: f64, // -1.0 .. 1.0
    pub keyboard_layout: String,
    pub repeat_delay_ms: u32,
    pub repeat_rate: u32,
    pub ime_framework: String, // "fcitx5" | "ibus" | "none"
    pub ime_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GtkThemeSettings {
    pub prefer_dark: bool,
    pub theme_name: String,
    pub icon_theme: String,
    pub cursor_theme: String,
    pub font_name: String,
    pub available_themes: Vec<String>,
    pub available_icon_themes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DefaultAppsOverview {
    pub web_browser: String,
    pub file_manager: String,
    pub text_editor: String,
    pub image_viewer: String,
    pub video_player: String,
    pub available_desktop_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartEntry {
    pub file_name: String,
    pub name: String,
    pub exec: String,
    pub enabled: bool,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeAndSystemAbout {
    pub local_time: String,
    pub timezone: String,
    pub ntp_enabled: bool,
    pub ntp_synced: bool,
    pub locale: String,
    pub hostname: String,
    pub os_name: String,
    pub kernel: String,
    pub architecture: String,
    pub session_name: String,
    pub cpu_model: String,
    pub cpu_cores: usize,
    pub total_ram_gb: f64,
    pub gpu_model: String,
    pub uptime_secs: u64,
    pub common_timezones: Vec<String>,
}

pub fn validate_nm_name(name: &str) -> Result<String, String> {
    let t = name.trim();
    if t.is_empty() || t.len() > 128 || t.starts_with('-') || t.chars().any(|c| c.is_control()) {
        return Err("Tên kết nối NetworkManager không hợp lệ".into());
    }
    Ok(t.to_string())
}

pub fn validate_dns_list(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    if t.is_empty() || t.eq_ignore_ascii_case("auto") || t.eq_ignore_ascii_case("dhcp") {
        return Ok(String::new());
    }
    let mut valid = Vec::new();
    for tok in t.split(|c: char| c == ',' || c.is_whitespace()) {
        let s = tok.trim();
        if s.is_empty() {
            continue;
        }
        let ip: IpAddr = s
            .parse()
            .map_err(|_| format!("Địa chỉ DNS không hợp lệ: {}", s))?;
        valid.push(ip.to_string());
    }
    if valid.is_empty() {
        return Ok(String::new());
    }
    Ok(valid.join(" "))
}

pub fn validate_timezone(tz: &str) -> Result<String, String> {
    let t = tz.trim();
    if t.is_empty()
        || t.len() > 64
        || t.starts_with('/')
        || t.starts_with('-')
        || t.contains("..")
        || !t
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '_' | '-' | '+'))
    {
        return Err("Múi giờ không hợp lệ (VD: Asia/Ho_Chi_Minh)".into());
    }
    Ok(t.to_string())
}

pub fn validate_hostname(host: &str) -> Result<String, String> {
    let t = host.trim();
    if t.is_empty()
        || t.len() > 63
        || t.starts_with('-')
        || t.ends_with('-')
        || !t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Hostname chỉ gồm chữ cái, số và dấu '-' (1-63 ký tự)".into());
    }
    Ok(t.to_string())
}

pub fn validate_xkb_layout(layout: &str) -> Result<String, String> {
    let t = layout.trim();
    if t.is_empty()
        || t.len() > 16
        || !t.chars().all(|c| c.is_ascii_lowercase() || c == ',')
    {
        return Err("Mã bố cục bàn phím không hợp lệ (VD: us, vn, jp)".into());
    }
    Ok(t.to_string())
}

pub fn validate_desktop_file_id(id: &str) -> Result<String, String> {
    let t = id.trim();
    if !t.ends_with(".desktop")
        || t.len() > 120
        || t.contains('/')
        || t.contains("..")
        || t.starts_with('-')
        || !t
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Err("Mã .desktop không hợp lệ".into());
    }
    Ok(t.to_string())
}

// ================= 1. NETWORK ADVANCED (ETH / VPN / DNS / AIRPLANE) =================

pub fn get_network_advanced_linux() -> NetworkAdvancedOverview {
    let radio_out = Command::new("nmcli")
        .args(["-t", "-f", "WIFI,WWAN", "radio"])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_ascii_lowercase())
        .unwrap_or_default();
    let airplane_mode = radio_out.contains("disabled");

    let mut connections = Vec::new();
    let mut active_interface = String::new();
    let mut ipv4_address = String::new();
    let mut gateway = String::new();
    let mut dns_servers = String::new();

    if let Ok(out) = Command::new("nmcli")
        .args(["-t", "-f", "NAME,UUID,TYPE,DEVICE,STATE", "con", "show"])
        .output()
    {
        for line in String::from_utf8_lossy(&out.stdout).lines() {
            let cols: Vec<&str> = line.split(':').collect();
            if cols.len() >= 5 {
                let conn_type = match cols[2] {
                    "802-11-wireless" => "wifi",
                    "802-3-ethernet" => "ethernet",
                    "wireguard" => "wireguard",
                    "vpn" | "tun" => "vpn",
                    _ => continue,
                };
                let active = cols[4] == "activated";
                let device = cols[3].to_string();
                let mut ip4 = String::new();
                let mut dns = String::new();
                if active && !device.is_empty() && device != "--" {
                    if let Ok(dev_out) = Command::new("nmcli")
                        .args(["-t", "-f", "IP4.ADDRESS,IP4.GATEWAY,IP4.DNS", "dev", "show", &device])
                        .output()
                    {
                        let mut dns_list = Vec::new();
                        for dline in String::from_utf8_lossy(&dev_out.stdout).lines() {
                            if let Some((k, v)) = dline.split_once(':') {
                                if k.starts_with("IP4.ADDRESS") && ip4.is_empty() {
                                    ip4 = v.trim().to_string();
                                } else if k.starts_with("IP4.GATEWAY") && gateway.is_empty() {
                                    gateway = v.trim().to_string();
                                } else if k.starts_with("IP4.DNS") {
                                    dns_list.push(v.trim().to_string());
                                }
                            }
                        }
                        dns = dns_list.join(", ");
                    }
                    if active_interface.is_empty() {
                        active_interface = device.clone();
                        ipv4_address = ip4.clone();
                        dns_servers = dns.clone();
                    }
                }
                connections.push(NetworkConnectionItem {
                    name: cols[0].to_string(),
                    uuid: cols[1].to_string(),
                    conn_type: conn_type.into(),
                    device,
                    active,
                    ip4,
                    dns,
                });
            }
        }
    }

    if dns_servers.is_empty() {
        if let Ok(resolv) = fs::read_to_string("/etc/resolv.conf") {
            let ns: Vec<String> = resolv
                .lines()
                .filter_map(|l| l.trim().strip_prefix("nameserver "))
                .map(|s| s.trim().to_string())
                .collect();
            dns_servers = ns.join(", ");
        }
    }

    NetworkAdvancedOverview {
        airplane_mode,
        active_interface,
        ipv4_address,
        gateway,
        dns_servers,
        connections,
    }
}

pub fn set_airplane_mode_linux(enabled: bool) -> Result<bool, String> {
    let val = if enabled { "off" } else { "on" };
    let out = Command::new("nmcli")
        .args(["radio", "all", val])
        .output()
        .map_err(|e| format!("Không chạy được nmcli radio: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(enabled)
}

pub fn toggle_nm_connection_linux(name: String, up: bool) -> Result<String, String> {
    let valid = validate_nm_name(&name)?;
    let verb = if up { "up" } else { "down" };
    let out = Command::new("nmcli")
        .args(["con", verb, &valid])
        .output()
        .map_err(|e| format!("Không thể chạy nmcli con {}: {}", verb, e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Đã {} kết nối {}", if up { "bật" } else { "ngắt" }, valid))
}

pub fn set_connection_dns_linux(conn_name: String, dns_raw: String) -> Result<String, String> {
    let valid_name = validate_nm_name(&conn_name)?;
    let valid_dns = validate_dns_list(&dns_raw)?;
    let ignore_auto = if valid_dns.is_empty() { "no" } else { "yes" };

    let out = Command::new("nmcli")
        .args([
            "con",
            "mod",
            &valid_name,
            "ipv4.dns",
            &valid_dns,
            "ipv4.ignore-auto-dns",
            ignore_auto,
        ])
        .output()
        .map_err(|e| format!("Không sửa được DNS: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    let _ = Command::new("nmcli").args(["con", "up", &valid_name]).output();
    Ok(if valid_dns.is_empty() {
        "Đã chuyển về DNS tự động (DHCP)".into()
    } else {
        format!("Đã đặt DNS bảo mật: {}", valid_dns)
    })
}

// ================= 2. INPUT (MOUSE / TOUCHPAD / KEYBOARD / VIETNAMESE IME) =================

fn find_touchpad_xinput() -> Option<(u32, String)> {
    let out = Command::new("xinput").args(["list", "--short"]).output().ok()?;
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        let lower = line.to_ascii_lowercase();
        if lower.contains("touchpad") || lower.contains("trackpad") || lower.contains("synaptics") {
            if let Some(id_pos) = line.find("id=") {
                let id_str: String = line[id_pos + 3..]
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                if let Ok(id) = id_str.parse::<u32>() {
                    let name = line[..id_pos]
                        .trim_matches(|c: char| !c.is_alphanumeric() && c != ' ')
                        .trim()
                        .to_string();
                    return Some((id, name));
                }
            }
        }
    }
    None
}

fn read_xinput_prop_f64(dev_id: u32, prop_substring: &str) -> Option<f64> {
    let out = Command::new("xinput")
        .args(["list-props", &dev_id.to_string()])
        .output()
        .ok()?;
    let lower_needle = prop_substring.to_ascii_lowercase();
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        if line.to_ascii_lowercase().contains(&lower_needle) {
            if let Some((_, val)) = line.rsplit_once(':') {
                if let Ok(num) = val.trim().split(',').next().unwrap_or("").trim().parse::<f64>() {
                    return Some(num);
                }
            }
        }
    }
    None
}

pub fn get_input_settings_linux() -> InputSettingsOverview {
    let tp = find_touchpad_xinput();
    let (touchpad_id, touchpad_name, tap_to_click, natural_scrolling, disable_while_typing, pointer_speed) =
        if let Some((id, name)) = tp {
            let tap = read_xinput_prop_f64(id, "Tapping Enabled (").unwrap_or(1.0) >= 0.5;
            let nat = read_xinput_prop_f64(id, "Natural Scrolling Enabled (").unwrap_or(1.0) >= 0.5;
            let dwt =
                read_xinput_prop_f64(id, "Disable While Typing Enabled (").unwrap_or(1.0) >= 0.5;
            let spd = read_xinput_prop_f64(id, "Accel Speed (").unwrap_or(0.0);
            (Some(id), Some(name), tap, nat, dwt, spd)
        } else {
            (None, None, true, true, true, 0.0)
        };

    let keyboard_layout = Command::new("setxkbmap")
        .arg("-query")
        .output()
        .ok()
        .and_then(|o| {
            String::from_utf8_lossy(&o.stdout)
                .lines()
                .find_map(|l| l.trim().strip_prefix("layout:").map(|v| v.trim().to_string()))
        })
        .unwrap_or_else(|| "us".into());

    let (ime_framework, ime_running) = if Command::new("which")
        .arg("fcitx5")
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
    {
        let running = Command::new("pgrep")
            .args(["-x", "fcitx5"])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        ("fcitx5".into(), running)
    } else if Command::new("which")
        .arg("ibus-daemon")
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
    {
        let running = Command::new("pgrep")
            .args(["-f", "ibus-daemon"])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        ("ibus".into(), running)
    } else {
        ("none".into(), false)
    };

    InputSettingsOverview {
        touchpad_name,
        touchpad_id,
        tap_to_click,
        natural_scrolling,
        disable_while_typing,
        pointer_speed,
        keyboard_layout,
        repeat_delay_ms: 300,
        repeat_rate: 35,
        ime_framework,
        ime_running,
    }
}

pub fn apply_input_settings_linux(
    tap_to_click: bool,
    natural_scrolling: bool,
    disable_while_typing: bool,
    pointer_speed: f64,
    keyboard_layout: String,
    repeat_delay_ms: u32,
    repeat_rate: u32,
) -> Result<InputSettingsOverview, String> {
    let valid_layout = validate_xkb_layout(&keyboard_layout)?;
    let clamped_speed = pointer_speed.clamp(-1.0, 1.0);
    let delay = repeat_delay_ms.clamp(120, 1000);
    let rate = repeat_rate.clamp(10, 80);

    if let Some((id, _)) = find_touchpad_xinput() {
        let id_str = id.to_string();
        let _ = Command::new("xinput")
            .args([
                "set-prop",
                &id_str,
                "libinput Tapping Enabled",
                if tap_to_click { "1" } else { "0" },
            ])
            .output();
        let _ = Command::new("xinput")
            .args([
                "set-prop",
                &id_str,
                "libinput Natural Scrolling Enabled",
                if natural_scrolling { "1" } else { "0" },
            ])
            .output();
        let _ = Command::new("xinput")
            .args([
                "set-prop",
                &id_str,
                "libinput Disable While Typing Enabled",
                if disable_while_typing { "1" } else { "0" },
            ])
            .output();
        let _ = Command::new("xinput")
            .args([
                "set-prop",
                &id_str,
                "libinput Accel Speed",
                &format!("{:.2}", clamped_speed),
            ])
            .output();
    }

    let _ = Command::new("setxkbmap").arg(&valid_layout).output();
    let _ = Command::new("xset")
        .args(["r", "rate", &delay.to_string(), &rate.to_string()])
        .output();

    Ok(get_input_settings_linux())
}

pub fn launch_ime_config_linux() -> Result<String, String> {
    for (bin, label) in [
        ("fcitx5-configtool", "Fcitx5 Bamboo"),
        ("ibus-setup", "IBus Preferences"),
    ] {
        if Command::new(bin).spawn().is_ok() {
            return Ok(format!("Đã mở trình cấu hình {}", label));
        }
    }
    Err("Chưa cài bộ gõ Tiếng Việt (cài bằng: sudo apt install fcitx5 fcitx5-bamboo)".into())
}

// ================= 3. GTK3 / GTK4 THEME =================

fn list_dir_names(base: &str) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(base) {
        for e in rd.flatten() {
            if e.path().is_dir() {
                out.push(e.file_name().to_string_lossy().to_string());
            }
        }
    }
    out.sort();
    out.truncate(40);
    out
}

pub fn get_gtk_theme_settings_linux() -> GtkThemeSettings {
    let cfg = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("gtk-3.0")
        .join("settings.ini");
    let mut prefer_dark = true;
    let mut theme_name = "Adwaita-dark".to_string();
    let mut icon_theme = "Papirus-Dark".to_string();
    let mut cursor_theme = "Adwaita".to_string();
    let mut font_name = "Inter 10".to_string();

    if let Ok(text) = fs::read_to_string(&cfg) {
        for line in text.lines() {
            if let Some((k, v)) = line.split_once('=') {
                match k.trim() {
                    "gtk-application-prefer-dark-theme" => {
                        prefer_dark = v.trim() == "1" || v.trim().eq_ignore_ascii_case("true");
                    }
                    "gtk-theme-name" => theme_name = v.trim().to_string(),
                    "gtk-icon-theme-name" => icon_theme = v.trim().to_string(),
                    "gtk-cursor-theme-name" => cursor_theme = v.trim().to_string(),
                    "gtk-font-name" => font_name = v.trim().to_string(),
                    _ => {}
                }
            }
        }
    }

    GtkThemeSettings {
        prefer_dark,
        theme_name,
        icon_theme,
        cursor_theme,
        font_name,
        available_themes: list_dir_names("/usr/share/themes"),
        available_icon_themes: list_dir_names("/usr/share/icons"),
    }
}

pub fn save_gtk_theme_settings_linux(
    prefer_dark: bool,
    theme_name: String,
    icon_theme: String,
    cursor_theme: String,
) -> Result<GtkThemeSettings, String> {
    let clean = |s: &str| -> String {
        s.chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.'))
            .take(64)
            .collect()
    };
    let th = clean(&theme_name);
    let ic = clean(&icon_theme);
    let cu = clean(&cursor_theme);
    let content = format!(
        "[Settings]\ngtk-application-prefer-dark-theme={}\ngtk-theme-name={}\ngtk-icon-theme-name={}\ngtk-cursor-theme-name={}\n",
        if prefer_dark { "1" } else { "0" },
        if th.is_empty() { "Adwaita-dark" } else { &th },
        if ic.is_empty() { "Adwaita" } else { &ic },
        if cu.is_empty() { "Adwaita" } else { &cu },
    );

    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("/tmp"));
    for sub in ["gtk-3.0", "gtk-4.0"] {
        let dir = base.join(sub);
        let _ = fs::create_dir_all(&dir);
        fs::write(dir.join("settings.ini"), &content)
            .map_err(|e| format!("Không thể ghi cấu hình {}: {}", sub, e))?;
    }
    Ok(get_gtk_theme_settings_linux())
}

// ================= 4. DEFAULT APPS (XDG) & AUTOSTART =================

fn xdg_query_default(mime: &str) -> String {
    Command::new("xdg-mime")
        .args(["query", "default", mime])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

pub fn get_default_apps_linux() -> DefaultAppsOverview {
    let browser = Command::new("xdg-settings")
        .args(["get", "default-web-browser"])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| xdg_query_default("x-scheme-handler/https"));

    let mut desktop_ids = Vec::new();
    for dir in ["/usr/share/applications", "/usr/local/share/applications"] {
        if let Ok(rd) = fs::read_dir(dir) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.ends_with(".desktop") && !desktop_ids.contains(&name) {
                    desktop_ids.push(name);
                }
            }
        }
    }
    desktop_ids.sort();
    desktop_ids.truncate(80);

    DefaultAppsOverview {
        web_browser: browser,
        file_manager: xdg_query_default("inode/directory"),
        text_editor: xdg_query_default("text/plain"),
        image_viewer: xdg_query_default("image/png"),
        video_player: xdg_query_default("video/mp4"),
        available_desktop_ids: desktop_ids,
    }
}

pub fn set_default_app_linux(role: String, desktop_id: String) -> Result<DefaultAppsOverview, String> {
    let valid_id = validate_desktop_file_id(&desktop_id)?;
    match role.as_str() {
        "browser" => {
            let _ = Command::new("xdg-settings")
                .args(["set", "default-web-browser", &valid_id])
                .output();
            let _ = Command::new("xdg-mime")
                .args(["default", &valid_id, "x-scheme-handler/http", "x-scheme-handler/https"])
                .output();
        }
        "file_manager" => {
            let _ = Command::new("xdg-mime")
                .args(["default", &valid_id, "inode/directory"])
                .output();
        }
        "text_editor" => {
            let _ = Command::new("xdg-mime")
                .args(["default", &valid_id, "text/plain"])
                .output();
        }
        "image_viewer" => {
            let _ = Command::new("xdg-mime")
                .args(["default", &valid_id, "image/png", "image/jpeg", "image/webp"])
                .output();
        }
        "video_player" => {
            let _ = Command::new("xdg-mime")
                .args(["default", &valid_id, "video/mp4", "video/x-matroska", "video/webm"])
                .output();
        }
        _ => return Err("Loại ứng dụng mặc định không hợp lệ".into()),
    }
    Ok(get_default_apps_linux())
}

fn autostart_dir() -> PathBuf {
    let d = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("autostart");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn list_autostart_entries_linux() -> Vec<AutostartEntry> {
    let mut items = Vec::new();
    let dir = autostart_dir();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            let path = e.path();
            if path.extension().and_then(|s| s.to_str()) != Some("desktop") {
                continue;
            }
            let file_name = e.file_name().to_string_lossy().to_string();
            let content = fs::read_to_string(&path).unwrap_or_default();
            let mut name = file_name.trim_end_matches(".desktop").to_string();
            let mut exec = String::new();
            let mut hidden = false;
            let mut autostart_flag = true;
            for line in content.lines() {
                if let Some(v) = line.strip_prefix("Name=") {
                    name = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("Exec=") {
                    exec = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("Hidden=") {
                    hidden = v.trim().eq_ignore_ascii_case("true");
                } else if let Some(v) = line.strip_prefix("X-GNOME-Autostart-enabled=") {
                    autostart_flag = !v.trim().eq_ignore_ascii_case("false");
                }
            }
            items.push(AutostartEntry {
                file_name,
                name,
                exec,
                enabled: !hidden && autostart_flag,
                path: path.to_string_lossy().to_string(),
            });
        }
    }
    items.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    items
}

pub fn toggle_autostart_entry_linux(file_name: String, enabled: bool) -> Result<Vec<AutostartEntry>, String> {
    let valid_id = validate_desktop_file_id(&file_name)?;
    let path = autostart_dir().join(&valid_id);
    if !path.exists() {
        return Err("Không tìm thấy mục tự khởi động này".into());
    }
    let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let mut lines: Vec<String> = content
        .lines()
        .filter(|l| !l.starts_with("Hidden=") && !l.starts_with("X-GNOME-Autostart-enabled="))
        .map(|s| s.to_string())
        .collect();
    lines.push(format!("Hidden={}", if enabled { "false" } else { "true" }));
    lines.push(format!(
        "X-GNOME-Autostart-enabled={}",
        if enabled { "true" } else { "false" }
    ));
    fs::write(&path, format!("{}\n", lines.join("\n"))).map_err(|e| e.to_string())?;
    Ok(list_autostart_entries_linux())
}

pub fn remove_autostart_entry_linux(file_name: String) -> Result<Vec<AutostartEntry>, String> {
    let valid_id = validate_desktop_file_id(&file_name)?;
    let path = autostart_dir().join(&valid_id);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(list_autostart_entries_linux())
}

// ================= 5. TIME, TIMEZONE, LOCALE & ABOUT SYSTEM =================

pub fn parse_timedatectl_show(raw: &str) -> (String, bool, bool) {
    let mut tz = "Asia/Ho_Chi_Minh".to_string();
    let mut ntp = true;
    let mut synced = false;
    for line in raw.lines() {
        if let Some((k, v)) = line.split_once('=') {
            match k.trim() {
                "Timezone" => {
                    if !v.trim().is_empty() {
                        tz = v.trim().to_string();
                    }
                }
                "NTP" => ntp = v.trim().eq_ignore_ascii_case("yes"),
                "NTPSynchronized" => synced = v.trim().eq_ignore_ascii_case("yes"),
                _ => {}
            }
        }
    }
    (tz, ntp, synced)
}

fn read_os_pretty_name() -> String {
    if let Ok(text) = fs::read_to_string("/etc/os-release") {
        for line in text.lines() {
            if let Some(v) = line.strip_prefix("PRETTY_NAME=") {
                return v.trim().trim_matches('"').to_string();
            }
        }
    }
    "Debian GNU/Linux".into()
}

fn read_gpu_name() -> String {
    if let Ok(out) = Command::new("lspci").output() {
        for line in String::from_utf8_lossy(&out.stdout).lines() {
            if line.contains("VGA compatible controller") || line.contains("3D controller") {
                if let Some((_, rhs)) = line.split_once(": ") {
                    return rhs.trim().to_string();
                }
            }
        }
    }
    "Integrated / Standard Linux GPU".into()
}

pub fn get_time_and_about_linux() -> TimeAndSystemAbout {
    let (timezone, ntp_enabled, ntp_synced) = Command::new("timedatectl")
        .arg("show")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| parse_timedatectl_show(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or_else(|| {
            let tz = fs::read_to_string("/etc/timezone")
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|_| "UTC".into());
            (tz, true, false)
        });

    let locale = std::env::var("LANG").unwrap_or_else(|_| "en_US.UTF-8".into());
    let hostname = System::host_name().unwrap_or_else(|| "debian".into());
    let kernel = System::kernel_version().unwrap_or_else(|| "Linux".into());
    let mut sys = System::new_all();
    sys.refresh_cpu_all();
    sys.refresh_memory();
    let cpu_model = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Linux x86_64 Processor".into());
    let cpu_cores = sys.cpus().len().max(1);
    let total_ram_gb = ((sys.total_memory() as f64) / 1_073_741_824.0 * 10.0).round() / 10.0;
    let uptime_secs = System::uptime();
    let local_time = chrono::Local::now()
        .format("%H:%M:%S · %d/%m/%Y")
        .to_string();

    TimeAndSystemAbout {
        local_time,
        timezone,
        ntp_enabled,
        ntp_synced,
        locale,
        hostname,
        os_name: read_os_pretty_name(),
        kernel,
        architecture: std::env::consts::ARCH.to_string(),
        session_name: std::env::var("AETHER_SESSION")
            .or_else(|_| std::env::var("XDG_CURRENT_DESKTOP"))
            .unwrap_or_else(|_| "Aether XSession".into()),
        cpu_model,
        cpu_cores,
        total_ram_gb,
        gpu_model: read_gpu_name(),
        uptime_secs,
        common_timezones: vec![
            "Asia/Ho_Chi_Minh".into(),
            "Asia/Bangkok".into(),
            "Asia/Singapore".into(),
            "Asia/Tokyo".into(),
            "Asia/Seoul".into(),
            "Europe/London".into(),
            "Europe/Berlin".into(),
            "America/New_York".into(),
            "America/Los_Angeles".into(),
            "UTC".into(),
        ],
    }
}

pub fn set_ntp_enabled_linux(enabled: bool) -> Result<bool, String> {
    let val = if enabled { "true" } else { "false" };
    let out = Command::new("pkexec")
        .args(["timedatectl", "set-ntp", val])
        .output()
        .map_err(|e| format!("Không thể gọi timedatectl: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(enabled)
}

pub fn set_timezone_linux(tz: String) -> Result<String, String> {
    let valid = validate_timezone(&tz)?;
    let out = Command::new("pkexec")
        .args(["timedatectl", "set-timezone", &valid])
        .output()
        .map_err(|e| format!("Không thể đặt múi giờ: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(valid)
}

pub fn set_hostname_linux(host: String) -> Result<String, String> {
    let valid = validate_hostname(&host)?;
    let out = Command::new("pkexec")
        .args(["hostnamectl", "set-hostname", &valid])
        .output()
        .map_err(|e| format!("Không thể đổi tên máy: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(valid)
}

/// Safe standalone DE-agnostic fallback tool launcher (strict allowlist!)
pub fn open_fallback_tool_linux(tool_key: String) -> Result<String, String> {
    let candidates: &[&str] = match tool_key.as_str() {
        "network" => &["nm-connection-editor"],
        "bluetooth" => &["blueman-manager"],
        "displays" => &["arandr"],
        "printers" => &["system-config-printer"],
        "cups_web" => {
            Command::new("xdg-open")
                .arg("http://localhost:631")
                .spawn()
                .map_err(|e| format!("Không mở được trình duyệt tới CUPS Web: {}", e))?;
            return Ok("Đã mở trang quản trị CUPS http://localhost:631".into());
        }
        "sound" => &["pavucontrol"],
        "eq" => &["easyeffects"],
        "ime" => &["fcitx5-configtool", "ibus-setup"],
        "appearance" => &["lxappearance", "qt5ct"],
        _ => return Err("Công cụ dự phòng không nằm trong danh sách cho phép".into()),
    };

    for bin in candidates {
        if Command::new(bin).spawn().is_ok() {
            return Ok(format!("Đã mở {}", bin));
        }
    }
    Err(format!(
        "Công cụ '{}' chưa được cài đặt (cài bằng ./install-debian.sh)",
        candidates[0]
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_system_settings_validators() {
        assert_eq!(validate_dns_list("1.1.1.1, 9.9.9.9").unwrap(), "1.1.1.1 9.9.9.9");
        assert_eq!(validate_dns_list("auto").unwrap(), "");
        assert!(validate_dns_list("1.1.1.1; rm -rf /").is_err());

        assert!(validate_timezone("Asia/Ho_Chi_Minh").is_ok());
        assert!(validate_timezone("../etc/passwd").is_err());
        assert!(validate_timezone("Asia/HCM;id").is_err());

        assert!(validate_hostname("aether-debian").is_ok());
        assert!(validate_hostname("-badhost").is_err());
        assert!(validate_hostname("host;id").is_err());

        assert!(validate_desktop_file_id("firefox-esr.desktop").is_ok());
        assert!(validate_desktop_file_id("../../evil.desktop").is_err());

        assert!(open_fallback_tool_linux("rm -rf /".into()).is_err());
    }

    #[test]
    fn test_parse_timedatectl_show() {
        let (tz, ntp, synced) =
            parse_timedatectl_show("Timezone=Asia/Ho_Chi_Minh\nNTP=yes\nNTPSynchronized=yes\n");
        assert_eq!(tz, "Asia/Ho_Chi_Minh");
        assert!(ntp && synced);
    }
}
