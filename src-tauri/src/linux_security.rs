use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::net::IpAddr;
use std::path::Path;
use std::process::{Command, Stdio};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UfwRuleItem {
    pub num: u32,
    pub direction: String, // "in" | "out" | "fwd"
    pub action: String,    // "allow" | "deny" | "reject" | "limit"
    pub target: String,    // port/proto or destination
    pub from: String,      // source IP/CIDR or Anywhere
    pub comment: String,
    pub ipv6: bool,
    pub raw: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UfwStatus {
    pub installed: bool,
    pub active: bool,
    pub default_incoming: String, // "deny" | "reject" | "allow"
    pub default_outgoing: String, // "allow" | "deny" | "reject"
    pub default_routed: String,   // "disabled" | "deny" | "allow"
    pub logging: String,
    pub rules: Vec<UfwRuleItem>,
    pub source: String, // "ufw-cli" | "sys-config" | "unavailable"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UfwRuleRequest {
    pub direction: String, // "in" | "out"
    pub action: String,    // "allow" | "deny" | "reject" | "limit"
    pub port: String,      // "22", "8000:8080", or "" (any port if peer_cidr specified)
    pub protocol: String,  // "tcp" | "udp" | "any"
    pub peer_cidr: String, // "any" or "192.168.1.0/24"
    pub comment: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AptPackageUpdate {
    pub name: String,
    pub current_version: String,
    pub new_version: String,
    pub is_security: bool,
    pub repo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AptUpdateSummary {
    pub total_upgradable: usize,
    pub security_count: usize,
    pub unattended_enabled: bool,
    pub unattended_installed: bool,
    pub packages: Vec<AptPackageUpdate>,
    pub last_checked: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacyStatus {
    pub sshd_installed: bool,
    pub sshd_active: bool,
    pub mic_active_apps: Vec<String>,
    pub camera_devices: Vec<String>,
    pub polkit_agent_running: bool,
    pub lock_auth_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityOverview {
    pub score: u32, // 0..100
    pub ufw: UfwStatus,
    pub updates: AptUpdateSummary,
    pub privacy: PrivacyStatus,
}

pub fn validate_ufw_policy(policy: &str) -> Result<&'static str, String> {
    match policy.trim().to_ascii_lowercase().as_str() {
        "allow" => Ok("allow"),
        "deny" => Ok("deny"),
        "reject" => Ok("reject"),
        _ => Err("Chính sách mặc định UFW chỉ chấp nhận allow, deny hoặc reject".into()),
    }
}

pub fn validate_ufw_direction(dir: &str) -> Result<&'static str, String> {
    match dir.trim().to_ascii_lowercase().as_str() {
        "in" | "incoming" | "inbound" => Ok("in"),
        "out" | "outgoing" | "outbound" => Ok("out"),
        _ => Err("Chiều tường lửa chỉ chấp nhận 'in' (Inbound) hoặc 'out' (Outbound)".into()),
    }
}

pub fn validate_ufw_action(act: &str) -> Result<&'static str, String> {
    match act.trim().to_ascii_lowercase().as_str() {
        "allow" => Ok("allow"),
        "deny" => Ok("deny"),
        "reject" => Ok("reject"),
        "limit" => Ok("limit"),
        _ => Err("Hành động UFW chỉ chấp nhận allow, deny, reject hoặc limit".into()),
    }
}

pub fn validate_ufw_protocol(proto: &str) -> Result<&'static str, String> {
    match proto.trim().to_ascii_lowercase().as_str() {
        "tcp" => Ok("tcp"),
        "udp" => Ok("udp"),
        "any" | "" => Ok("any"),
        _ => Err("Giao thức chỉ chấp nhận tcp, udp hoặc any".into()),
    }
}

pub fn validate_ufw_port_spec(port: &str) -> Result<Option<String>, String> {
    let t = port.trim();
    if t.is_empty() || t.eq_ignore_ascii_case("any") {
        return Ok(None);
    }
    if let Some((start_s, end_s)) = t.split_once(':') {
        let start: u16 = start_s
            .parse()
            .map_err(|_| "Cổng bắt đầu không hợp lệ (1-65535)".to_string())?;
        let end: u16 = end_s
            .parse()
            .map_err(|_| "Cổng kết thúc không hợp lệ (1-65535)".to_string())?;
        if start == 0 || end == 0 || start >= end {
            return Err("Dải cổng phải nằm trong 1-65535 và cổng đầu < cổng cuối".into());
        }
        return Ok(Some(format!("{}:{}", start, end)));
    }
    let p: u16 = t
        .parse()
        .map_err(|_| "Số cổng không hợp lệ (1-65535 hoặc dạng 8000:8080)".to_string())?;
    if p == 0 {
        return Err("Cổng phải lớn hơn 0 (1-65535)".into());
    }
    Ok(Some(p.to_string()))
}

pub fn validate_ufw_cidr(cidr: &str) -> Result<String, String> {
    let t = cidr.trim();
    if t.is_empty() || t.eq_ignore_ascii_case("any") || t.eq_ignore_ascii_case("anywhere") {
        return Ok("any".into());
    }
    if let Some((ip_s, mask_s)) = t.split_once('/') {
        let ip: IpAddr = ip_s
            .parse()
            .map_err(|_| "Địa chỉ IP không hợp lệ".to_string())?;
        let mask: u8 = mask_s
            .parse()
            .map_err(|_| "Subnet CIDR không hợp lệ".to_string())?;
        let max_mask = match ip {
            IpAddr::V4(_) => 32,
            IpAddr::V6(_) => 128,
        };
        if mask > max_mask {
            return Err(format!("CIDR prefix vượt quá /{}", max_mask));
        }
        Ok(format!("{}/{}", ip, mask))
    } else {
        let ip: IpAddr = t
            .parse()
            .map_err(|_| "Địa chỉ IP/CIDR không hợp lệ (VD: 192.168.1.0/24 hoặc any)".to_string())?;
        Ok(ip.to_string())
    }
}

pub fn validate_ufw_comment(comment: &str) -> Result<Option<String>, String> {
    let t = comment.trim();
    if t.is_empty() {
        return Ok(None);
    }
    if t.len() > 64 {
        return Err("Ghi chú luật tường lửa tối đa 64 ký tự".into());
    }
    if !t
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-' | '.' | ':' | '/'))
    {
        return Err("Ghi chú chỉ nên dùng chữ không dấu, số và dấu cách/-_.:/".into());
    }
    Ok(Some(t.to_string()))
}

pub fn build_ufw_rule_args(req: &UfwRuleRequest) -> Result<Vec<String>, String> {
    let dir = validate_ufw_direction(&req.direction)?;
    let action = validate_ufw_action(&req.action)?;
    let proto = validate_ufw_protocol(&req.protocol)?;
    let port_opt = validate_ufw_port_spec(&req.port)?;
    let cidr = validate_ufw_cidr(&req.peer_cidr)?;
    let comment_opt = validate_ufw_comment(&req.comment)?;

    if port_opt.is_none() && cidr == "any" {
        return Err("Hãy nhập ít nhất số cổng hoặc địa chỉ IP/CIDR cụ thể".into());
    }
    if let Some(ref p) = port_opt {
        if p.contains(':') && proto == "any" {
            return Err("Dải cổng (ví dụ 8000:8080) yêu cầu chọn rõ giao thức TCP hoặc UDP".into());
        }
    }

    let mut args = vec!["ufw".to_string(), action.to_string(), dir.to_string()];

    if proto != "any" {
        args.push("proto".into());
        args.push(proto.to_string());
    }

    if dir == "in" {
        args.push("from".into());
        args.push(cidr);
        args.push("to".into());
        args.push("any".into());
    } else {
        args.push("from".into());
        args.push("any".into());
        args.push("to".into());
        args.push(cidr);
    }

    if let Some(port) = port_opt {
        args.push("port".into());
        args.push(port);
    }

    if let Some(cmt) = comment_opt {
        args.push("comment".into());
        args.push(cmt);
    }

    Ok(args)
}

fn normalize_etc_policy(val: &str) -> String {
    match val.trim().trim_matches('"').to_ascii_uppercase().as_str() {
        "ACCEPT" | "ALLOW" => "allow".into(),
        "REJECT" => "reject".into(),
        "DROP" | "DENY" => "deny".into(),
        _ => "deny".into(),
    }
}

pub fn parse_ufw_verbose_and_numbered(verbose: &str, numbered: &str) -> (bool, String, String, String, String, Vec<UfwRuleItem>) {
    let mut active = false;
    let mut def_in = "deny".to_string();
    let mut def_out = "allow".to_string();
    let mut def_routed = "disabled".to_string();
    let mut logging = "low".to_string();

    for line in verbose.lines() {
        let t = line.trim();
        let lower = t.to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("status:") {
            active = rest.trim() == "active";
        } else if let Some(rest) = lower.strip_prefix("logging:") {
            logging = rest.trim().to_string();
        } else if let Some(rest) = lower.strip_prefix("default:") {
            // "deny (incoming), allow (outgoing), disabled (routed)"
            for seg in rest.split(',') {
                let seg = seg.trim();
                if seg.contains("(incoming)") {
                    if let Some(p) = seg.split_whitespace().next() {
                        def_in = p.to_string();
                    }
                } else if seg.contains("(outgoing)") {
                    if let Some(p) = seg.split_whitespace().next() {
                        def_out = p.to_string();
                    }
                } else if seg.contains("(routed)") {
                    if let Some(p) = seg.split_whitespace().next() {
                        def_routed = p.to_string();
                    }
                }
            }
        }
    }

    let mut rules = Vec::new();
    for line in numbered.lines() {
        let t = line.trim();
        if !t.starts_with('[') {
            continue;
        }
        let Some(close_br) = t.find(']') else {
            continue;
        };
        let Ok(num) = t[1..close_br].trim().parse::<u32>() else {
            continue;
        };
        let rest_full = t[close_br + 1..].trim();
        let (body, comment) = match rest_full.split_once('#') {
            Some((b, c)) => (b.trim(), c.trim().to_string()),
            None => (rest_full, String::new()),
        };

        let ipv6 = body.contains("(v6)");
        let upper = body.to_ascii_uppercase();
        let action_pos = [
            ("ALLOW OUT", "allow", "out"),
            ("DENY OUT", "deny", "out"),
            ("REJECT OUT", "reject", "out"),
            ("LIMIT OUT", "limit", "out"),
            ("ALLOW IN", "allow", "in"),
            ("DENY IN", "deny", "in"),
            ("REJECT IN", "reject", "in"),
            ("LIMIT IN", "limit", "in"),
            ("ALLOW FWD", "allow", "fwd"),
            ("DENY FWD", "deny", "fwd"),
            ("REJECT FWD", "reject", "fwd"),
        ]
        .iter()
        .find_map(|(needle, act, dir)| upper.find(needle).map(|pos| (pos, needle.len(), *act, *dir)));

        let (target, action, direction, from) = if let Some((pos, len, act, dir)) = action_pos {
            let tgt = body[..pos].trim().to_string();
            let frm = body[pos + len..].trim().to_string();
            (
                tgt,
                act.to_string(),
                dir.to_string(),
                if frm.is_empty() { "Anywhere".into() } else { frm },
            )
        } else {
            (body.to_string(), "allow".into(), "in".into(), "Anywhere".into())
        };

        rules.push(UfwRuleItem {
            num,
            direction,
            action,
            target,
            from,
            comment,
            ipv6,
            raw: t.to_string(),
        });
    }

    (active, def_in, def_out, def_routed, logging, rules)
}

fn read_ufw_from_etc_files() -> (bool, String, String, String) {
    let mut active = false;
    if let Ok(conf) = fs::read_to_string("/etc/ufw/ufw.conf") {
        for line in conf.lines() {
            let t = line.trim();
            if let Some(val) = t.strip_prefix("ENABLED=") {
                active = val.trim().eq_ignore_ascii_case("yes");
            }
        }
    }

    let mut def_in = "deny".to_string();
    let mut def_out = "allow".to_string();
    let mut def_routed = "disabled".to_string();
    if let Ok(def_file) = fs::read_to_string("/etc/default/ufw") {
        for line in def_file.lines() {
            let t = line.trim();
            if let Some(v) = t.strip_prefix("DEFAULT_INPUT_POLICY=") {
                def_in = normalize_etc_policy(v);
            } else if let Some(v) = t.strip_prefix("DEFAULT_OUTPUT_POLICY=") {
                def_out = normalize_etc_policy(v);
            } else if let Some(v) = t.strip_prefix("DEFAULT_FORWARD_POLICY=") {
                def_routed = normalize_etc_policy(v);
            }
        }
    }
    (active, def_in, def_out, def_routed)
}

fn find_ufw_bin() -> Option<&'static str> {
    for p in ["/usr/sbin/ufw", "/sbin/ufw", "ufw"] {
        if p == "ufw" {
            if Command::new("which").arg("ufw").status().map(|s| s.success()).unwrap_or(false) {
                return Some("ufw");
            }
        } else if Path::new(p).exists() {
            return Some(p);
        }
    }
    None
}

