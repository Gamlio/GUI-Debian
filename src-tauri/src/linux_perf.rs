//! Universal Debian Hardware Performance Engine (Works on ANY PC / Laptop — ZERO ASUS dependency!):
//! - Auto-detects CPU & GPU sensors via Linux `/sys/class/hwmon`, `/sys/class/thermal`, and optional `nvidia-smi`
//! - Controls universal Linux power profiles via `powerprofilesctl` & `cpufreq` governors + Turbo Boost + Battery charge limit (if supported)
//! - Controls display refresh rates & 10 color temperature/gamma presets via `xrandr`
//! - Controls universal sysfs keyboard backlight (`/sys/class/leds/*kbd_backlight*`) when hardware supports it
//! - 5 Scenarios (`Ctrl+Alt+1..5`) + Custom Scenarios + Auto-Game Switch + Quick Workspace Tabs (`xdg-open`)

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex};
use sysinfo::{ProcessesToUpdate, System};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorGradeParams {
    pub preset_id: String,
    pub kelvin: u32,
    pub gamma: f64,
    pub contrast: f64,
    pub black_lift: f64,
    pub filmic_s_curve: f64,
    pub white_ceiling: f64,
    pub red_gain: f64,
    pub green_gain: f64,
    pub blue_gain: f64,
}

