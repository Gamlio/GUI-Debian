//! Universal Debian PipeWire / PulseAudio Mixer & EasyEffects EQ Studio

use crate::quick_controls::{list_audio_sinks_linux, AudioDeviceItem};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppAudioSessionItem {
    pub pid: u32,
    pub sink_input_id: u32,
    pub name: String,
    pub volume_percent: u8,
    pub muted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStudioSnapshot {
    pub master_volume: u8,
    pub master_muted: bool,
    pub balance: f32,
    pub peak_left: f32,
    pub peak_right: f32,
    pub mic_volume: u8,
    pub mic_muted: bool,
    pub default_mic_id: String,
    pub mics: Vec<AudioDeviceItem>,
    pub outputs: Vec<AudioDeviceItem>,
    pub sessions: Vec<AppAudioSessionItem>,
    pub eq_apo_installed: bool,
}

fn parse_first_pct(text: &str) -> u8 {
    for tok in text.split_whitespace() {
        if let Some(n) = tok.strip_suffix('%') {
            if let Ok(v) = n.parse::<u16>() {
                return v.min(100) as u8;
            }
        }
    }
    50
}

fn list_audio_mics_linux() -> (String, Vec<AudioDeviceItem>) {
    let default_src = Command::new("pactl")
        .args(["get-default-source"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();

    let mut mics = Vec::new();
    if let Ok(out) = Command::new("pactl").args(["list", "sources"]).output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut cur_name = String::new();
            let mut cur_desc = String::new();
            let push_one = |mics: &mut Vec<AudioDeviceItem>, name: &str, desc: &str| {
                if !name.is_empty() && !name.ends_with(".monitor") {
                    mics.push(AudioDeviceItem {
                        is_default: name == default_src,
                        name: if desc.is_empty() { name.to_string() } else { desc.to_string() },
                        id: name.to_string(),
                    });
                }
            };
            for line in text.lines() {
                let t = line.trim();
                if t.starts_with("Source #") {
                    push_one(&mut mics, &cur_name, &cur_desc);
                    cur_name.clear();
                    cur_desc.clear();
                } else if let Some(v) = t.strip_prefix("Name:") {
                    cur_name = v.trim().to_string();
                } else if let Some(v) = t.strip_prefix("Description:") {
                    cur_desc = v.trim().to_string();
                }
            }
            push_one(&mut mics, &cur_name, &cur_desc);
        }
    }
    (default_src, mics)
}

fn list_sink_inputs_linux() -> Vec<AppAudioSessionItem> {
    let mut sessions = Vec::new();
    let Ok(out) = Command::new("pactl").args(["list", "sink-inputs"]).output() else {
        return sessions;
    };
    if !out.status.success() {
        return sessions;
    }

    let text = String::from_utf8_lossy(&out.stdout);
    let mut cur_id: Option<u32> = None;
    let mut cur_pid = 0u32;
    let mut cur_name = String::new();
    let mut cur_vol = 100u8;
    let mut cur_muted = false;

    let flush = |sessions: &mut Vec<AppAudioSessionItem>,
                 id: Option<u32>,
                 pid: u32,
                 name: &str,
                 vol: u8,
                 muted: bool| {
        if let Some(sid) = id {
            let label = if name.is_empty() {
                format!("App #{}", sid)
            } else {
                name.to_string()
            };
            sessions.push(AppAudioSessionItem {
                pid: if pid > 0 { pid } else { sid },
                sink_input_id: sid,
                name: label,
                volume_percent: vol,
                muted,
            });
        }
    };

    for line in text.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("Sink Input #") {
            flush(&mut sessions, cur_id, cur_pid, &cur_name, cur_vol, cur_muted);
            cur_id = rest.trim().parse::<u32>().ok();
            cur_pid = 0;
            cur_name.clear();
            cur_vol = 100;
            cur_muted = false;
        } else if let Some(v) = t.strip_prefix("Mute:") {
            cur_muted = v.trim().eq_ignore_ascii_case("yes");
        } else if t.starts_with("Volume:") {
            cur_vol = parse_first_pct(t);
        } else if let Some(v) = t.strip_prefix("application.name =") {
            cur_name = v.trim().trim_matches('"').to_string();
        } else if let Some(v) = t.strip_prefix("application.process.id =") {
            cur_pid = v.trim().trim_matches('"').parse::<u32>().unwrap_or(0);
        }
    }
    flush(&mut sessions, cur_id, cur_pid, &cur_name, cur_vol, cur_muted);
    sessions
}

