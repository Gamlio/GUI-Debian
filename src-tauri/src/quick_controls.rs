//! Native Debian Quick Controls:
//! - Wi-Fi scanning, connecting & disconnecting via NetworkManager (`nmcli`)
//! - Master volume, mute & output sink switching via PipeWire / PulseAudio (`pactl`)
//! - Screen backlight brightness via `brightnessctl` or `/sys/class/backlight`

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetworkItem {
    pub ssid: String,
    pub signal: u8,
    pub auth: String,
    pub band: String,
    pub secured: bool,
    pub saved: bool,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiOverview {
    pub interface_name: String,
    pub adapter_desc: String,
    pub connected_ssid: String,
    pub connected_signal: u8,
    pub connected_band: String,
    pub link_speed_mbps: String,
    pub networks: Vec<WifiNetworkItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceItem {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOverview {
    pub volume_percent: u8,
    pub muted: bool,
    pub default_device_id: String,
    pub default_device_name: String,
    pub devices: Vec<AudioDeviceItem>,
    pub brightness: Option<u8>,
}

fn split_nmcli_escaped(line: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut cur = String::new();
    let mut esc = false;
    for ch in line.chars() {
        if esc {
            cur.push(ch);
            esc = false;
        } else if ch == '\\' {
            esc = true;
        } else if ch == ':' {
            parts.push(std::mem::take(&mut cur));
        } else {
            cur.push(ch);
        }
    }
    parts.push(cur);
    parts
}

fn saved_nmcli_connections() -> HashSet<String> {
    let mut set = HashSet::new();
    if let Ok(out) = Command::new("nmcli")
        .args(["-t", "-f", "NAME", "connection", "show"])
        .output()
    {
        if out.status.success() {
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                let t = line.trim();
                if !t.is_empty() {
                    set.insert(t.to_string());
                }
            }
        }
    }
    set
}

fn detect_wifi_interface() -> String {
    if let Ok(out) = Command::new("nmcli")
        .args(["-t", "-f", "DEVICE,TYPE", "device", "status"])
        .output()
    {
        if out.status.success() {
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                let cols = split_nmcli_escaped(line);
                if cols.len() >= 2 && cols[1] == "wifi" {
                    return cols[0].clone();
                }
            }
        }
    }
    "wlan0".to_string()
}

pub fn get_wifi_overview_sync(rescan: bool) -> WifiOverview {
    let iface = detect_wifi_interface();
    let saved = saved_nmcli_connections();

    let mut args = vec![
        "-t",
        "-f",
        "ACTIVE,SSID,SIGNAL,SECURITY,FREQ,RATE",
        "device",
        "wifi",
        "list",
    ];
    if rescan {
        args.push("--rescan");
        args.push("yes");
    }

    let mut connected_ssid = String::new();
    let mut connected_signal = 0u8;
    let mut connected_band = String::new();
    let mut link_speed_mbps = String::new();
    let mut by_ssid: HashMap<String, WifiNetworkItem> = HashMap::new();

    if let Ok(out) = Command::new("nmcli").args(&args).output() {
        if out.status.success() {
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                let cols = split_nmcli_escaped(line);
                if cols.len() < 4 {
                    continue;
                }
                let active = cols[0] == "yes";
                let ssid = cols[1].trim().to_string();
                if ssid.is_empty() {
                    continue;
                }
                let signal = cols[2].trim().parse::<u8>().unwrap_or(0).min(100);
                let security = cols[3].trim().to_string();
                let freq = cols.get(4).cloned().unwrap_or_default();
                let rate = cols.get(5).cloned().unwrap_or_default();
                let band = if freq.starts_with('5') || freq.starts_with('6') {
                    "5 GHz".to_string()
                } else if !freq.is_empty() {
                    "2.4 GHz".to_string()
                } else {
                    "Wi-Fi".to_string()
                };
                let secured = !security.is_empty() && security != "--";

                if active {
                    connected_ssid = ssid.clone();
                    connected_signal = signal;
                    connected_band = band.clone();
                    link_speed_mbps = rate.replace("Mbit/s", "").trim().to_string();
                }

                let item = WifiNetworkItem {
                    ssid: ssid.clone(),
                    signal,
                    auth: if secured { security } else { "Open".into() },
                    band,
                    secured,
                    saved: saved.contains(&ssid),
                    connected: active,
                };

                by_ssid
                    .entry(ssid)
                    .and_modify(|e| {
                        if item.connected || (!e.connected && item.signal > e.signal) {
                            *e = item.clone();
                        }
                    })
                    .or_insert(item);
            }
        }
    }

    let mut networks: Vec<WifiNetworkItem> = by_ssid.into_values().collect();
    networks.sort_by(|a, b| {
        b.connected
            .cmp(&a.connected)
            .then_with(|| b.signal.cmp(&a.signal))
            .then_with(|| a.ssid.cmp(&b.ssid))
    });

    WifiOverview {
        interface_name: iface,
        adapter_desc: "NetworkManager".to_string(),
        connected_ssid,
        connected_signal,
        connected_band,
        link_speed_mbps,
        networks,
    }
}

