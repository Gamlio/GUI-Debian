use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDeviceInfo {
    pub mac: String,
    pub name: String,
    pub icon: String, // "audio-headphones" | "input-mouse" | "input-keyboard" | "phone" | "audio-card" | "generic"
    pub paired: bool,
    pub trusted: bool,
    pub connected: bool,
    pub battery_percent: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothOverview {
    pub available: bool,
    pub powered: bool,
    pub discoverable: bool,
    pub blocked_by_rfkill: bool,
    pub adapter_name: String,
    pub adapter_mac: String,
    pub devices: Vec<BluetoothDeviceInfo>,
    pub service_active: bool,
}

pub fn validate_mac_address(mac: &str) -> Result<String, String> {
    let trimmed = mac.trim();
    let parts: Vec<&str> = trimmed.split(':').collect();
    if parts.len() != 6
        || !parts
            .iter()
            .all(|p| p.len() == 2 && p.chars().all(|c| c.is_ascii_hexdigit()))
    {
        return Err("Địa chỉ MAC Bluetooth không hợp lệ (cần dạng AA:BB:CC:DD:EE:FF)".into());
    }
    Ok(trimmed.to_ascii_uppercase())
}

fn run_btctl(args: &[&str]) -> Option<String> {
    let out = Command::new("bluetoothctl").args(args).output().ok()?;
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    Some(combined)
}

fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            if chars.peek() == Some(&'[') {
                chars.next();
                for nc in chars.by_ref() {
                    if ('@'..='~').contains(&nc) {
                        break;
                    }
                }
            }
        } else if !c.is_control() || c == '\n' || c == '\t' {
            out.push(c);
        }
    }
    out
}

fn is_rfkill_bt_blocked() -> bool {
    if let Ok(out) = Command::new("rfkill").args(["list", "bluetooth"]).output() {
        let text = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
        if text.contains("soft blocked: yes") || text.contains("hard blocked: yes") {
            return true;
        }
    }
    false
}

fn is_bluetooth_service_active() -> bool {
    Command::new("systemctl")
        .args(["is-active", "--quiet", "bluetooth"])
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

pub fn parse_bluetoothctl_devices(raw: &str) -> Vec<(String, String)> {
    let clean = strip_ansi(raw);
    let mut out = Vec::new();
    for line in clean.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("Device ") {
            let mut split = rest.splitn(2, ' ');
            if let (Some(mac), Some(name)) = (split.next(), split.next()) {
                if let Ok(valid_mac) = validate_mac_address(mac) {
                    out.push((valid_mac, name.trim().to_string()));
                }
            }
        }
    }
    out
}

pub fn parse_bluetoothctl_info(mac: &str, fallback_name: &str, raw: &str) -> BluetoothDeviceInfo {
    let clean = strip_ansi(raw);
    let mut name = fallback_name.to_string();
    let mut icon = "generic".to_string();
    let mut paired = false;
    let mut trusted = false;
    let mut connected = false;
    let mut battery_percent: Option<u8> = None;

    for line in clean.lines() {
        let t = line.trim();
        if let Some(v) = t.strip_prefix("Alias:") {
            let v = v.trim();
            if !v.is_empty() {
                name = v.to_string();
            }
        } else if let Some(v) = t.strip_prefix("Name:") {
            let v = v.trim();
            if name.is_empty() || name == mac {
                name = v.to_string();
            }
        } else if let Some(v) = t.strip_prefix("Icon:") {
            icon = v.trim().to_string();
        } else if let Some(v) = t.strip_prefix("Paired:") {
            paired = v.trim().eq_ignore_ascii_case("yes");
        } else if let Some(v) = t.strip_prefix("Trusted:") {
            trusted = v.trim().eq_ignore_ascii_case("yes");
        } else if let Some(v) = t.strip_prefix("Connected:") {
            connected = v.trim().eq_ignore_ascii_case("yes");
        } else if let Some(v) = t.strip_prefix("Battery Percentage:") {
            // Format: "0x64 (100)" or "85"
            if let Some(start) = v.find('(') {
                if let Some(end) = v[start + 1..].find(')') {
                    if let Ok(pct) = v[start + 1..start + 1 + end].trim().parse::<u8>() {
                        battery_percent = Some(pct.min(100));
                    }
                }
            } else if let Ok(pct) = v.trim().parse::<u8>() {
                battery_percent = Some(pct.min(100));
            }
        }
    }

    BluetoothDeviceInfo {
        mac: mac.to_string(),
        name,
        icon,
        paired,
        trusted,
        connected,
        battery_percent,
    }
}

