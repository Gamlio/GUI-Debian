//! Secure owner-only (0600) Unix Domain Socket IPC + Single-Instance Controller for Aether Debian.
//!
//! Eliminates flaky `xdotool key` modifier collisions on Openbox X11:
//! - Solo Super (via xcape -> A-F12) runs `aether-debian --toggle-spotlight` -> 0ms Spotlight toggle!
//! - Super+L runs `aether-debian --lock` -> 0ms PAM Lock Curtain!
//! - Super+I runs `aether-debian --open-settings` -> 0ms System Settings Hub!
//! - Super+P runs `aether-debian --toggle-perf` -> 0ms Perf Bento!
//! - Clicking the Aether app launcher while already running focuses the existing window cleanly
//!   instead of spawning duplicate Docks/Clocks.

use crate::shell_hud::{
    focus_main_and_switch, log_line, set_lock_curtain_visible, toggle_perf_bento,
    toggle_spotlight_from_hotkey,
};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::time::Duration;
use tauri::AppHandle;

pub fn socket_path() -> PathBuf {
    if let Ok(runtime) = std::env::var("XDG_RUNTIME_DIR") {
        let p = PathBuf::from(runtime);
        if p.is_dir() {
            return p.join("aether-debian.sock");
        }
    }
    let uid = std::env::var("USER").unwrap_or_else(|_| "user".into());
    let clean_uid: String = uid
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(32)
        .collect();
    PathBuf::from(format!("/tmp/aether-debian-{}.sock", clean_uid))
}

/// Parses CLI control flags (`--toggle-spotlight`, `--lock`, `--open-settings`, `--toggle-perf`, `--focus-main`).
pub fn parse_cli_ipc_command(args: &[String]) -> Option<String> {
    for arg in args.iter().skip(1) {
        if arg == "--toggle-spotlight" {
            return Some("toggle-spotlight".into());
        }
        if arg == "--lock" {
            return Some("lock".into());
        }
        if arg == "--toggle-perf" {
            return Some("toggle-perf".into());
        }
        if arg == "--open-settings" {
            return Some("focus:settings".into());
        }
        if let Some(tab) = arg.strip_prefix("--open-settings=") {
            if !tab.is_empty()
                && tab.len() <= 24
                && tab.chars().all(|c| c.is_ascii_lowercase())
            {
                return Some(format!("focus:settings:{}", tab));
            }
            return Some("focus:settings".into());
        }
        if arg == "--focus-main" {
            return Some("focus:explorer".into());
        }
    }
    None
}

/// Tries to deliver a control command to an already-running `aether-debian` instance.
/// Returns `Ok(true)` if delivered (caller should exit immediately), `Ok(false)` if no running daemon.
pub fn try_send_to_running_instance(cmd: &str) -> bool {
    let sock = socket_path();
    let Ok(mut stream) = UnixStream::connect(&sock) else {
        return false;
    };
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    if writeln!(stream, "{}", cmd).is_err() {
        return false;
    }
    let _ = stream.flush();
    true
}

/// Called at the very start of `run()` before initializing Tauri/WebKitGTK.
/// Returns `true` if the command was handed off to an already-running instance and this process should exit.
pub fn handle_cli_or_single_instance() -> bool {
    let args: Vec<String> = std::env::args().collect();
    let is_startup = args.iter().any(|a| a == "--startup");

    if let Some(cmd) = parse_cli_ipc_command(&args) {
        if try_send_to_running_instance(&cmd) {
            return true;
        }
        // If no daemon running yet and user only asked to toggle/lock, don't spawn a full GUI unless opening settings/main
        if matches!(cmd.as_str(), "toggle-spotlight" | "lock" | "toggle-perf") {
            return true;
        }
        return false;
    }

    // Single-instance guard: if another instance is already listening, focus it instead of creating duplicate HUDs!
    if !is_startup && try_send_to_running_instance("focus:explorer") {
        return true;
    }

    false
}

/// Starts the secure owner-only (`0600`) Unix Domain Socket listener inside the main running instance.
pub fn start_ipc_server(app: AppHandle) {
    std::thread::spawn(move || {
        let sock = socket_path();
        let _ = fs::remove_file(&sock);
        let listener = match UnixListener::bind(&sock) {
            Ok(l) => l,
            Err(e) => {
                log_line(&format!("IPC socket bind failed ({}): {}", sock.display(), e));
                return;
            }
        };
        let _ = fs::set_permissions(&sock, fs::Permissions::from_mode(0o600));
        log_line(&format!("IPC control socket active (0600): {}", sock.display()));

        for stream in listener.incoming().flatten() {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            if reader.read_line(&mut line).is_ok() {
                let cmd = line.trim().to_string();
                if cmd.is_empty() || cmd.len() > 64 {
                    continue;
                }
                dispatch_ipc_command(&app, &cmd);
            }
        }
    });
}

pub fn cleanup_ipc_socket() {
    let _ = fs::remove_file(socket_path());
}

fn dispatch_ipc_command(app: &AppHandle, cmd: &str) {
    log_line(&format!("IPC received: {}", cmd));
    let handle = app.clone();
    match cmd {
        "toggle-spotlight" => {
            let _ = app.run_on_main_thread(move || {
                let _ = toggle_spotlight_from_hotkey(&handle);
            });
        }
        "lock" => {
            let _ = app.run_on_main_thread(move || {
                set_lock_curtain_visible(&handle, true);
            });
        }
        "toggle-perf" => {
            let _ = app.run_on_main_thread(move || {
                let _ = toggle_perf_bento(&handle);
            });
        }
        other if other.starts_with("focus:") => {
            let target = other.trim_start_matches("focus:").to_string();
            let _ = app.run_on_main_thread(move || {
                let _ = focus_main_and_switch(&handle, target);
            });
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cli_ipc_command_parsing() {
        assert_eq!(
            parse_cli_ipc_command(&["aether-debian".into(), "--toggle-spotlight".into()]).as_deref(),
            Some("toggle-spotlight")
        );
        assert_eq!(
            parse_cli_ipc_command(&["aether-debian".into(), "--lock".into()]).as_deref(),
            Some("lock")
        );
        assert_eq!(
            parse_cli_ipc_command(&["aether-debian".into(), "--open-settings=security".into()])
                .as_deref(),
            Some("focus:settings:security")
        );
        // Reject malicious tab argument -> safely falls back to plain settings
        assert_eq!(
            parse_cli_ipc_command(&["aether-debian".into(), "--open-settings=sec;rm".into()])
                .as_deref(),
            Some("focus:settings")
        );
        assert_eq!(
            parse_cli_ipc_command(&["aether-debian".into(), "--startup".into()]),
            None
        );
    }

    #[test]
    fn test_unix_socket_0600_roundtrip() {
        let p = PathBuf::from(format!("/tmp/aether_ipc_unit_{}.sock", std::process::id()));
        let _ = fs::remove_file(&p);
        let listener = UnixListener::bind(&p).expect("bind test unix socket");
        fs::set_permissions(&p, fs::Permissions::from_mode(0o600)).expect("chmod 0600");
        let mode = fs::metadata(&p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "Socket MUST be owner-only 0600");

        let p_client = p.clone();
        let t = std::thread::spawn(move || {
            let mut s = UnixStream::connect(&p_client).unwrap();
            writeln!(s, "toggle-spotlight").unwrap();
        });
        let (stream, _) = listener.accept().unwrap();
        let mut line = String::new();
        BufReader::new(stream).read_line(&mut line).unwrap();
        assert_eq!(line.trim(), "toggle-spotlight");
        t.join().unwrap();
        let _ = fs::remove_file(&p);
    }
}