pub fn connect_wifi_sync(ssid: String, password: Option<String>, _open: bool) -> Result<String, String> {
    let clean_ssid = ssid.trim();
    if clean_ssid.is_empty() || clean_ssid.len() > 64 || clean_ssid.chars().any(|c| c.is_control()) {
        return Err("Tên mạng Wi-Fi (SSID) không hợp lệ".into());
    }
    let has_pwd = password.as_ref().map(|p| !p.is_empty()).unwrap_or(false);
    // If reconnecting to a saved network without re-entering password, bring up saved NM profile first
    if !has_pwd && saved_nmcli_connections().contains(clean_ssid) {
        if let Ok(up_out) = Command::new("nmcli")
            .args(["connection", "up", "id", "--", clean_ssid])
            .output()
        {
            if up_out.status.success() {
                return Ok(format!("Đã kết nối lại {}", clean_ssid));
            }
        }
    }

    let mut cmd = Command::new("nmcli");
    cmd.args(["device", "wifi", "connect", clean_ssid]);
    if let Some(pwd) = password {
        if !pwd.is_empty() {
            if pwd.chars().any(|c| c.is_control()) {
                return Err("Mật khẩu Wi-Fi chứa ký tự điều khiển không hợp lệ".into());
            }
            cmd.args(["password", &pwd]);
        }
    }
    let out = cmd
        .output()
        .map_err(|e| format!("Không chạy được nmcli: {}", e))?;
    if out.status.success() {
        Ok(format!("Đã kết nối {}", clean_ssid))
    } else {
        let err = String::from_utf8_lossy(&out.stderr);
        Err(format!("Không thể kết nối {}: {}", clean_ssid, err.trim()))
    }
}

pub fn disconnect_wifi_sync() -> Result<(), String> {
    let iface = detect_wifi_interface();
    let out = Command::new("nmcli")
        .args(["device", "disconnect", &iface])
        .output()
        .map_err(|e| format!("Không chạy được nmcli: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Ngắt kết nối thất bại: {}", err.trim()));
    }
    Ok(())
}

pub fn get_brightness_linux() -> Option<u8> {
    if let Ok(out) = Command::new("brightnessctl").args(["-m"]).output() {
        if out.status.success() {
            // format: device,class,current,percent%,max
            let txt = String::from_utf8_lossy(&out.stdout);
            if let Some(first) = txt.lines().next() {
                let cols: Vec<&str> = first.split(',').collect();
                if let Some(pct_s) = cols.get(3) {
                    if let Ok(v) = pct_s.trim_end_matches('%').parse::<u8>() {
                        return Some(v.min(100));
                    }
                }
            }
        }
    }
    let dir = PathBuf::from("/sys/class/backlight");
    if let Ok(entries) = fs::read_dir(&dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            let cur = fs::read_to_string(p.join("brightness"))
                .ok()
                .and_then(|s| s.trim().parse::<f64>().ok());
            let max = fs::read_to_string(p.join("max_brightness"))
                .ok()
                .and_then(|s| s.trim().parse::<f64>().ok());
            if let (Some(c), Some(m)) = (cur, max) {
                if m > 0.0 {
                    return Some(((c / m) * 100.0).round().clamp(0.0, 100.0) as u8);
                }
            }
        }
    }
    None
}

pub fn set_brightness_linux(percent: u8) -> Result<u8, String> {
    let clamped = percent.clamp(5, 100);
    if let Ok(out) = Command::new("brightnessctl")
        .args(["set", &format!("{}%", clamped)])
        .output()
    {
        if out.status.success() {
            return Ok(clamped);
        }
    }
    let dir = PathBuf::from("/sys/class/backlight");
    if let Ok(entries) = fs::read_dir(&dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            if let Ok(max_s) = fs::read_to_string(p.join("max_brightness")) {
                if let Ok(max_v) = max_s.trim().parse::<f64>() {
                    let target = ((max_v * (clamped as f64 / 100.0)).round() as u64).max(1);
                    if fs::write(p.join("brightness"), target.to_string()).is_ok() {
                        return Ok(clamped);
                    }
                }
            }
        }
    }
    // Software brightness fallback via xrandr for external monitors
    let b_float = (clamped as f64 / 100.0).clamp(0.25, 1.0);
    if let Some(output) = crate::linux_perf::primary_xrandr_output() {
        let _ = Command::new("xrandr")
            .args(["--output", &output, "--brightness", &format!("{:.2}", b_float)])
            .output();
    }
    Ok(clamped)
}