pub fn get_ufw_status_linux() -> UfwStatus {
    let Some(ufw_bin) = find_ufw_bin() else {
        return UfwStatus {
            installed: false,
            active: false,
            default_incoming: "deny".into(),
            default_outgoing: "allow".into(),
            default_routed: "disabled".into(),
            logging: "off".into(),
            rules: Vec::new(),
            source: "unavailable".into(),
        };
    };

    // Try direct CLI first (works if root or permitted)
    let verbose_out = Command::new(ufw_bin).args(["status", "verbose"]).output().ok();
    let numbered_out = Command::new(ufw_bin).args(["status", "numbered"]).output().ok();

    if let (Some(v), Some(n)) = (verbose_out, numbered_out) {
        if v.status.success() {
            let v_str = String::from_utf8_lossy(&v.stdout);
            let n_str = String::from_utf8_lossy(&n.stdout);
            let (active, def_in, def_out, def_routed, logging, rules) =
                parse_ufw_verbose_and_numbered(&v_str, &n_str);
            return UfwStatus {
                installed: true,
                active,
                default_incoming: def_in,
                default_outgoing: def_out,
                default_routed: def_routed,
                logging,
                rules,
                source: "ufw-cli".into(),
            };
        }
    }

    // Unprivileged fallback: auto-read real Debian default policies from /etc/ufw & /etc/default/ufw
    let (active, def_in, def_out, def_routed) = read_ufw_from_etc_files();
    UfwStatus {
        installed: true,
        active,
        default_incoming: def_in,
        default_outgoing: def_out,
        default_routed: def_routed,
        logging: "low".into(),
        rules: Vec::new(),
        source: "sys-config".into(),
    }
}

