use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::sync::Mutex;
use std::time::Instant;
use sysinfo::{Networks, Pid, ProcessesToUpdate, System};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryPoint {
    pub ts: i64,
    pub cpu_percent: f32,
    pub mem_percent: f32,
    pub net_rx_kbs: f64,
    pub net_tx_kbs: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortBinding {
    pub protocol: String,
    pub local_port: u16,
    pub state: String,
    pub pid: u32,
    pub process_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessEntry {
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub name: String,
    pub cpu_usage: f32,
    pub memory_bytes: u64,
    pub disk_read_bytes: u64,
    pub disk_written_bytes: u64,
    pub status: String,
    pub exe_path: String,
    pub ports: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSnapshot {
    pub host_name: String,
    pub os_version: String,
    pub cpu_brand: String,
    pub cpu_global: f32,
    pub cpu_cores: Vec<f32>,
    pub cpu_freq_mhz: u64,
    pub mem_total: u64,
    pub mem_used: u64,
    pub mem_available: u64,
    pub swap_total: u64,
    pub swap_used: u64,
    pub net_rx_kbs: f64,
    pub net_tx_kbs: f64,
    pub uptime_secs: u64,
    pub process_count: usize,
    pub processes: Vec<ProcessEntry>,
    pub ports: Vec<PortBinding>,
    pub history: Vec<TelemetryPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MiniTelemetry {
    pub cpu_percent: f32,
    pub mem_used_gb: f64,
    pub mem_total_gb: f64,
    pub mem_percent: f32,
    pub net_rx_kbs: f64,
    pub net_tx_kbs: f64,
    pub active_window: String,
}

pub struct MonitorInner {
    pub sys: System,
    pub networks: Networks,
    pub last_tick: Instant,
    pub history: VecDeque<TelemetryPoint>,
}

pub struct MonitorState(pub Mutex<MonitorInner>);

impl MonitorState {
    pub fn new() -> Self {
        let mut sys = System::new_all();
        sys.refresh_all();
        let networks = Networks::new_with_refreshed_list();
        Self(Mutex::new(MonitorInner {
            sys,
            networks,
            last_tick: Instant::now(),
            history: VecDeque::with_capacity(64),
        }))
    }
}

fn linux_tcp_state(hex: &str) -> &'static str {
    match hex {
        "01" => "ESTABLISHED",
        "02" => "SYN_SENT",
        "03" => "SYN_RECV",
        "04" => "FIN_WAIT1",
        "05" => "FIN_WAIT2",
        "06" => "TIME_WAIT",
        "07" => "CLOSE",
        "08" => "CLOSE_WAIT",
        "09" => "LAST_ACK",
        "0A" => "LISTEN",
        "0B" => "CLOSING",
        _ => "BOUND",
    }
}

/// Maps socket inode -> PID by scanning `/proc/<pid>/fd/*` symlinks (`socket:[12345]`).
fn map_socket_inodes_to_pids() -> HashMap<u64, u32> {
    let mut map = HashMap::new();
    let Ok(entries) = fs::read_dir("/proc") else {
        return map;
    };
    for ent in entries.flatten() {
        let fname = ent.file_name();
        let Ok(pid) = fname.to_string_lossy().parse::<u32>() else {
            continue;
        };
        let fd_dir = ent.path().join("fd");
        let Ok(fds) = fs::read_dir(fd_dir) else {
            continue;
        };
        for fd in fds.flatten() {
            if let Ok(link) = fs::read_link(fd.path()) {
                let s = link.to_string_lossy();
                if let Some(rest) = s.strip_prefix("socket:[") {
                    if let Some(num_str) = rest.strip_suffix(']') {
                        if let Ok(inode) = num_str.parse::<u64>() {
                            map.insert(inode, pid);
                        }
                    }
                }
            }
        }
    }
    map
}

/// Reads real Linux TCP/UDP sockets from `/proc/net/{tcp,tcp6,udp,udp6}` and maps them to PIDs.
pub fn collect_linux_ports(pid_names: &HashMap<u32, String>) -> Vec<PortBinding> {
    let inode_to_pid = map_socket_inodes_to_pids();
    let mut result = Vec::new();
    let mut seen = HashSet::<(String, u16, u32)>::new();

    let sources = [
        ("/proc/net/tcp", "TCP", true),
        ("/proc/net/tcp6", "TCP", true),
        ("/proc/net/udp", "UDP", false),
        ("/proc/net/udp6", "UDP", false),
    ];

    for (path, proto, is_tcp) in sources {
        let Ok(text) = fs::read_to_string(path) else {
            continue;
        };
        for line in text.lines().skip(1) {
            let cols: Vec<&str> = line.split_whitespace().collect();
            if cols.len() < 10 {
                continue;
            }
            let Some((_, port_hex)) = cols[1].split_once(':') else {
                continue;
            };
            let Ok(port) = u16::from_str_radix(port_hex, 16) else {
                continue;
            };
            if port == 0 {
                continue;
            }
            let state = if is_tcp {
                linux_tcp_state(cols[3])
            } else {
                "BOUND"
            };
            let inode = cols[9].parse::<u64>().unwrap_or(0);
            let pid = inode_to_pid.get(&inode).copied().unwrap_or(0);
            if seen.insert((proto.to_string(), port, pid)) {
                let pname = if pid == 0 {
                    "kernel".to_string()
                } else {
                    pid_names
                        .get(&pid)
                        .cloned()
                        .unwrap_or_else(|| format!("PID {}", pid))
                };
                result.push(PortBinding {
                    protocol: proto.to_string(),
                    local_port: port,
                    state: state.to_string(),
                    pid,
                    process_name: pname,
                });
            }
        }
    }

    result.sort_by(|a, b| a.local_port.cmp(&b.local_port).then_with(|| a.protocol.cmp(&b.protocol)));
    result
}

pub fn get_snapshot(state: &MonitorState) -> Result<SystemSnapshot, String> {
    let mut inner = state.0.lock().map_err(|_| "Monitor lock poisoned")?;
    let elapsed_s = inner.last_tick.elapsed().as_secs_f64().max(0.2);
    inner.last_tick = Instant::now();

    inner.sys.refresh_cpu_all();
    inner.sys.refresh_memory();
    inner.sys.refresh_processes(ProcessesToUpdate::All, true);
    inner.networks.refresh(true);

    let cpu_global = inner.sys.global_cpu_usage();
    let cpu_cores: Vec<f32> = inner.sys.cpus().iter().map(|c| c.cpu_usage()).collect();
    let cpu_brand = inner
        .sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Linux CPU".into());
    let cpu_freq_mhz = inner.sys.cpus().first().map(|c| c.frequency()).unwrap_or(0);
    let logical_cpus = cpu_cores.len().max(1) as f32;

    let mem_total = inner.sys.total_memory();
    let mem_used = inner.sys.used_memory();
    let mem_available = inner.sys.available_memory();
    let swap_total = inner.sys.total_swap();
    let swap_used = inner.sys.used_swap();
    let mem_pct = if mem_total > 0 {
        (mem_used as f64 / mem_total as f64 * 100.0) as f32
    } else {
        0.0
    };

    let mut rx_bytes = 0u64;
    let mut tx_bytes = 0u64;
    for (_iface, data) in inner.networks.list() {
        rx_bytes = rx_bytes.saturating_add(data.received());
        tx_bytes = tx_bytes.saturating_add(data.transmitted());
    }
    let net_rx_kbs = (rx_bytes as f64 / 1024.0) / elapsed_s;
    let net_tx_kbs = (tx_bytes as f64 / 1024.0) / elapsed_s;

    let now_ts = chrono::Utc::now().timestamp();
    if inner.history.len() >= 60 {
        inner.history.pop_front();
    }
    inner.history.push_back(TelemetryPoint {
        ts: now_ts,
        cpu_percent: (cpu_global * 10.0).round() / 10.0,
        mem_percent: (mem_pct * 10.0).round() / 10.0,
        net_rx_kbs: (net_rx_kbs * 10.0).round() / 10.0,
        net_tx_kbs: (net_tx_kbs * 10.0).round() / 10.0,
    });

    let mut pid_names: HashMap<u32, String> = HashMap::with_capacity(inner.sys.processes().len());
    for (pid, proc_) in inner.sys.processes() {
        pid_names.insert(pid.as_u32(), proc_.name().to_string_lossy().to_string());
    }

    let ports = collect_linux_ports(&pid_names);
    let mut pid_ports: HashMap<u32, Vec<u16>> = HashMap::new();
    for pb in &ports {
        let list = pid_ports.entry(pb.pid).or_default();
        if !list.contains(&pb.local_port) {
            list.push(pb.local_port);
        }
    }

    let mut processes: Vec<ProcessEntry> = inner
        .sys
        .processes()
        .iter()
        .map(|(pid, proc_)| {
            let pid_u32 = pid.as_u32();
            let disk = proc_.disk_usage();
            ProcessEntry {
                pid: pid_u32,
                parent_pid: proc_.parent().map(|p| p.as_u32()),
                name: proc_.name().to_string_lossy().to_string(),
                cpu_usage: ((proc_.cpu_usage() / logical_cpus) * 10.0).round() / 10.0,
                memory_bytes: proc_.memory(),
                disk_read_bytes: disk.read_bytes,
                disk_written_bytes: disk.written_bytes,
                status: format!("{:?}", proc_.status()),
                exe_path: proc_
                    .exe()
                    .map(|p| p.to_string_lossy().to_string())
                    .unwrap_or_default(),
                ports: pid_ports.remove(&pid_u32).unwrap_or_default(),
            }
        })
        .collect();

    processes.sort_by(|a, b| {
        b.memory_bytes
            .cmp(&a.memory_bytes)
            .then_with(|| b.cpu_usage.total_cmp(&a.cpu_usage))
    });

    let process_count = processes.len();

    Ok(SystemSnapshot {
        host_name: System::host_name().unwrap_or_else(|| "Debian".into()),
        os_version: System::long_os_version().unwrap_or_else(|| "Debian GNU/Linux".into()),
        cpu_brand,
        cpu_global: (cpu_global * 10.0).round() / 10.0,
        cpu_cores: cpu_cores.into_iter().map(|v| (v * 10.0).round() / 10.0).collect(),
        cpu_freq_mhz,
        mem_total,
        mem_used,
        mem_available,
        swap_total,
        swap_used,
        net_rx_kbs: (net_rx_kbs * 10.0).round() / 10.0,
        net_tx_kbs: (net_tx_kbs * 10.0).round() / 10.0,
        uptime_secs: System::uptime(),
        process_count,
        processes,
        ports,
        history: inner.history.iter().cloned().collect(),
    })
}

pub fn get_mini_telemetry(state: &MonitorState, active_window: String) -> Result<MiniTelemetry, String> {
    let mut inner = state.0.lock().map_err(|_| "Monitor lock poisoned")?;
    let elapsed_s = inner.last_tick.elapsed().as_secs_f64().max(0.2);
    inner.last_tick = Instant::now();

    inner.sys.refresh_cpu_usage();
    inner.sys.refresh_memory();
    inner.networks.refresh(true);

    let cpu = inner.sys.global_cpu_usage();
    let total = inner.sys.total_memory();
    let used = inner.sys.used_memory();
    let mem_pct = if total > 0 {
        (used as f64 / total as f64 * 100.0) as f32
    } else {
        0.0
    };

    let mut rx = 0u64;
    let mut tx = 0u64;
    for (_iface, data) in inner.networks.list() {
        rx = rx.saturating_add(data.received());
        tx = tx.saturating_add(data.transmitted());
    }

    Ok(MiniTelemetry {
        cpu_percent: (cpu * 10.0).round() / 10.0,
        mem_used_gb: ((used as f64 / 1024.0 / 1024.0 / 1024.0) * 10.0).round() / 10.0,
        mem_total_gb: ((total as f64 / 1024.0 / 1024.0 / 1024.0) * 10.0).round() / 10.0,
        mem_percent: (mem_pct * 10.0).round() / 10.0,
        net_rx_kbs: ((rx as f64 / 1024.0 / elapsed_s) * 10.0).round() / 10.0,
        net_tx_kbs: ((tx as f64 / 1024.0 / elapsed_s) * 10.0).round() / 10.0,
        active_window,
    })
}

pub fn kill_process_by_pid(state: &MonitorState, pid: u32) -> Result<bool, String> {
    if pid <= 1 || pid == std::process::id() {
        return Err("Không thể tắt tiến trình hệ thống cốt lõi".into());
    }
    let mut inner = state.0.lock().map_err(|_| "Monitor lock poisoned")?;
    inner.sys.refresh_processes(ProcessesToUpdate::All, false);
    if let Some(proc_) = inner.sys.process(Pid::from_u32(pid)) {
        return Ok(proc_.kill());
    }
    Ok(false)
}

pub fn set_process_priority_linux(pid: u32, level: String) -> Result<(), String> {
    let nice_val = match level.as_str() {
        "high" => "-10",
        "below_normal" | "low" => "10",
        "idle" => "19",
        _ => "0",
    };
    let out = std::process::Command::new("renice")
        .args(["-n", nice_val, "-p", &pid.to_string()])
        .output()
        .map_err(|e| format!("Lỗi chạy renice: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Không đổi được ưu tiên PID {}: {}", pid, err.trim()));
    }
    Ok(())
}