fn read_upower_bt_batteries() -> HashMap<String, u8> {
    let mut map = HashMap::new();
    let Ok(out) = Command::new("upower").arg("-d").output() else {
        return map;
    };
    let text = String::from_utf8_lossy(&out.stdout);
    let mut cur_mac: Option<String> = None;
    for line in text.lines() {
        let t = line.trim();
        if t.starts_with("Device:") {
            cur_mac = None;
        } else if let Some(serial) = t.strip_prefix("serial:") {
            if let Ok(m) = validate_mac_address(serial.trim()) {
                cur_mac = Some(m);
            }
        } else if let Some(pct_str) = t.strip_prefix("percentage:") {
            if let Some(ref mac) = cur_mac {
                if let Ok(pct) = pct_str
                    .trim()
                    .trim_end_matches('%')
                    .parse::<f64>()
                {
                    map.insert(mac.clone(), pct.round().clamp(0.0, 100.0) as u8);
                }
            }
        }
    }
    map
}

pub fn get_bluetooth_overview_linux() -> Result<BluetoothOverview, String> {
    let blocked_by_rfkill = is_rfkill_bt_blocked();
    let service_active = is_bluetooth_service_active();
    let show_raw = run_btctl(&["show"]).unwrap_or_default();
    let clean_show = strip_ansi(&show_raw);

    let mut available = false;
    let mut powered = false;
    let mut discoverable = false;
    let mut adapter_name = "BlueZ Adapter".to_string();
    let mut adapter_mac = String::new();

    for line in clean_show.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("Controller ") {
            available = true;
            if let Some(mac) = rest.split_whitespace().next() {
                adapter_mac = mac.to_string();
            }
        } else if let Some(v) = t.strip_prefix("Alias:") {
            adapter_name = v.trim().to_string();
        } else if let Some(v) = t.strip_prefix("Powered:") {
            powered = v.trim().eq_ignore_ascii_case("yes");
        } else if let Some(v) = t.strip_prefix("Discoverable:") {
            discoverable = v.trim().eq_ignore_ascii_case("yes");
        }
    }

    let mut devices = Vec::new();
    if available {
        let devs_raw = run_btctl(&["devices"]).unwrap_or_default();
        let upower_bats = read_upower_bt_batteries();
        for (mac, name) in parse_bluetoothctl_devices(&devs_raw) {
            let info_raw = run_btctl(&["info", &mac]).unwrap_or_default();
            let mut info = parse_bluetoothctl_info(&mac, &name, &info_raw);
            if info.battery_percent.is_none() {
                info.battery_percent = upower_bats.get(&info.mac).copied();
            }
            devices.push(info);
        }
        devices.sort_by(|a, b| {
            b.connected
                .cmp(&a.connected)
                .then(b.paired.cmp(&a.paired))
                .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
    }

    Ok(BluetoothOverview {
        available,
        powered,
        discoverable,
        blocked_by_rfkill,
        adapter_name,
        adapter_mac,
        devices,
        service_active,
    })
}

pub fn set_bluetooth_power_linux(on: bool) -> Result<BluetoothOverview, String> {
    if on {
        let _ = Command::new("rfkill").args(["unblock", "bluetooth"]).output();
    }
    let arg = if on { "on" } else { "off" };
    let out = Command::new("bluetoothctl")
        .args(["power", arg])
        .output()
        .map_err(|e| format!("Không chạy được bluetoothctl: {}", e))?;
    if !out.status.success() {
        let err = strip_ansi(&String::from_utf8_lossy(&out.stderr));
        if !err.trim().is_empty() {
            return Err(format!("Không thể đổi trạng thái Bluetooth: {}", err.trim()));
        }
    }
    get_bluetooth_overview_linux()
}

pub fn set_bluetooth_discoverable_linux(on: bool) -> Result<BluetoothOverview, String> {
    let arg = if on { "on" } else { "off" };
    let _ = Command::new("bluetoothctl")
        .args(["discoverable", arg])
        .output();
    get_bluetooth_overview_linux()
}

pub fn scan_bluetooth_devices_linux(duration_secs: u8) -> Result<BluetoothOverview, String> {
    let secs = duration_secs.clamp(2, 12);
    let _ = Command::new("bluetoothctl")
        .args(["--timeout", &secs.to_string(), "scan", "on"])
        .output();
    get_bluetooth_overview_linux()
}

pub fn bluetooth_device_action_linux(mac: String, action: String) -> Result<String, String> {
    let valid_mac = validate_mac_address(&mac)?;
    let cmd = match action.trim().to_ascii_lowercase().as_str() {
        "pair" => {
            let _ = Command::new("bluetoothctl")
                .args(["trust", &valid_mac])
                .output();
            "pair"
        }
        "connect" => "connect",
        "disconnect" => "disconnect",
        "trust" => "trust",
        "remove" => "remove",
        _ => return Err("Hành động Bluetooth không hợp lệ".into()),
    };

    let out = Command::new("bluetoothctl")
        .args(["--timeout", "12", cmd, &valid_mac])
        .output()
        .map_err(|e| format!("Không thực thi được bluetoothctl {}: {}", cmd, e))?;

    let stdout = strip_ansi(&String::from_utf8_lossy(&out.stdout));
    let stderr = strip_ansi(&String::from_utf8_lossy(&out.stderr));
    if !out.status.success() || stdout.contains("Failed to") {
        let msg = if !stderr.trim().is_empty() {
            stderr.trim().to_string()
        } else {
            stdout.trim().to_string()
        };
        return Err(if msg.is_empty() {
            format!("Thao tác {} thất bại với {}", cmd, valid_mac)
        } else {
            msg
        });
    }

    if cmd == "pair" {
        let _ = Command::new("bluetoothctl")
            .args(["--timeout", "8", "connect", &valid_mac])
            .output();
    }

    Ok(format!("Đã thực hiện {} cho {}", cmd, valid_mac))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_mac_strict() {
        assert_eq!(
            validate_mac_address("aa:bb:cc:11:22:33").unwrap(),
            "AA:BB:CC:11:22:33"
        );
        assert!(validate_mac_address("AA:BB:CC:11:22").is_err());
        assert!(validate_mac_address("AA:BB:CC:11:22:ZZ").is_err());
        assert!(validate_mac_address("AA:BB:CC:11:22:33; id").is_err());
    }

    #[test]
    fn test_parse_bluetoothctl_outputs() {
        let devs = parse_bluetoothctl_devices(
            "Device 4C:87:5D:1A:2B:3C Sony WH-1000XM5\nDevice D4:12:43:99:88:77 Keychron K3 Pro\n",
        );
        assert_eq!(devs.len(), 2);
        assert_eq!(devs[0].0, "4C:87:5D:1A:2B:3C");
        assert_eq!(devs[0].1, "Sony WH-1000XM5");

        let info = parse_bluetoothctl_info(
            "4C:87:5D:1A:2B:3C",
            "Sony WH-1000XM5",
            "\tAlias: Sony WH-1000XM5\n\tIcon: audio-headphones\n\tPaired: yes\n\tTrusted: yes\n\tConnected: yes\n\tBattery Percentage: 0x55 (85)\n",
        );
        assert!(info.connected && info.paired && info.trusted);
        assert_eq!(info.icon, "audio-headphones");
        assert_eq!(info.battery_percent, Some(85));
    }
}