pub fn get_audio_studio_snapshot_linux() -> Result<AudioStudioSnapshot, String> {
    let master_volume = Command::new("pactl")
        .args(["get-sink-volume", "@DEFAULT_SINK@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| parse_first_pct(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or(50);

    let master_muted = Command::new("pactl")
        .args(["get-sink-mute", "@DEFAULT_SINK@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).contains("yes"))
        .unwrap_or(false);

    let mic_volume = Command::new("pactl")
        .args(["get-source-volume", "@DEFAULT_SOURCE@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| parse_first_pct(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or(75);

    let mic_muted = Command::new("pactl")
        .args(["get-source-mute", "@DEFAULT_SOURCE@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).contains("yes"))
        .unwrap_or(false);

    let (_, outputs) = list_audio_sinks_linux();
    let (default_mic_id, mics) = list_audio_mics_linux();
    let sessions = list_sink_inputs_linux();
    let eq_installed = Command::new("which")
        .arg("easyeffects")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);

    Ok(AudioStudioSnapshot {
        master_volume,
        master_muted,
        balance: 0.0,
        peak_left: if master_muted { 0.0 } else { (master_volume as f32 / 100.0) * 0.45 },
        peak_right: if master_muted { 0.0 } else { (master_volume as f32 / 100.0) * 0.43 },
        mic_volume,
        mic_muted,
        default_mic_id,
        mics,
        outputs,
        sessions,
        eq_apo_installed: eq_installed,
    })
}

pub fn set_channel_balance_linux(balance: f32) -> Result<(), String> {
    let b = balance.clamp(-1.0, 1.0);
    let base = Command::new("pactl")
        .args(["get-sink-volume", "@DEFAULT_SINK@"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| parse_first_pct(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or(70) as f32;
    let left = (base * if b > 0.0 { 1.0 - b } else { 1.0 }).round().clamp(0.0, 100.0) as u8;
    let right = (base * if b < 0.0 { 1.0 + b } else { 1.0 }).round().clamp(0.0, 100.0) as u8;
    let _ = Command::new("pactl")
        .args([
            "set-sink-volume",
            "@DEFAULT_SINK@",
            &format!("{}%", left),
            &format!("{}%", right),
        ])
        .output();
    Ok(())
}

pub fn set_mic_state_linux(volume: Option<u8>, mute: Option<bool>) -> Result<(), String> {
    if let Some(v) = volume {
        let _ = Command::new("pactl")
            .args(["set-source-volume", "@DEFAULT_SOURCE@", &format!("{}%", v.min(100))])
            .output();
    }
    if let Some(m) = mute {
        let _ = Command::new("pactl")
            .args(["set-source-mute", "@DEFAULT_SOURCE@", if m { "1" } else { "0" }])
            .output();
    }
    Ok(())
}

pub fn set_app_session_audio_linux(
    sink_input_id: u32,
    volume: Option<u8>,
    mute: Option<bool>,
) -> Result<(), String> {
    let id_s = sink_input_id.to_string();
    if let Some(v) = volume {
        let _ = Command::new("pactl")
            .args(["set-sink-input-volume", &id_s, &format!("{}%", v.min(100))])
            .output();
    }
    if let Some(m) = mute {
        let _ = Command::new("pactl")
            .args(["set-sink-input-mute", &id_s, if m { "1" } else { "0" }])
            .output();
    }
    Ok(())
}

pub fn write_eq_preset_linux(bands_db: &[f64; 10]) -> Result<bool, String> {
    let dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("easyeffects")
        .join("output");
    let _ = fs::create_dir_all(&dir);
    let freqs = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
    let mut band_map = serde_json::Map::new();
    for (i, freq) in freqs.iter().enumerate() {
        band_map.insert(
            format!("band{}", i),
            serde_json::json!({
                "frequency": freq,
                "gain": bands_db[i].clamp(-12.0, 12.0),
                "mode": "RLC (BT)",
                "q": 1.4,
                "type": "Bell"
            }),
        );
    }
    let preset = serde_json::json!({
        "output": {
            "blocklist": [],
            "equalizer#0": {
                "bypass": false,
                "input-gain": 0.0,
                "output-gain": 0.0,
                "num-bands": 10,
                "left": band_map,
                "right": band_map
            },
            "plugins_order": ["equalizer#0"]
        }
    });
    let file_path = dir.join("Aether-EQ.json");
    fs::write(&file_path, serde_json::to_string_pretty(&preset).unwrap_or_default())
        .map_err(|e| format!("Không thể ghi cấu hình EasyEffects: {}", e))?;
    let _ = Command::new("easyeffects").args(["-l", "Aether-EQ"]).spawn();
    Ok(true)
}
