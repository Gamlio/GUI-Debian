use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayModeInfo {
    pub resolution: String,
    pub width: u32,
    pub height: u32,
    pub refresh_rates: Vec<f64>,
    pub current_hz: Option<f64>,
    pub preferred: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayOutputInfo {
    pub name: String,
    pub connected: bool,
    pub enabled: bool,
    pub primary: bool,
    pub current_mode: String,
    pub current_hz: f64,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub rotation: String, // "normal" | "left" | "right" | "inverted"
    pub scale: f64,
    pub physical_mm: (u32, u32),
    pub modes: Vec<DisplayModeInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayOverview {
    pub outputs: Vec<DisplayOutputInfo>,
    pub layout_mode: String, // "single" | "extend" | "mirror"
    pub brightness_percent: Option<u32>,
    pub night_light_enabled: bool,
    pub night_light_kelvin: u32,
    pub has_pending_revert: bool,
    pub saved_layout_exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayOutputApply {
    pub name: String,
    pub enabled: bool,
    pub primary: bool,
    pub mode: String,
    pub hz: Option<f64>,
    pub x: i32,
    pub y: i32,
    pub rotation: String,
    pub scale: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayLayoutApply {
    pub layout_mode: String, // "single" | "extend" | "mirror"
    pub outputs: Vec<DisplayOutputApply>,
    pub night_light_enabled: Option<bool>,
    pub night_light_kelvin: Option<u32>,
}

#[derive(Clone)]
pub struct DisplaySafetyState {
    pub previous_snapshot: Arc<Mutex<Option<Vec<DisplayOutputApply>>>>,
    pub night_light: Arc<Mutex<(bool, u32)>>,
}

impl DisplaySafetyState {
    pub fn new() -> Self {
        let saved_nl = load_saved_night_light();
        Self {
            previous_snapshot: Arc::new(Mutex::new(None)),
            night_light: Arc::new(Mutex::new(saved_nl)),
        }
    }
}

pub fn validate_xrandr_output_name(name: &str) -> Result<(), String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 32 || trimmed.starts_with('-') {
        return Err("Tên cổng màn hình không hợp lệ".into());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return Err("Tên cổng màn hình chứa ký tự không được phép".into());
    }
    Ok(())
}

pub fn validate_display_mode(mode: &str) -> Result<(u32, u32), String> {
    let parts: Vec<&str> = mode.trim().split('x').collect();
    if parts.len() != 2 {
        return Err("Độ phân giải không hợp lệ (cần dạng WxH)".into());
    }
    let w: u32 = parts[0]
        .parse()
        .map_err(|_| "Chiều rộng độ phân giải không hợp lệ".to_string())?;
    let h: u32 = parts[1]
        .parse()
        .map_err(|_| "Chiều cao độ phân giải không hợp lệ".to_string())?;
    if !(320..=15360).contains(&w) || !(240..=8640).contains(&h) {
        return Err("Độ phân giải nằm ngoài giới hạn hỗ trợ".into());
    }
    Ok((w, h))
}

pub fn validate_rotation(rot: &str) -> Result<&'static str, String> {
    match rot.trim().to_ascii_lowercase().as_str() {
        "normal" | "0" => Ok("normal"),
        "left" | "90" => Ok("left"),
        "inverted" | "180" => Ok("inverted"),
        "right" | "270" => Ok("right"),
        _ => Err("Góc xoay không hợp lệ (normal/left/right/inverted)".into()),
    }
}

fn config_dir() -> PathBuf {
    let dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("aether-debian");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn display_layout_path() -> PathBuf {
    config_dir().join("display_layout.json")
}

fn load_saved_night_light() -> (bool, u32) {
    if let Ok(raw) = fs::read_to_string(display_layout_path()) {
        if let Ok(val) = serde_json::from_str::<DisplayLayoutApply>(&raw) {
            return (
                val.night_light_enabled.unwrap_or(false),
                val.night_light_kelvin.unwrap_or(4500).clamp(2500, 6500),
            );
        }
    }
    (false, 4500)
}

pub fn parse_xrandr_query(raw: &str) -> Vec<DisplayOutputInfo> {
    let mut outputs: Vec<DisplayOutputInfo> = Vec::new();
    let mut current: Option<DisplayOutputInfo> = None;

    for line in raw.lines() {
        if line.is_empty() || line.starts_with("Screen ") {
            continue;
        }
        if !line.starts_with(' ') && !line.starts_with('\t') {
            if let Some(prev) = current.take() {
                outputs.push(prev);
            }
            let tokens: Vec<&str> = line.split_whitespace().collect();
            if tokens.len() < 2 {
                continue;
            }
            let name = tokens[0].to_string();
            let status = tokens[1];
            let connected = status == "connected";
            if !connected {
                continue;
            }

            let primary = tokens.iter().any(|t| *t == "primary");
            let mut enabled = false;
            let mut width = 0u32;
            let mut height = 0u32;
            let mut x = 0i32;
            let mut y = 0i32;
            let mut rotation = "normal".to_string();
            let mut physical_mm = (0u32, 0u32);

            for (i, tok) in tokens.iter().enumerate() {
                if tok.contains('x') && tok.contains('+') {
                    // e.g. 1920x1080+0+0
                    let plus_parts: Vec<&str> = tok.split('+').collect();
                    if plus_parts.len() == 3 {
                        let wh: Vec<&str> = plus_parts[0].split('x').collect();
                        if wh.len() == 2 {
                            if let (Ok(w), Ok(h), Ok(px), Ok(py)) = (
                                wh[0].parse::<u32>(),
                                wh[1].parse::<u32>(),
                                plus_parts[1].parse::<i32>(),
                                plus_parts[2].parse::<i32>(),
                            ) {
                                width = w;
                                height = h;
                                x = px;
                                y = py;
                                enabled = true;
                            }
                        }
                    }
                } else if matches!(*tok, "left" | "right" | "inverted") && i >= 2 {
                    // Only treat rotation token before '(' capabilities list
                    if !tokens[..i].iter().any(|p| p.starts_with('(')) {
                        rotation = (*tok).to_string();
                    }
                } else if tok.ends_with("mm") && i + 2 < tokens.len() && tokens[i + 1] == "x" {
                    let w_mm = tok.trim_end_matches("mm").parse::<u32>().unwrap_or(0);
                    let h_mm = tokens[i + 2]
                        .trim_end_matches("mm")
                        .parse::<u32>()
                        .unwrap_or(0);
                    physical_mm = (w_mm, h_mm);
                }
            }

            current = Some(DisplayOutputInfo {
                name,
                connected,
                enabled,
                primary,
                current_mode: if enabled {
                    format!("{}x{}", width, height)
                } else {
                    String::new()
                },
                current_hz: 60.0,
                x,
                y,
                width,
                height,
                rotation,
                scale: 1.0,
                physical_mm,
                modes: Vec::new(),
            });
        } else if let Some(ref mut out) = current {
            let trimmed = line.trim();
            let mut parts = trimmed.split_whitespace();
            if let Some(res_tok) = parts.next() {
                // Skip lines like "1920x1080i" or non-mode metadata
                let clean_res = res_tok.trim_end_matches('i');
                if let Ok((w, h)) = validate_display_mode(clean_res) {
                    let mut rates: Vec<f64> = Vec::new();
                    let mut cur_hz: Option<f64> = None;
                    let mut pref = false;
                    for rate_tok in parts {
                        let is_cur = rate_tok.contains('*');
                        let is_pref = rate_tok.contains('+');
                        let num_str: String = rate_tok
                            .chars()
                            .filter(|c| c.is_ascii_digit() || *c == '.')
                            .collect();
                        if let Ok(hz) = num_str.parse::<f64>() {
                            if (23.0..=500.0).contains(&hz) {
                                let rounded = (hz * 100.0).round() / 100.0;
                                if !rates.iter().any(|r| (*r - rounded).abs() < 0.05) {
                                    rates.push(rounded);
                                }
                                if is_cur {
                                    cur_hz = Some(rounded);
                                    out.current_hz = rounded;
                                    if out.current_mode.is_empty() {
                                        out.current_mode = format!("{}x{}", w, h);
                                        out.width = w;
                                        out.height = h;
                                    }
                                }
                                if is_pref {
                                    pref = true;
                                }
                            }
                        }
                    }
                    if !rates.is_empty() {
                        out.modes.push(DisplayModeInfo {
                            resolution: format!("{}x{}", w, h),
                            width: w,
                            height: h,
                            refresh_rates: rates,
                            current_hz: cur_hz,
                            preferred: pref,
                        });
                    }
                }
            }
        }
    }

    if let Some(last) = current.take() {
        outputs.push(last);
    }

    outputs
}

fn read_brightness_percent() -> Option<u32> {
    if let Ok(cur_out) = Command::new("brightnessctl").arg("get").output() {
        if let Ok(max_out) = Command::new("brightnessctl").arg("max").output() {
            let cur = String::from_utf8_lossy(&cur_out.stdout)
                .trim()
                .parse::<f64>()
                .ok()?;
            let max = String::from_utf8_lossy(&max_out.stdout)
                .trim()
                .parse::<f64>()
                .ok()?;
            if max > 0.0 {
                return Some(((cur / max) * 100.0).round().clamp(5.0, 100.0) as u32);
            }
        }
    }
    None
}

fn detect_layout_mode(outputs: &[DisplayOutputInfo]) -> String {
    let enabled: Vec<&DisplayOutputInfo> = outputs.iter().filter(|o| o.enabled).collect();
    if enabled.len() <= 1 {
        return "single".into();
    }
    let first = enabled[0];
    if enabled.iter().all(|o| o.x == first.x && o.y == first.y) {
        "mirror".into()
    } else {
        "extend".into()
    }
}

pub fn get_display_overview_linux(safety: &DisplaySafetyState) -> Result<DisplayOverview, String> {
    let outputs = match Command::new("xrandr").arg("--query").output() {
        Ok(out) if out.status.success() => {
            parse_xrandr_query(&String::from_utf8_lossy(&out.stdout))
        }
        _ => Vec::new(),
    };

    let layout_mode = detect_layout_mode(&outputs);
    let brightness_percent = read_brightness_percent();
    let (night_light_enabled, night_light_kelvin) = safety
        .night_light
        .lock()
        .map(|g| *g)
        .unwrap_or((false, 4500));
    let has_pending_revert = safety
        .previous_snapshot
        .lock()
        .map(|g| g.is_some())
        .unwrap_or(false);

    Ok(DisplayOverview {
        outputs,
        layout_mode,
        brightness_percent,
        night_light_enabled,
        night_light_kelvin,
        has_pending_revert,
        saved_layout_exists: display_layout_path().exists(),
    })
}

fn snapshot_current_outputs() -> Vec<DisplayOutputApply> {
    let Ok(out) = Command::new("xrandr").arg("--query").output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    parse_xrandr_query(&String::from_utf8_lossy(&out.stdout))
        .into_iter()
        .map(|o| DisplayOutputApply {
            name: o.name,
            enabled: o.enabled,
            primary: o.primary,
            mode: if o.current_mode.is_empty() {
                o.modes
                    .first()
                    .map(|m| m.resolution.clone())
                    .unwrap_or_else(|| "1920x1080".into())
            } else {
                o.current_mode
            },
            hz: Some(o.current_hz),
            x: o.x,
            y: o.y,
            rotation: o.rotation,
            scale: o.scale,
        })
        .collect()
}

pub fn build_xrandr_args(layout: &DisplayLayoutApply) -> Result<Vec<String>, String> {
    if layout.outputs.is_empty() {
        return Err("Chưa có màn hình nào để áp dụng".into());
    }
    let enabled_count = layout.outputs.iter().filter(|o| o.enabled).count();
    if enabled_count == 0 {
        return Err("Phải bật ít nhất 1 màn hình để tránh đen toàn bộ màn hình".into());
    }

    let mut args: Vec<String> = Vec::new();
    let is_mirror = layout.layout_mode == "mirror";
    let primary_name = layout
        .outputs
        .iter()
        .find(|o| o.enabled && o.primary)
        .or_else(|| layout.outputs.iter().find(|o| o.enabled))
        .map(|o| o.name.clone())
        .unwrap_or_default();

    for out in &layout.outputs {
        validate_xrandr_output_name(&out.name)?;
        args.push("--output".into());
        args.push(out.name.clone());

        if !out.enabled {
            args.push("--off".into());
            continue;
        }

        validate_display_mode(&out.mode)?;
        let rot = validate_rotation(&out.rotation)?;
        let scale = out.scale.clamp(0.5, 3.0);

        args.push("--mode".into());
        args.push(out.mode.clone());

        if let Some(hz) = out.hz {
            if (23.0..=500.0).contains(&hz) {
                args.push("--rate".into());
                args.push(format!("{:.2}", hz));
            }
        }

        if is_mirror && out.name != primary_name && !primary_name.is_empty() {
            args.push("--same-as".into());
            args.push(primary_name.clone());
        } else {
            let x = out.x.clamp(-15360, 15360);
            let y = out.y.clamp(-8640, 8640);
            args.push("--pos".into());
            args.push(format!("{}x{}", x, y));
        }

        args.push("--rotate".into());
        args.push(rot.into());

        if (scale - 1.0).abs() > 0.01 {
            // xrandr scale is inverse of UI zoom: 1.25x UI zoom = 0.8x framebuffer scale
            let inv = (1.0 / scale).clamp(0.4, 2.0);
            args.push("--scale".into());
            args.push(format!("{:.3}x{:.3}", inv, inv));
        } else {
            args.push("--scale".into());
            args.push("1x1".into());
        }

        if out.name == primary_name {
            args.push("--primary".into());
        }
    }

    Ok(args)
}

pub fn apply_display_layout_linux(
    safety: &DisplaySafetyState,
    layout: DisplayLayoutApply,
    persist_immediately: bool,
) -> Result<DisplayOverview, String> {
    let args = build_xrandr_args(&layout)?;
    let prev = snapshot_current_outputs();

    // Save previous snapshot before changing anything (for 15s safe auto-revert)
    if !prev.is_empty() {
        if let Ok(mut guard) = safety.previous_snapshot.lock() {
            if guard.is_none() {
                *guard = Some(prev);
            }
        }
    }

    let status = Command::new("xrandr")
        .args(&args)
        .output()
        .map_err(|e| format!("Không chạy được xrandr: {}", e))?;

    if !status.status.success() {
        let err = String::from_utf8_lossy(&status.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "xrandr từ chối cấu hình màn hình này".into()
        } else {
            format!("Lỗi xrandr: {}", err)
        });
    }

    if let (Some(nl_on), Some(nl_k)) = (layout.night_light_enabled, layout.night_light_kelvin) {
        let _ = set_night_light_linux(safety, nl_on, nl_k);
    }

    if persist_immediately {
        let _ = confirm_display_layout_linux(safety, Some(layout));
    }

    get_display_overview_linux(safety)
}

pub fn confirm_display_layout_linux(
    safety: &DisplaySafetyState,
    explicit_layout: Option<DisplayLayoutApply>,
) -> Result<String, String> {
    if let Ok(mut guard) = safety.previous_snapshot.lock() {
        *guard = None;
    }

    let (nl_on, nl_k) = safety
        .night_light
        .lock()
        .map(|g| *g)
        .unwrap_or((false, 4500));

    let to_save = match explicit_layout {
        Some(mut l) => {
            l.night_light_enabled = Some(nl_on);
            l.night_light_kelvin = Some(nl_k);
            l
        }
        None => {
            let current = snapshot_current_outputs();
            DisplayLayoutApply {
                layout_mode: if current.iter().filter(|o| o.enabled).count() <= 1 {
                    "single".into()
                } else {
                    "extend".into()
                },
                outputs: current,
                night_light_enabled: Some(nl_on),
                night_light_kelvin: Some(nl_k),
            }
        }
    };

    let json = serde_json::to_string_pretty(&to_save)
        .map_err(|e| format!("Lỗi tuần tự hóa cấu hình màn hình: {}", e))?;
    let path = display_layout_path();
    fs::write(&path, json).map_err(|e| format!("Không thể lưu cấu hình màn hình: {}", e))?;
    Ok(path.to_string_lossy().to_string())
}

pub fn revert_display_layout_linux(safety: &DisplaySafetyState) -> Result<DisplayOverview, String> {
    let prev = safety
        .previous_snapshot
        .lock()
        .ok()
        .and_then(|mut g| g.take());

    if let Some(outputs) = prev {
        let layout = DisplayLayoutApply {
            layout_mode: if outputs.iter().filter(|o| o.enabled).count() <= 1 {
                "single".into()
            } else {
                "extend".into()
            },
            outputs,
            night_light_enabled: None,
            night_light_kelvin: None,
        };
        if let Ok(args) = build_xrandr_args(&layout) {
            let _ = Command::new("xrandr").args(&args).output();
        }
    } else {
        // Fallback auto-recovery if no snapshot exists
        let _ = Command::new("xrandr").arg("--auto").output();
    }

    get_display_overview_linux(safety)
}

pub fn set_night_light_linux(
    safety: &DisplaySafetyState,
    enabled: bool,
    kelvin: u32,
) -> Result<(bool, u32), String> {
    let clamped_k = kelvin.clamp(2500, 6500);
    if let Ok(mut g) = safety.night_light.lock() {
        *g = (enabled, clamped_k);
    }

    if !enabled {
        crate::linux_perf::reset_xrandr_gamma_linux();
        return Ok((false, clamped_k));
    }

    let (r, g, b) = crate::linux_perf::kelvin_to_rgb(clamped_k);
    let gamma = format!("{:.3}:{:.3}:{:.3}", r, g, b);
    if let Ok(out) = Command::new("xrandr").arg("--query").output() {
        let parsed = parse_xrandr_query(&String::from_utf8_lossy(&out.stdout));
        for mon in parsed.into_iter().filter(|m| m.enabled) {
            if validate_xrandr_output_name(&mon.name).is_ok() {
                let _ = Command::new("xrandr")
                    .args(["--output", &mon.name, "--gamma", &gamma])
                    .output();
            }
        }
    }

    // Update persisted file if already saved
    if let Ok(raw) = fs::read_to_string(display_layout_path()) {
        if let Ok(mut saved) = serde_json::from_str::<DisplayLayoutApply>(&raw) {
            saved.night_light_enabled = Some(enabled);
            saved.night_light_kelvin = Some(clamped_k);
            if let Ok(json) = serde_json::to_string_pretty(&saved) {
                let _ = fs::write(display_layout_path(), json);
            }
        }
    }

    Ok((enabled, clamped_k))
}

pub fn set_output_brightness_linux(output_name: Option<String>, percent: u32) -> Result<u32, String> {
    let pct = percent.clamp(10, 100);
    // Try hardware backlight first if no external output override
    if output_name.is_none() {
        if let Ok(out) = Command::new("brightnessctl")
            .args(["set", &format!("{}%", pct)])
            .output()
        {
            if out.status.success() {
                return Ok(pct);
            }
        }
    }

    let bright = format!("{:.2}", (pct as f64) / 100.0);
    if let Some(ref name) = output_name {
        validate_xrandr_output_name(name)?;
        let _ = Command::new("xrandr")
            .args(["--output", name, "--brightness", &bright])
            .output();
    } else if let Ok(out) = Command::new("xrandr").arg("--query").output() {
        for mon in parse_xrandr_query(&String::from_utf8_lossy(&out.stdout))
            .into_iter()
            .filter(|m| m.enabled)
        {
            let _ = Command::new("xrandr")
                .args(["--output", &mon.name, "--brightness", &bright])
                .output();
        }
    }
    Ok(pct)
}

/// Apply saved `~/.config/aether-debian/display_layout.json` on XSession login
pub fn apply_saved_display_layout_if_exists() -> Result<bool, String> {
    let path = display_layout_path();
    if !path.exists() {
        return Ok(false);
    }
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let layout: DisplayLayoutApply = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    // Verify saved outputs still exist so we don't turn off the active display after unplugging a monitor
    let current_names: HashMap<String, bool> = Command::new("xrandr")
        .arg("--query")
        .output()
        .ok()
        .map(|o| {
            parse_xrandr_query(&String::from_utf8_lossy(&o.stdout))
                .into_iter()
                .map(|m| (m.name, true))
                .collect()
        })
        .unwrap_or_default();

    let matching_enabled = layout
        .outputs
        .iter()
        .filter(|o| o.enabled && current_names.contains_key(&o.name))
        .count();
    if matching_enabled == 0 {
        return Ok(false);
    }

    let filtered = DisplayLayoutApply {
        layout_mode: layout.layout_mode,
        outputs: layout
            .outputs
            .into_iter()
            .filter(|o| current_names.contains_key(&o.name))
            .collect(),
        night_light_enabled: layout.night_light_enabled,
        night_light_kelvin: layout.night_light_kelvin,
    };
    let args = build_xrandr_args(&filtered)?;
    let _ = Command::new("xrandr").args(&args).output();
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_display_validators_block_injection() {
        assert!(validate_xrandr_output_name("eDP-1").is_ok());
        assert!(validate_xrandr_output_name("HDMI-1-0").is_ok());
        assert!(validate_xrandr_output_name("DP-2.1").is_ok());
        assert!(validate_xrandr_output_name("-bad").is_err());
        assert!(validate_xrandr_output_name("eDP-1; rm -rf /").is_err());
        assert!(validate_xrandr_output_name("$(whoami)").is_err());

        assert_eq!(validate_display_mode("2560x1440").unwrap(), (2560, 1440));
        assert!(validate_display_mode("1920x1080;id").is_err());
        assert!(validate_display_mode("10x10").is_err());

        assert_eq!(validate_rotation("left").unwrap(), "left");
        assert!(validate_rotation("spin;id").is_err());
    }

    #[test]
    fn test_parse_xrandr_dual_monitor() {
        let sample = "\
Screen 0: minimum 320 x 200, current 4480 x 1440, maximum 16384 x 16384
eDP-1 connected primary 1920x1080+0+360 (normal left inverted right x axis y axis) 344mm x 194mm
   1920x1080     60.02*+ 144.00
   1600x900      60.00
HDMI-1 connected 2560x1440+1920+0 right (normal left inverted right x axis y axis) 597mm x 336mm
   2560x1440    144.00*+  60.00
   1920x1080     60.00
DP-1 disconnected (normal left inverted right x axis y axis)
";
        let outs = parse_xrandr_query(sample);
        assert_eq!(outs.len(), 2);
        assert_eq!(outs[0].name, "eDP-1");
        assert!(outs[0].primary);
        assert_eq!(outs[0].width, 1920);
        assert_eq!(outs[0].y, 360);
        assert_eq!(outs[0].modes.len(), 2);
        assert_eq!(outs[1].name, "HDMI-1");
        assert_eq!(outs[1].x, 1920);
        assert_eq!(outs[1].rotation, "right");
        assert!((outs[1].current_hz - 144.0).abs() < 0.1);
        assert_eq!(detect_layout_mode(&outs), "extend");
    }

    #[test]
    fn test_build_xrandr_args_prevents_all_off() {
        let bad = DisplayLayoutApply {
            layout_mode: "single".into(),
            outputs: vec![DisplayOutputApply {
                name: "eDP-1".into(),
                enabled: false,
                primary: true,
                mode: "1920x1080".into(),
                hz: Some(60.0),
                x: 0,
                y: 0,
                rotation: "normal".into(),
                scale: 1.0,
            }],
            night_light_enabled: None,
            night_light_kelvin: None,
        };
        assert!(build_xrandr_args(&bad).is_err());
    }
}