fn parse_pactl_percent(stdout: &str) -> u8 {
    for tok in stdout.split_whitespace() {
        if let Some(num) = tok.strip_suffix('%') {
            if let Ok(v) = num.parse::<u16>() {
                return v.min(100) as u8;
            }
        }
    }
    50
}

pub fn list_audio_sinks_linux() -> (String, Vec<AudioDeviceItem>) {
    let default_sink = Command::new("pactl")
        .args(["get-default-sink"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();

    let mut devices = Vec::new();
    if let Ok(out) = Command::new("pactl").args(["list", "sinks"]).output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut cur_name = String::new();
            let mut cur_desc = String::new();
            for line in text.lines() {
                let t = line.trim();
                if t.starts_with("Sink #") {
                    if !cur_name.is_empty() {
                        devices.push(AudioDeviceItem {
                            is_default: cur_name == default_sink,
                            name: if cur_desc.is_empty() { cur_name.clone() } else { cur_desc.clone() },
                            id: cur_name.clone(),
                        });
                    }
                    cur_name.clear();
                    cur_desc.clear();
                } else if let Some(v) = t.strip_prefix("Name:") {
                    cur_name = v.trim().to_string();
                } else if let Some(v) = t.strip_prefix("Description:") {
                    cur_desc = v.trim().to_string();
                }
            }
            if !cur_name.is_empty() {
                devices.push(AudioDeviceItem {
                    is_default: cur_name == default_sink,
                    name: if cur_desc.is_empty() { cur_name.clone() } else { cur_desc },
                    id: cur_name,
                });
            }
        }
    }
    (default_sink, devices)
}

pub fn get_audio_overview_linux(include_brightness: bool) -> Result<AudioOverview, String> {
    let vol = Command::new("pactl")
        .args(["get-sink-volume", "@DEFAULT_SINK@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| parse_pactl_percent(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or(50);

    let muted = Command::new("pactl")
        .args(["get-sink-mute", "@DEFAULT_SINK@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).contains("yes"))
        .unwrap_or(false);

    let (default_id, devices) = list_audio_sinks_linux();
    let default_name = devices
        .iter()
        .find(|d| d.is_default)
        .map(|d| d.name.clone())
        .unwrap_or_else(|| "PipeWire / PulseAudio".into());

    let brightness = if include_brightness {
        get_brightness_linux()
    } else {
        None
    };

    Ok(AudioOverview {
        volume_percent: vol,
        muted,
        default_device_id: default_id,
        default_device_name: default_name,
        devices,
        brightness,
    })
}

pub fn set_master_volume_linux(percent: u8) -> Result<u8, String> {
    let clamped = percent.min(100);
    let _ = Command::new("pactl")
        .args(["set-sink-volume", "@DEFAULT_SINK@", &format!("{}%", clamped)])
        .output();
    if clamped > 0 {
        let _ = Command::new("pactl")
            .args(["set-sink-mute", "@DEFAULT_SINK@", "0"])
            .output();
    }
    Ok(clamped)
}

pub fn set_master_mute_linux(mute: bool) -> Result<bool, String> {
    let _ = Command::new("pactl")
        .args(["set-sink-mute", "@DEFAULT_SINK@", if mute { "1" } else { "0" }])
        .output();
    Ok(mute)
}

pub fn set_default_audio_device_linux(device_id: &str) -> Result<(), String> {
    let out = Command::new("pactl")
        .args(["set-default-sink", device_id])
        .output()
        .map_err(|e| format!("Không chạy được pactl: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Đổi thiết bị âm thanh thất bại: {}", err.trim()));
    }
    // Move active playback streams to the newly selected sink
    if let Ok(inputs) = Command::new("pactl")
        .args(["list", "short", "sink-inputs"])
        .output()
    {
        if inputs.status.success() {
            for line in String::from_utf8_lossy(&inputs.stdout).lines() {
                if let Some(id) = line.split_whitespace().next() {
                    let _ = Command::new("pactl")
                        .args(["move-sink-input", id, device_id])
                        .output();
                }
            }
        }
    }
    Ok(())
}