pub fn sync_ufw_privileged_linux() -> Result<UfwStatus, String> {
    if find_ufw_bin().is_none() {
        return Err("Chưa cài đặt gói ufw (cài bằng: sudo apt install ufw)".into());
    }
    let v = Command::new("pkexec")
        .args(["ufw", "status", "verbose"])
        .output()
        .map_err(|e| format!("Không thể chạy pkexec ufw: {}", e))?;
    if !v.status.success() {
        return Err(String::from_utf8_lossy(&v.stderr).trim().to_string());
    }
    let n = Command::new("pkexec")
        .args(["ufw", "status", "numbered"])
        .output()
        .ok();
    let v_str = String::from_utf8_lossy(&v.stdout);
    let n_str = n
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    let (active, def_in, def_out, def_routed, logging, rules) =
        parse_ufw_verbose_and_numbered(&v_str, &n_str);
    Ok(UfwStatus {
        installed: true,
        active,
        default_incoming: def_in,
        default_outgoing: def_out,
        default_routed: def_routed,
        logging,
        rules,
        source: "ufw-cli".into(),
    })
}

pub fn set_ufw_enabled_linux(enabled: bool) -> Result<UfwStatus, String> {
    if find_ufw_bin().is_none() {
        return Err("Chưa cài đặt ufw trên hệ thống".into());
    }
    let args: Vec<&str> = if enabled {
        vec!["ufw", "--force", "enable"]
    } else {
        vec!["ufw", "disable"]
    };
    let out = Command::new("pkexec")
        .args(&args)
        .output()
        .map_err(|e| format!("Không chạy được pkexec ufw: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Người dùng đã hủy xác thực hoặc UFW báo lỗi".into()
        } else {
            err
        });
    }
    Ok(get_ufw_status_linux())
}