impl Default for ColorGradeParams {
    fn default() -> Self {
        Self {
            preset_id: "srgb".into(),
            kelvin: 6500,
            gamma: 1.0,
            contrast: 1.0,
            black_lift: 0.0,
            filmic_s_curve: 0.0,
            white_ceiling: 1.0,
            red_gain: 1.0,
            green_gain: 1.0,
            blue_gain: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyboardBacklightConfig {
    pub brightness: u8, // 0..=3
    pub color1: String,
    pub color2: String,
    pub effect: u8,
}

impl Default for KeyboardBacklightConfig {
    fn default() -> Self {
        Self {
            brightness: 2,
            color1: "#FB923C".into(),
            color2: "#FAFAFA".into(),
            effect: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabLinkItem {
    pub title: String,
    pub url: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThermalPolicy {
    pub smart_enabled: bool,
    pub balanced_temp_c: u32,
    pub performance_temp_c: u32,
    pub hysteresis_c: u32,
}

impl Default for ThermalPolicy {
    fn default() -> Self {
        Self {
            smart_enabled: true,
            balanced_temp_c: 62,
            performance_temp_c: 78,
            hysteresis_c: 5,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerfScenario {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    pub icon: String,
    pub hotkey_slot: u8,
    pub power_profile: u8, // 0 = power-saver, 1 = balanced, 2 = performance
    pub governor: String,  // powersave | schedutil | performance
    pub turbo_boost: bool,
    pub max_cpu_pct: u8,
    pub refresh_hz: u32,
    pub brightness: u8,
    pub color: ColorGradeParams,
    pub eq_preset: String,
    pub kb_brightness: u8,
    pub auto_open_tabs: bool,
    pub tabs: Vec<TabLinkItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxPerfConfig {
    pub active_scenario_id: String,
    pub power_profile: u8, // 0 = power-saver, 1 = balanced, 2 = performance
    pub governor: String,
    pub turbo_boost: bool,
    pub max_cpu_pct: u8,
    pub battery_limit: u8,
    pub thermal_policy: ThermalPolicy,
    pub color: ColorGradeParams,
    pub keyboard: KeyboardBacklightConfig,
    pub auto_switch_games: bool,
    pub restore_after_game: bool,
    pub game_processes: Vec<String>,
    pub eq_preset: String,
    pub eq_bands_db: [f64; 10],
    pub scenarios: Vec<PerfScenario>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxPerfTelemetry {
    pub cpu_model: String,
    pub cpu_temp_c: f64,
    pub cpu_governor: String,
    pub gpu_name: String,
    pub gpu_temp_c: f64,
    pub gpu_power_w: f64,
    pub fan_rpm: i32,
    pub has_battery: bool,
    pub supports_charge_limit: bool,
    pub battery_percent: u8,
    pub is_charging: bool,
    pub refresh_hz: u32,
    pub supported_hz: Vec<u32>,
    pub brightness: u8,
    pub has_kbd_backlight: bool,
    pub active_power_profile: u8,
    pub active_scenario_id: String,
    pub auto_switched_game: Option<String>,
}

fn default_scenarios() -> Vec<PerfScenario> {
    vec![
        PerfScenario {
            id: "gaming".into(),
            name: "Gaming".into(),
            subtitle: "Hiệu năng cao · Max Hz · FPS".into(),
            icon: "gamepad".into(),
            hotkey_slot: 1,
            power_profile: 2,
            governor: "performance".into(),
            turbo_boost: true,
            max_cpu_pct: 100,
            refresh_hz: 144,
            brightness: 90,
            color: ColorGradeParams {
                preset_id: "fps".into(),
                kelvin: 6600,
                gamma: 1.12,
                contrast: 1.04,
                black_lift: 0.12,
                filmic_s_curve: 0.0,
                white_ceiling: 1.0,
                red_gain: 1.02,
                green_gain: 1.02,
                blue_gain: 1.0,
            },
            eq_preset: "fps".into(),
            kb_brightness: 3,
            auto_open_tabs: false,
            tabs: vec![],
        },
        PerfScenario {
            id: "coding".into(),
            name: "Lập trình".into(),
            subtitle: "Cân bằng · Code 5900K".into(),
            icon: "code".into(),
            hotkey_slot: 2,
            power_profile: 1,
            governor: "schedutil".into(),
            turbo_boost: true,
            max_cpu_pct: 100,
            refresh_hz: 144,
            brightness: 78,
            color: ColorGradeParams {
                preset_id: "coding".into(),
                kelvin: 5900,
                gamma: 0.99,
                contrast: 1.0,
                black_lift: 0.0,
                filmic_s_curve: 0.0,
                white_ceiling: 0.96,
                red_gain: 1.0,
                green_gain: 1.0,
                blue_gain: 0.98,
            },
            eq_preset: "flat".into(),
            kb_brightness: 2,
            auto_open_tabs: false,
            tabs: vec![TabLinkItem {
                title: "GitHub".into(),
                url: "https://github.com".into(),
                enabled: true,
            }],
        },
        PerfScenario {
            id: "research".into(),
            name: "Học tập".into(),
            subtitle: "Tiết kiệm · Giấy ấm 4800K".into(),
            icon: "book".into(),
            hotkey_slot: 3,
            power_profile: 0,
            governor: "powersave".into(),
            turbo_boost: false,
            max_cpu_pct: 80,
            refresh_hz: 60,
            brightness: 70,
            color: ColorGradeParams {
                preset_id: "research".into(),
                kelvin: 4800,
                gamma: 0.98,
                contrast: 0.96,
                black_lift: 0.0,
                filmic_s_curve: 0.0,
                white_ceiling: 0.93,
                red_gain: 1.0,
                green_gain: 0.99,
                blue_gain: 0.96,
            },
            eq_preset: "voice".into(),
            kb_brightness: 1,
            auto_open_tabs: false,
            tabs: vec![],
        },
        PerfScenario {
            id: "relax".into(),
            name: "Thư giãn".into(),
            subtitle: "Êm ái · Đọc đêm 3400K".into(),
            icon: "coffee".into(),
            hotkey_slot: 4,
            power_profile: 0,
            governor: "powersave".into(),
            turbo_boost: false,
            max_cpu_pct: 70,
            refresh_hz: 60,
            brightness: 58,
            color: ColorGradeParams {
                preset_id: "night_book".into(),
                kelvin: 3400,
                gamma: 0.95,
                contrast: 0.95,
                black_lift: 0.0,
                filmic_s_curve: 0.0,
                white_ceiling: 0.88,
                red_gain: 1.0,
                green_gain: 0.97,
                blue_gain: 0.92,
            },
            eq_preset: "night".into(),
            kb_brightness: 1,
            auto_open_tabs: false,
            tabs: vec![TabLinkItem {
                title: "YouTube".into(),
                url: "https://www.youtube.com".into(),
                enabled: true,
            }],
        },
        PerfScenario {
            id: "cinema".into(),
            name: "Xem phim".into(),
            subtitle: "Cinema D65 · Âm thanh phim".into(),
            icon: "film".into(),
            hotkey_slot: 5,
            power_profile: 1,
            governor: "schedutil".into(),
            turbo_boost: false,
            max_cpu_pct: 85,
            refresh_hz: 60,
            brightness: 82,
            color: ColorGradeParams {
                preset_id: "cinema".into(),
                kelvin: 6400,
                gamma: 0.96,
                contrast: 1.08,
                black_lift: 0.0,
                filmic_s_curve: 0.45,
                white_ceiling: 0.98,
                red_gain: 1.01,
                green_gain: 1.0,
                blue_gain: 0.98,
            },
            eq_preset: "cinema".into(),
            kb_brightness: 0,
            auto_open_tabs: false,
            tabs: vec![],
        },
    ]
}

impl Default for LinuxPerfConfig {
    fn default() -> Self {
        Self {
            active_scenario_id: "coding".into(),
            power_profile: 1,
            governor: "schedutil".into(),
            turbo_boost: true,
            max_cpu_pct: 100,
            battery_limit: 80,
            thermal_policy: ThermalPolicy::default(),
            color: ColorGradeParams::default(),
            keyboard: KeyboardBacklightConfig::default(),
            auto_switch_games: false,
            restore_after_game: true,
            game_processes: vec![
                "cs2".into(),
                "dota2".into(),
                "wine64-preloader".into(),
                "lutris".into(),
                "steam".into(),
            ],
            eq_preset: "flat".into(),
            eq_bands_db: [0.0; 10],
            scenarios: default_scenarios(),
        }
    }
}

fn perf_config_path() -> PathBuf {
    let dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("aether-debian");
    let _ = fs::create_dir_all(&dir);
    dir.join("perf_config.json")
}

pub fn load_perf_config() -> LinuxPerfConfig {
    fs::read_to_string(perf_config_path())
        .ok()
        .and_then(|s| serde_json::from_str::<LinuxPerfConfig>(&s).ok())
        .unwrap_or_default()
}

pub fn save_perf_config(cfg: &LinuxPerfConfig) -> Result<(), String> {
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(perf_config_path(), json).map_err(|e| e.to_string())
}

pub fn primary_xrandr_output() -> Option<String> {
    let out = Command::new("xrandr").arg("--query").output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut first_connected = None;
    for line in text.lines() {
        if line.contains(" connected") {
            let name = line.split_whitespace().next()?.to_string();
            if line.contains(" primary ") {
                return Some(name);
            }
            if first_connected.is_none() {
                first_connected = Some(name);
            }
        }
    }
    first_connected
}

pub fn read_xrandr_refresh_rates() -> (u32, Vec<u32>) {
    let Ok(out) = Command::new("xrandr").arg("--query").output() else {
        return (60, vec![60]);
    };
    if !out.status.success() {
        return (60, vec![60]);
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut in_connected = false;
    let mut current_hz = 60u32;
    let mut rates = Vec::new();

    for line in text.lines() {
        if !line.starts_with(' ') && !line.starts_with('\t') {
            in_connected = line.contains(" connected");
            continue;
        }
        if !in_connected {
            continue;
        }
        // Only read refresh rates on the active resolution line (marked with `*`)
        if line.contains('*') {
            for tok in line.split_whitespace().skip(1) {
                let is_cur = tok.contains('*');
                let num_s = tok.trim_end_matches(|c| c == '*' || c == '+');
                if let Ok(val) = num_s.parse::<f64>() {
                    let hz = val.round() as u32;
                    if hz >= 30 && hz <= 360 {
                        if !rates.contains(&hz) {
                            rates.push(hz);
                        }
                        if is_cur {
                            current_hz = hz;
                        }
                    }
                }
            }
            break;
        }
    }

    if rates.is_empty() {
        rates.push(current_hz);
    }
    rates.sort_unstable();
    (current_hz, rates)
}

pub fn set_display_refresh_rate_linux(hz: u32) -> Result<u32, String> {
    if let Some(output) = primary_xrandr_output() {
        let _ = Command::new("xrandr")
            .args(["--output", &output, "--rate", &hz.to_string()])
            .output();
    }
    Ok(hz)
}

/// Converts Kelvin color temperature (2700K..9000K) to normalized RGB multipliers.
pub fn kelvin_to_rgb(kelvin: u32) -> (f64, f64, f64) {
    let temp = (kelvin.clamp(2700, 9000) as f64) / 100.0;
    let r = if temp <= 66.0 {
        255.0
    } else {
        (329.698727446 * (temp - 60.0).powf(-0.1332047592)).clamp(0.0, 255.0)
    };
    let g = if temp <= 66.0 {
        (99.4708025861 * temp.ln() - 161.1195681661).clamp(0.0, 255.0)
    } else {
        (288.1221695283 * (temp - 60.0).powf(-0.0755148492)).clamp(0.0, 255.0)
    };
    let b = if temp >= 66.0 {
        255.0
    } else if temp <= 19.0 {
        0.0
    } else {
        (138.5177312231 * (temp - 10.0).ln() - 305.0447927307).clamp(0.0, 255.0)
    };
    (r / 255.0, g / 255.0, b / 255.0)
}

pub fn apply_color_grade_linux(params: &ColorGradeParams) -> Result<(), String> {
    let (kr, kg, kb) = kelvin_to_rgb(params.kelvin);
    let gamma_scale = params.gamma.clamp(0.65, 1.45);
    let r = (kr * params.red_gain * gamma_scale).clamp(0.4, 1.6);
    let g = (kg * params.green_gain * gamma_scale).clamp(0.4, 1.6);
    let b = (kb * params.blue_gain * gamma_scale).clamp(0.4, 1.6);
    let bright = params.white_ceiling.clamp(0.55, 1.0);

    if let Some(output) = primary_xrandr_output() {
        let _ = Command::new("xrandr")
            .args([
                "--output",
                &output,
                "--gamma",
                &format!("{:.3}:{:.3}:{:.3}", r, g, b),
                "--brightness",
                &format!("{:.3}", bright),
            ])
            .output();
    }
    Ok(())
}

pub fn reset_xrandr_gamma_linux() {
    let _ = apply_color_grade_linux(&ColorGradeParams::default());
}

fn read_cpu_temp_linux() -> f64 {
    if let Ok(entries) = fs::read_dir("/sys/class/hwmon") {
        for ent in entries.flatten() {
            let p = ent.path();
            let name = fs::read_to_string(p.join("name"))
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase();
            if matches!(
                name.as_str(),
                "coretemp" | "k10temp" | "zenpower" | "x86_pkg_temp" | "acpitz"
            ) {
                if let Ok(raw) = fs::read_to_string(p.join("temp1_input")) {
                    if let Ok(mc) = raw.trim().parse::<f64>() {
                        if mc > 1000.0 {
                            return (mc / 1000.0 * 10.0).round() / 10.0;
                        }
                    }
                }
            }
        }
    }
    if let Ok(entries) = fs::read_dir("/sys/class/thermal") {
        for ent in entries.flatten() {
            let p = ent.path();
            if let Ok(raw) = fs::read_to_string(p.join("temp")) {
                if let Ok(mc) = raw.trim().parse::<f64>() {
                    if mc > 1000.0 && mc < 130_000.0 {
                        return (mc / 1000.0 * 10.0).round() / 10.0;
                    }
                }
            }
        }
    }
    0.0
}

fn read_gpu_metrics_linux() -> (String, f64, f64) {
    // 1. Optional NVIDIA GPU via nvidia-smi
    if let Ok(out) = Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,temperature.gpu,power.draw",
            "--format=csv,noheader,nounits",
        ])
        .output()
    {
        if out.status.success() {
            let txt = String::from_utf8_lossy(&out.stdout);
            if let Some(first) = txt.lines().next() {
                let cols: Vec<&str> = first.split(',').map(|s| s.trim()).collect();
                if cols.len() >= 3 {
                    let name = cols[0].to_string();
                    let temp = cols[1].parse::<f64>().unwrap_or(0.0);
                    let power = cols[2].parse::<f64>().unwrap_or(0.0);
                    return (name, temp, power);
                }
            }
        }
    }
    // 2. Universal AMD / Intel DRM hwmon
    if let Ok(entries) = fs::read_dir("/sys/class/hwmon") {
        for ent in entries.flatten() {
            let p = ent.path();
            let name = fs::read_to_string(p.join("name"))
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase();
            if name.contains("amdgpu") || name.contains("nouveau") || name.contains("i915") || name.contains("xe") {
                let temp = fs::read_to_string(p.join("temp1_input"))
                    .ok()
                    .and_then(|s| s.trim().parse::<f64>().ok())
                    .map(|v| (v / 1000.0 * 10.0).round() / 10.0)
                    .unwrap_or(0.0);
                let power = fs::read_to_string(p.join("power1_average"))
                    .ok()
                    .and_then(|s| s.trim().parse::<f64>().ok())
                    .map(|v| (v / 1_000_000.0 * 10.0).round() / 10.0)
                    .unwrap_or(0.0);
                return (name.to_uppercase(), temp, power);
            }
        }
    }
    ("GPU Tích hợp".into(), 0.0, 0.0)
}

fn read_fan_rpm_linux() -> i32 {
    if let Ok(entries) = fs::read_dir("/sys/class/hwmon") {
        for ent in entries.flatten() {
            let p = ent.path().join("fan1_input");
            if let Ok(raw) = fs::read_to_string(&p) {
                if let Ok(rpm) = raw.trim().parse::<i32>() {
                    return rpm;
                }
            }
        }
    }
    -1
}

fn read_battery_linux() -> (bool, bool, u8, bool) {
    let dir = PathBuf::from("/sys/class/power_supply");
    if let Ok(entries) = fs::read_dir(&dir) {
        for ent in entries.flatten() {
            let name = ent.file_name().to_string_lossy().to_string();
            if name.starts_with("BAT") {
                let p = ent.path();
                let pct = fs::read_to_string(p.join("capacity"))
                    .ok()
                    .and_then(|s| s.trim().parse::<u8>().ok())
                    .unwrap_or(100)
                    .min(100);
                let status = fs::read_to_string(p.join("status"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                let charging = status == "charging" || status == "full";
                let supports_limit = p.join("charge_control_end_threshold").exists();
                return (true, supports_limit, pct, charging);
            }
        }
    }
    (false, false, 100, true)
}

fn find_kbd_backlight_sysfs() -> Option<PathBuf> {
    let entries = fs::read_dir("/sys/class/leds").ok()?;
    for ent in entries.flatten() {
        let name = ent.file_name().to_string_lossy().to_ascii_lowercase();
        if name.contains("kbd_backlight") {
            return Some(ent.path());
        }
    }
    None
}

fn read_cpu_governor_linux() -> String {
    fs::read_to_string("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor")
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| "schedutil".into())
}

fn apply_power_profile_linux(profile: u8) {
    let p_str = match profile {
        0 => "power-saver",
        2 => "performance",
        _ => "balanced",
    };
    let _ = Command::new("powerprofilesctl")
        .args(["set", p_str])
        .output();
}

fn apply_cpu_tuning_linux(governor: &str, turbo_boost: bool, max_cpu_pct: u8, battery_limit: u8) {
    // 1. CPU Governor (if user/polkit permits)
    if let Ok(entries) = fs::read_dir("/sys/devices/system/cpu") {
        for ent in entries.flatten() {
            let name = ent.file_name().to_string_lossy().to_string();
            if name.starts_with("cpu") && name[3..].chars().all(|c| c.is_ascii_digit()) {
                let gov_path = ent.path().join("cpufreq/scaling_governor");
                if gov_path.exists() {
                    let _ = fs::write(gov_path, governor);
                }
            }
        }
    }
    // 2. Intel / AMD Turbo Boost
    let intel_no_turbo = PathBuf::from("/sys/devices/system/cpu/intel_pstate/no_turbo");
    if intel_no_turbo.exists() {
        let _ = fs::write(&intel_no_turbo, if turbo_boost { "0" } else { "1" });
    }
    let amd_boost = PathBuf::from("/sys/devices/system/cpu/cpufreq/boost");
    if amd_boost.exists() {
        let _ = fs::write(&amd_boost, if turbo_boost { "1" } else { "0" });
    }
    let intel_max_pct = PathBuf::from("/sys/devices/system/cpu/intel_pstate/max_perf_pct");
    if intel_max_pct.exists() {
        let _ = fs::write(&intel_max_pct, max_cpu_pct.clamp(30, 100).to_string());
    }
    // 3. Universal Linux Battery Charge Threshold (ThinkPad, Dell, ASUS, LG, Huawei, etc.)
    if let Ok(entries) = fs::read_dir("/sys/class/power_supply") {
        for ent in entries.flatten() {
            let thresh = ent.path().join("charge_control_end_threshold");
            if thresh.exists() {
                let _ = fs::write(thresh, battery_limit.clamp(50, 100).to_string());
            }
        }
    }
}

fn apply_kbd_backlight_linux(level: u8) {
    let clamped = level.min(3);
    if let Some(dir) = find_kbd_backlight_sysfs() {
        let max_v = fs::read_to_string(dir.join("max_brightness"))
            .ok()
            .and_then(|s| s.trim().parse::<u32>().ok())
            .unwrap_or(3)
            .max(1);
        let target = ((clamped as f64 / 3.0) * max_v as f64).round() as u32;
        if fs::write(dir.join("brightness"), target.to_string()).is_err() {
            let _ = Command::new("brightnessctl")
                .args(["--device=*kbd_backlight*", "set", &target.to_string()])
                .output();
        }
    }
}

pub struct PerfInner {
    pub config: LinuxPerfConfig,
    pub auto_switched_game: Option<String>,
    pub prev_scenario_before_game: Option<String>,
}

#[derive(Clone)]
pub struct LinuxPerfState(pub Arc<Mutex<PerfInner>>);

impl LinuxPerfState {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(PerfInner {
            config: load_perf_config(),
            auto_switched_game: None,
            prev_scenario_before_game: None,
        })))
    }

    pub fn get_config(&self) -> LinuxPerfConfig {
        self.0
            .lock()
            .map(|g| g.config.clone())
            .unwrap_or_default()
    }

    pub fn get_telemetry(&self) -> LinuxPerfTelemetry {
        let (cfg, game) = self
            .0
            .lock()
            .map(|g| (g.config.clone(), g.auto_switched_game.clone()))
            .unwrap_or_else(|_| (LinuxPerfConfig::default(), None));

        let cpu_model = fs::read_to_string("/proc/cpuinfo")
            .ok()
            .and_then(|txt| {
                txt.lines()
                    .find(|l| l.starts_with("model name"))
                    .and_then(|l| l.split_once(':'))
                    .map(|(_, v)| v.trim().to_string())
            })
            .unwrap_or_else(|| "Linux CPU".into());

        let cpu_temp_c = read_cpu_temp_linux();
        let cpu_governor = read_cpu_governor_linux();
        let (gpu_name, gpu_temp_c, gpu_power_w) = read_gpu_metrics_linux();
        let fan_rpm = read_fan_rpm_linux();
        let (has_battery, supports_charge_limit, battery_percent, is_charging) =
            read_battery_linux();
        let (refresh_hz, supported_hz) = read_xrandr_refresh_rates();
        let brightness = crate::quick_controls::get_brightness_linux().unwrap_or(80);
        let has_kbd_backlight = find_kbd_backlight_sysfs().is_some();

        LinuxPerfTelemetry {
            cpu_model,
            cpu_temp_c,
            cpu_governor,
            gpu_name,
            gpu_temp_c,
            gpu_power_w,
            fan_rpm,
            has_battery,
            supports_charge_limit,
            battery_percent,
            is_charging,
            refresh_hz,
            supported_hz,
            brightness,
            has_kbd_backlight,
            active_power_profile: cfg.power_profile,
            active_scenario_id: cfg.active_scenario_id,
            auto_switched_game: game,
        }
    }

    pub fn apply_scenario(&self, scenario_id: &str) -> Result<LinuxPerfConfig, String> {
        let sc = {
            let g = self.0.lock().map_err(|_| "Lock error")?;
            g.config
                .scenarios
                .iter()
                .find(|s| s.id == scenario_id)
                .cloned()
                .ok_or_else(|| format!("Không tìm thấy kịch bản: {}", scenario_id))?
        };

        apply_power_profile_linux(sc.power_profile);
        apply_cpu_tuning_linux(&sc.governor, sc.turbo_boost, sc.max_cpu_pct, self.get_config().battery_limit);
        let _ = set_display_refresh_rate_linux(sc.refresh_hz);
        let _ = crate::quick_controls::set_brightness_linux(sc.brightness);
        let _ = apply_color_grade_linux(&sc.color);
        apply_kbd_backlight_linux(sc.kb_brightness);

        if sc.auto_open_tabs {
            let _ = self.open_scenario_tabs(&sc.id);
        }

        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.active_scenario_id = sc.id;
        g.config.power_profile = sc.power_profile;
        g.config.governor = sc.governor;
        g.config.turbo_boost = sc.turbo_boost;
        g.config.max_cpu_pct = sc.max_cpu_pct;
        g.config.color = sc.color;
        g.config.eq_preset = sc.eq_preset;
        g.config.keyboard.brightness = sc.kb_brightness;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn set_power_profile(&self, profile: u8) -> Result<LinuxPerfConfig, String> {
        let clamped = profile.min(2);
        apply_power_profile_linux(clamped);
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.power_profile = clamped;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn set_power_tuning(
        &self,
        governor: String,
        turbo_boost: bool,
        max_cpu_pct: u8,
        battery_limit: u8,
    ) -> Result<LinuxPerfConfig, String> {
        let pct = max_cpu_pct.clamp(30, 100);
        let lim = battery_limit.clamp(50, 100);
        apply_cpu_tuning_linux(&governor, turbo_boost, pct, lim);
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.governor = governor;
        g.config.turbo_boost = turbo_boost;
        g.config.max_cpu_pct = pct;
        g.config.battery_limit = lim;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn set_thermal_policy(&self, policy: ThermalPolicy) -> Result<LinuxPerfConfig, String> {
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.thermal_policy = policy;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn apply_color_grade(&self, params: ColorGradeParams) -> Result<LinuxPerfConfig, String> {
        apply_color_grade_linux(&params)?;
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.color = params;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn reset_color_grade(&self) -> Result<LinuxPerfConfig, String> {
        self.apply_color_grade(ColorGradeParams::default())
    }

    pub fn apply_keyboard(&self, kb: KeyboardBacklightConfig) -> Result<LinuxPerfConfig, String> {
        apply_kbd_backlight_linux(kb.brightness);
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.keyboard = kb;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn open_scenario_tabs(&self, scenario_id: &str) -> Result<usize, String> {
        let tabs = {
            let g = self.0.lock().map_err(|_| "Lock error")?;
            g.config
                .scenarios
                .iter()
                .find(|s| s.id == scenario_id)
                .map(|s| s.tabs.clone())
                .unwrap_or_default()
        };
        let mut opened = 0usize;
        for t in tabs {
            if t.enabled && !t.url.trim().is_empty() {
                if Command::new("xdg-open").arg(t.url.trim()).spawn().is_ok() {
                    opened += 1;
                }
            }
        }
        Ok(opened)
    }

    pub fn save_automation_and_tabs(
        &self,
        scenario_id: String,
        auto_open_tabs: bool,
        tabs: Vec<TabLinkItem>,
        auto_switch_games: bool,
        restore_after_game: bool,
        game_processes: Vec<String>,
    ) -> Result<LinuxPerfConfig, String> {
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        if let Some(sc) = g.config.scenarios.iter_mut().find(|s| s.id == scenario_id) {
            sc.auto_open_tabs = auto_open_tabs;
            sc.tabs = tabs;
        }
        g.config.auto_switch_games = auto_switch_games;
        g.config.restore_after_game = restore_after_game;
        g.config.game_processes = game_processes;
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn upsert_custom_scenario(&self, scenario: PerfScenario) -> Result<LinuxPerfConfig, String> {
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        if let Some(existing) = g.config.scenarios.iter_mut().find(|s| s.id == scenario.id) {
            *existing = scenario;
        } else {
            g.config.scenarios.push(scenario);
        }
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn delete_custom_scenario(&self, id: &str) -> Result<LinuxPerfConfig, String> {
        let mut g = self.0.lock().map_err(|_| "Lock error")?;
        g.config.scenarios.retain(|s| s.id != id);
        let _ = save_perf_config(&g.config);
        Ok(g.config.clone())
    }

    pub fn spawn_background_loops(&self) {
        let st = self.clone();
        std::thread::spawn(move || {
            let mut sys = System::new();
            loop {
                std::thread::sleep(std::time::Duration::from_secs(4));
                let cfg = st.get_config();
                if !cfg.auto_switch_games || cfg.game_processes.is_empty() {
                    continue;
                }
                sys.refresh_processes(ProcessesToUpdate::All, false);
                let found_game = sys.processes().values().find_map(|p| {
                    let pname = p.name().to_string_lossy().to_ascii_lowercase();
                    cfg.game_processes
                        .iter()
                        .find(|g| !g.is_empty() && pname == g.to_ascii_lowercase())
                        .cloned()
                });

                let cur_game = st.0.lock().ok().and_then(|g| g.auto_switched_game.clone());
                if let Some(gname) = found_game {
                    if cur_game.is_none() {
                        if let Ok(mut guard) = st.0.lock() {
                            guard.prev_scenario_before_game = Some(guard.config.active_scenario_id.clone());
                            guard.auto_switched_game = Some(gname);
                        }
                        let _ = st.apply_scenario("gaming");
                    }
                } else if cur_game.is_some() {
                    let prev = st.0.lock().ok().and_then(|mut g| {
                        g.auto_switched_game = None;
                        g.prev_scenario_before_game.take()
                    });
                    if cfg.restore_after_game {
                        if let Some(prev_id) = prev {
                            let _ = st.apply_scenario(&prev_id);
                        }
                    }
                }
            }
        });
    }
}