pub fn set_ufw_default_policies_linux(incoming: String, outgoing: String) -> Result<UfwStatus, String> {
    let inc = validate_ufw_policy(&incoming)?;
    let outg = validate_ufw_policy(&outgoing)?;

    let r1 = Command::new("pkexec")
        .args(["ufw", "default", inc, "incoming"])
        .output()
        .map_err(|e| format!("Không chạy được pkexec ufw default incoming: {}", e))?;
    if !r1.status.success() {
        return Err(String::from_utf8_lossy(&r1.stderr).trim().to_string());
    }
    let r2 = Command::new("pkexec")
        .args(["ufw", "default", outg, "outgoing"])
        .output()
        .map_err(|e| format!("Không chạy được pkexec ufw default outgoing: {}", e))?;
    if !r2.status.success() {
        return Err(String::from_utf8_lossy(&r2.stderr).trim().to_string());
    }
    Ok(get_ufw_status_linux())
}

pub fn add_ufw_rule_linux(req: UfwRuleRequest) -> Result<String, String> {
    let args = build_ufw_rule_args(&req)?;
    let out = Command::new("pkexec")
        .args(&args)
        .output()
        .map_err(|e| format!("Không thể thêm luật UFW: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        } else {
            err
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

pub fn delete_ufw_rule_linux(rule_num: u32) -> Result<String, String> {
    if rule_num == 0 || rule_num > 10000 {
        return Err("Số thứ tự luật UFW không hợp lệ".into());
    }
    let out = Command::new("pkexec")
        .args(["ufw", "--force", "delete", &rule_num.to_string()])
        .output()
        .map_err(|e| format!("Không thể xóa luật UFW: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Đã xóa luật UFW #{}", rule_num))
}

pub fn parse_apt_upgradable(raw: &str) -> Vec<AptPackageUpdate> {
    let mut pkgs = Vec::new();
    for line in raw.lines() {
        let t = line.trim();
        if t.is_empty() || t.starts_with("Listing") {
            continue;
        }
        // Format: "openssl/bookworm-security 3.0.15-1~deb12u1 amd64 [upgradable from: 3.0.14-1~deb12u2]"
        let Some((name_repo, rest)) = t.split_once(' ') else {
            continue;
        };
        let (name, repo) = name_repo.split_once('/').unwrap_or((name_repo, ""));
        let mut rest_parts = rest.split_whitespace();
        let new_version = rest_parts.next().unwrap_or("").to_string();
        let current_version = if let Some(idx) = rest.find("from:") {
            rest[idx + 5..]
                .trim()
                .trim_end_matches(']')
                .trim()
                .to_string()
        } else {
            String::new()
        };
        let is_security = repo.to_ascii_lowercase().contains("security");
        pkgs.push(AptPackageUpdate {
            name: name.to_string(),
            current_version,
            new_version,
            is_security,
            repo: repo.to_string(),
        });
    }
    pkgs.sort_by(|a, b| b.is_security.cmp(&a.is_security).then(a.name.cmp(&b.name)));
    pkgs
}

fn check_unattended_upgrades() -> (bool, bool) {
    let installed = Path::new("/usr/bin/unattended-upgrade").exists();
    let mut enabled = false;
    for path in [
        "/etc/apt/apt.conf.d/20auto-upgrades",
        "/etc/apt/apt.conf.d/50unattended-upgrades",
    ] {
        if let Ok(content) = fs::read_to_string(path) {
            if content.contains("Unattended-Upgrade \"1\"") {
                enabled = true;
                break;
            }
        }
    }
    (installed, enabled)
}

pub fn check_apt_updates_linux() -> AptUpdateSummary {
    let raw = Command::new("apt")
        .args(["list", "--upgradable"])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    let packages = parse_apt_upgradable(&raw);
    let security_count = packages.iter().filter(|p| p.is_security).count();
    let (unattended_installed, unattended_enabled) = check_unattended_upgrades();
    let now = chrono::Local::now().format("%H:%M:%S %d/%m/%Y").to_string();
    AptUpdateSummary {
        total_upgradable: packages.len(),
        security_count,
        unattended_enabled,
        unattended_installed,
        packages,
        last_checked: now,
    }
}

pub fn run_apt_security_upgrade_linux(security_only: bool) -> Result<String, String> {
    let upd = Command::new("pkexec")
        .args(["apt-get", "update"])
        .output()
        .map_err(|e| format!("Không chạy được apt-get update: {}", e))?;
    if !upd.status.success() {
        return Err(String::from_utf8_lossy(&upd.stderr).trim().to_string());
    }

    let upgrade_out = if security_only && Path::new("/usr/bin/unattended-upgrade").exists() {
        Command::new("pkexec")
            .args(["unattended-upgrade", "-v"])
            .output()
    } else {
        Command::new("pkexec")
            .args(["apt-get", "upgrade", "-y"])
            .output()
    }
    .map_err(|e| format!("Không thể chạy nâng cấp APT: {}", e))?;

    let log = format!(
        "{}\n{}",
        String::from_utf8_lossy(&upgrade_out.stdout),
        String::from_utf8_lossy(&upgrade_out.stderr)
    );
    if !upgrade_out.status.success() {
        return Err(log.trim().to_string());
    }
    Ok(log.chars().take(3000).collect())
}

pub fn set_unattended_upgrades_linux(enable: bool) -> Result<bool, String> {
    let val = if enable { "1" } else { "0" };
    let content = format!(
        "APT::Periodic::Update-Package-Lists \"{}\";\nAPT::Periodic::Unattended-Upgrade \"{}\";\n",
        val, val
    );
    let mut child = Command::new("pkexec")
        .args(["tee", "/etc/apt/apt.conf.d/20auto-upgrades"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không mở được pkexec tee: {}", e))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(content.as_bytes())
            .map_err(|e| format!("Lỗi ghi cấu hình tự động cập nhật: {}", e))?;
    }
    let out = child
        .wait_with_output()
        .map_err(|e| format!("Lỗi chờ pkexec: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(enable)
}

pub fn set_sshd_enabled_linux(enable: bool) -> Result<bool, String> {
    let action = if enable { "enable" } else { "disable" };
    let out = Command::new("pkexec")
        .args(["systemctl", action, "--now", "ssh"])
        .output()
        .map_err(|e| format!("Không điều khiển được dịch vụ SSH: {}", e))?;
    if !out.status.success() {
        // Fallback service name sshd
        let out2 = Command::new("pkexec")
            .args(["systemctl", action, "--now", "sshd"])
            .output()
            .map_err(|e| format!("Không điều khiển được sshd: {}", e))?;
        if !out2.status.success() {
            return Err(String::from_utf8_lossy(&out2.stderr).trim().to_string());
        }
    }
    Ok(enable)
}

/// Safe Linux password change via stdin pipe — NEVER passes passwords on CLI argv!
pub fn change_linux_password_linux(current_pwd: String, new_pwd: String) -> Result<String, String> {
    if new_pwd.len() < 6 {
        return Err("Mật khẩu mới cần tối thiểu 6 ký tự".into());
    }
    if new_pwd.contains('\n') || new_pwd.contains('\r') || new_pwd.contains('\0') {
        return Err("Mật khẩu không được chứa ký tự xuống dòng".into());
    }
    if current_pwd.is_empty() {
        return Err("Vui lòng nhập mật khẩu hiện tại để xác thực".into());
    }

    // Verify current password first via PAM helper
    let verified = crate::lock_screen::verify_lock_credential_sync(&current_pwd)?;
    if !verified {
        return Err("Mật khẩu hiện tại không đúng".into());
    }

    let mut child = Command::new("passwd")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không chạy được lệnh passwd: {}", e))?;

    if let Some(mut stdin) = child.stdin.take() {
        let payload = format!("{}\n{}\n{}\n", current_pwd, new_pwd, new_pwd);
        let _ = stdin.write_all(payload.as_bytes());
    }

    let out = child
        .wait_with_output()
        .map_err(|e| format!("Lỗi chờ passwd: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Đổi mật khẩu Linux không thành công (kiểm tra quy tắc độ mạnh mật khẩu PAM)".into()
        } else {
            format!("Lỗi passwd: {}", err)
        });
    }

    Ok("Đã cập nhật mật khẩu tài khoản Debian thành công".into())
}

fn collect_privacy_status() -> PrivacyStatus {
    let sshd_installed =
        Path::new("/usr/sbin/sshd").exists() || Path::new("/lib/systemd/system/ssh.service").exists();
    let sshd_active = Command::new("systemctl")
        .args(["is-active", "--quiet", "ssh"])
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
        || Command::new("systemctl")
            .args(["is-active", "--quiet", "sshd"])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);

    let mut mic_active_apps = Vec::new();
    if let Ok(out) = Command::new("pactl")
        .args(["list", "source-outputs"])
        .output()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let t = line.trim();
            if let Some(rest) = t.strip_prefix("application.name = ") {
                let app = rest.trim().trim_matches('"').to_string();
                if !app.is_empty() && !mic_active_apps.contains(&app) {
                    mic_active_apps.push(app);
                }
            }
        }
    }

    let mut camera_devices = Vec::new();
    if let Ok(entries) = fs::read_dir("/dev") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("video") {
                camera_devices.push(format!("/dev/{}", name));
            }
        }
    }
    camera_devices.sort();

    let polkit_agent_running = Command::new("pgrep")
        .args(["-f", "lxpolkit|polkit-gnome|polkit-kde|mate-polkit"])
        .status()
        .map(|s| s.success())
        .unwrap_or(false);

    let lock_st = crate::lock_screen::get_lock_public_state_sync();

    PrivacyStatus {
        sshd_installed,
        sshd_active,
        mic_active_apps,
        camera_devices,
        polkit_agent_running,
        lock_auth_mode: lock_st.auth_mode,
    }
}

pub fn get_security_overview_linux() -> SecurityOverview {
    let ufw = get_ufw_status_linux();
    let updates = check_apt_updates_linux();
    let privacy = collect_privacy_status();

    let mut score: u32 = 30;
    if ufw.active {
        score += 30;
        if ufw.default_incoming == "deny" || ufw.default_incoming == "reject" {
            score += 5;
        }
    }
    if updates.security_count == 0 {
        score += 15;
    }
    if updates.unattended_enabled {
        score += 10;
    }
    if !privacy.sshd_active {
        score += 5;
    }
    if privacy.lock_auth_mode == "system" {
        score += 5;
    }

    SecurityOverview {
        score: score.min(100),
        ufw,
        updates,
        privacy,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ufw_validators_and_inbound_outbound_builder() {
        assert_eq!(validate_ufw_policy("deny").unwrap(), "deny");
        assert!(validate_ufw_policy("allow; rm -rf /").is_err());

        assert_eq!(validate_ufw_port_spec("22").unwrap(), Some("22".into()));
        assert_eq!(
            validate_ufw_port_spec("8000:8080").unwrap(),
            Some("8000:8080".into())
        );
        assert!(validate_ufw_port_spec("0").is_err());
        assert!(validate_ufw_port_spec("90000").is_err());
        assert!(validate_ufw_port_spec("8080:8000").is_err());
        assert!(validate_ufw_port_spec("22; id").is_err());

        assert_eq!(
            validate_ufw_cidr("192.168.1.0/24").unwrap(),
            "192.168.1.0/24"
        );
        assert!(validate_ufw_cidr("192.168.1.1/99").is_err());
        assert!(validate_ufw_cidr("any; whoami").is_err());

        let inbound = build_ufw_rule_args(&UfwRuleRequest {
            direction: "in".into(),
            action: "limit".into(),
            port: "22".into(),
            protocol: "tcp".into(),
            peer_cidr: "192.168.1.0/24".into(),
            comment: "SSH LAN".into(),
        })
        .unwrap();
        assert_eq!(
            inbound,
            vec![
                "ufw",
                "limit",
                "in",
                "proto",
                "tcp",
                "from",
                "192.168.1.0/24",
                "to",
                "any",
                "port",
                "22",
                "comment",
                "SSH LAN"
            ]
        );

        let outbound = build_ufw_rule_args(&UfwRuleRequest {
            direction: "out".into(),
            action: "deny".into(),
            port: "25".into(),
            protocol: "tcp".into(),
            peer_cidr: "any".into(),
            comment: "Block SMTP out".into(),
        })
        .unwrap();
        assert_eq!(
            outbound,
            vec![
                "ufw",
                "deny",
                "out",
                "proto",
                "tcp",
                "from",
                "any",
                "to",
                "any",
                "port",
                "25",
                "comment",
                "Block SMTP out"
            ]
        );

        // Must reject comment injection
        assert!(validate_ufw_comment("ok; rm -rf /").is_err());
    }

    #[test]
    fn test_parse_ufw_status_and_apt() {
        let verbose = "\
Status: active
Logging: on (low)
Default: deny (incoming), allow (outgoing), disabled (routed)
";
        let numbered = "\
Status: active
     To                         Action      From
     --                         ------      ----
[ 1] 22/tcp                     LIMIT IN    192.168.1.0/24             # SSH LAN
[ 2] 443/tcp                    ALLOW OUT   Anywhere                   # HTTPS out
";
        let (active, di, do_, dr, log, rules) = parse_ufw_verbose_and_numbered(verbose, numbered);
        assert!(active);
        assert_eq!(di, "deny");
        assert_eq!(do_, "allow");
        assert_eq!(dr, "disabled");
        assert!(log.contains("low"));
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].direction, "in");
        assert_eq!(rules[0].action, "limit");
        assert_eq!(rules[0].comment, "SSH LAN");
        assert_eq!(rules[1].direction, "out");
        assert_eq!(rules[1].action, "allow");

        let apt_raw = "\
Listing...
openssl/bookworm-security 3.0.15-1~deb12u1 amd64 [upgradable from: 3.0.14-1~deb12u2]
curl/bookworm 7.88.1-10+deb12u7 amd64 [upgradable from: 7.88.1-10+deb12u6]
";
        let pkgs = parse_apt_upgradable(apt_raw);
        assert_eq!(pkgs.len(), 2);
        assert!(pkgs[0].is_security && pkgs[0].name == "openssl");
        assert!(!pkgs[1].is_security && pkgs[1].name == "curl");
    }
}
