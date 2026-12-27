use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterInfo {
    pub name: String,
    pub state: String, // "idle" | "printing" | "disabled" | "unknown"
    pub uri: String,
    pub is_default: bool,
    pub accepting_jobs: bool,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredPrinter {
    pub suggested_name: String,
    pub display_name: String,
    pub uri: String,
    pub transport: String, // "USB" | "IPP/AirPrint" | "Network Socket" | "mDNS"
    pub driverless_supported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintJobInfo {
    pub job_id: String,
    pub printer: String,
    pub owner: String,
    pub title: String,
    pub size_bytes: u64,
    pub state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintersOverview {
    pub cups_active: bool,
    pub cups_installed: bool,
    pub default_printer: Option<String>,
    pub printers: Vec<PrinterInfo>,
    pub jobs: Vec<PrintJobInfo>,
}

pub fn validate_printer_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 64 || trimmed.starts_with('-') {
        return Err("Tên máy in không hợp lệ (1-64 ký tự, không bắt đầu bằng '-')".into());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
    {
        return Err("Tên máy in chỉ được dùng chữ cái không dấu, số, '-' và '_'".into());
    }
    Ok(trimmed.to_string())
}

pub fn validate_printer_uri(uri: &str) -> Result<String, String> {
    let trimmed = uri.trim();
    const ALLOWED_SCHEMES: [&str; 8] = [
        "usb://",
        "ipp://",
        "ipps://",
        "socket://",
        "dnssd://",
        "lpd://",
        "hp://",
        "smb://",
    ];
    if !ALLOWED_SCHEMES.iter().any(|s| trimmed.starts_with(s)) {
        return Err(
            "URI máy in không hợp lệ (chỉ chấp nhận usb://, ipp://, ipps://, socket://, dnssd://, lpd://, hp://, smb://)"
                .into(),
        );
    }
    if trimmed.len() > 512
        || trimmed.chars().any(|c| {
            c.is_control() || matches!(c, ' ' | ';' | '|' | '&' | '$' | '`' | '<' | '>' | '\'' | '"')
        })
    {
        return Err("URI máy in chứa ký tự không an toàn".into());
    }
    Ok(trimmed.to_string())
}

pub fn validate_job_id(job_id: &str) -> Result<String, String> {
    let trimmed = job_id.trim();
    if trimmed.is_empty() || trimmed.len() > 80 || trimmed.starts_with('-') {
        return Err("Mã lệnh in không hợp lệ".into());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    {
        return Err("Mã lệnh in chứa ký tự không hợp lệ".into());
    }
    Ok(trimmed.to_string())
}

fn sanitize_suggested_name(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
        } else if matches!(ch, ' ' | '-' | '_' | '/' | '.') && !out.ends_with('_') && !out.is_empty() {
            out.push('_');
        }
        if out.len() >= 40 {
            break;
        }
    }
    let clean = out.trim_matches('_').to_string();
    if clean.is_empty() {
        "Aether_Printer".into()
    } else {
        clean
    }
}

pub fn parse_lpstat_output(lpstat_p: &str, lpstat_v: &str, lpstat_d: &str) -> (Option<String>, Vec<PrinterInfo>) {
    let mut default_printer: Option<String> = None;
    for line in lpstat_d.lines() {
        if let Some((_, rhs)) = line.split_once(':') {
            let name = rhs.trim();
            if !name.is_empty() && !name.contains(' ') {
                default_printer = Some(name.to_string());
            }
        }
    }

    let mut uris: HashMap<String, String> = HashMap::new();
    for line in lpstat_v.lines() {
        // "device for HP_LaserJet: ipp://192.168.1.50/ipp/print"
        if let Some(rest) = line.strip_prefix("device for ") {
            if let Some((name, uri)) = rest.split_once(':') {
                uris.insert(name.trim().to_string(), uri.trim().to_string());
            }
        }
    }

    let mut printers = Vec::new();
    for line in lpstat_p.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("printer ") {
            let tokens: Vec<&str> = rest.split_whitespace().collect();
            if let Some(name) = tokens.first() {
                let lower = rest.to_ascii_lowercase();
                let state = if lower.contains("disabled") {
                    "disabled"
                } else if lower.contains("now printing") {
                    "printing"
                } else if lower.contains("is idle") {
                    "idle"
                } else {
                    "unknown"
                };
                let accepting_jobs = !lower.contains("disabled");
                let pname = (*name).to_string();
                let uri = uris.get(&pname).cloned().unwrap_or_default();
                let is_default = default_printer.as_deref() == Some(pname.as_str());
                printers.push(PrinterInfo {
                    name: pname,
                    state: state.into(),
                    uri,
                    is_default,
                    accepting_jobs,
                    description: rest.to_string(),
                });
            }
        }
    }

    (default_printer, printers)
}

pub fn parse_lpstat_jobs(raw: &str) -> Vec<PrintJobInfo> {
    let mut jobs = Vec::new();
    for line in raw.lines() {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        // Format: "HP_LaserJet-14  user  1024  Mon 27 Dec 2026 ..."
        if tokens.len() >= 3 {
            let job_id = tokens[0].to_string();
            let printer = job_id
                .rsplit_once('-')
                .map(|(p, _)| p.to_string())
                .unwrap_or_else(|| "default".into());
            let owner = tokens[1].to_string();
            let size_bytes = tokens[2].parse::<u64>().unwrap_or(0);
            let title = if tokens.len() > 3 {
                tokens[3..].join(" ")
            } else {
                "Tài liệu đang chờ".into()
            };
            jobs.push(PrintJobInfo {
                job_id,
                printer,
                owner,
                title,
                size_bytes,
                state: "queued".into(),
            });
        }
    }
    jobs
}

pub fn parse_lpinfo_discovered(raw: &str) -> Vec<DiscoveredPrinter> {
    let mut found = Vec::new();
    let mut seen = HashMap::new();
    for line in raw.lines() {
        // e.g. "direct usb://Canon/MF240?serial=ABC123" or "network dnssd://HP%20LaserJet._ipp._tcp.local/"
        let tokens: Vec<&str> = line.split_whitespace().collect();
        if tokens.len() < 2 {
            continue;
        }
        let uri = tokens[1].trim();
        if validate_printer_uri(uri).is_err() || seen.contains_key(uri) {
            continue;
        }
        // Skip generic backend stubs like "network ipp" or "network socket" without host
        if !uri.contains("://") || uri.ends_with("://") {
            continue;
        }
        seen.insert(uri.to_string(), true);

        let (transport, driverless) = if uri.starts_with("usb://") {
            ("USB", true)
        } else if uri.starts_with("ipp://") || uri.starts_with("ipps://") {
            ("IPP/AirPrint", true)
        } else if uri.starts_with("dnssd://") {
            ("mDNS / AirPrint", true)
        } else if uri.starts_with("socket://") {
            ("Network Socket", false)
        } else {
            ("Network", true)
        };

        let raw_label = uri
            .split("://")
            .nth(1)
            .unwrap_or(uri)
            .split('?')
            .next()
            .unwrap_or(uri)
            .replace("%20", " ")
            .replace("._ipp._tcp.local/", "")
            .replace("._ipps._tcp.local/", "")
            .trim_matches('/')
            .to_string();

        let display_name = if raw_label.is_empty() {
            uri.to_string()
        } else {
            raw_label
        };

        found.push(DiscoveredPrinter {
            suggested_name: sanitize_suggested_name(&display_name),
            display_name,
            uri: uri.to_string(),
            transport: transport.into(),
            driverless_supported: driverless,
        });
    }
    found
}

pub fn get_printers_overview_linux() -> Result<PrintersOverview, String> {
    let cups_installed = Command::new("lpstat")
        .arg("-r")
        .output()
        .is_ok();
    let cups_active = Command::new("systemctl")
        .args(["is-active", "--quiet", "cups"])
        .status()
        .map(|s| s.success())
        .unwrap_or_else(|_| {
            Command::new("lpstat")
                .arg("-r")
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).contains("is running"))
                .unwrap_or(false)
        });

    let lpstat_p = Command::new("lpstat")
        .arg("-p")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    let lpstat_v = Command::new("lpstat")
        .arg("-v")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    let lpstat_d = Command::new("lpstat")
        .arg("-d")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    let lpstat_o = Command::new("lpstat")
        .arg("-o")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let (default_printer, printers) = parse_lpstat_output(&lpstat_p, &lpstat_v, &lpstat_d);
    let jobs = parse_lpstat_jobs(&lpstat_o);

    Ok(PrintersOverview {
        cups_active,
        cups_installed,
        default_printer,
        printers,
        jobs,
    })
}

pub fn discover_printers_linux() -> Result<Vec<DiscoveredPrinter>, String> {
    let mut all = Vec::new();
    let mut seen = HashMap::new();

    // 1. CUPS lpinfo -v (USB + Network + Driverless IPP)
    for bin in ["lpinfo", "/usr/sbin/lpinfo"] {
        if let Ok(out) = Command::new(bin).arg("-v").output() {
            if out.status.success() {
                for item in parse_lpinfo_discovered(&String::from_utf8_lossy(&out.stdout)) {
                    if !seen.contains_key(&item.uri) {
                        seen.insert(item.uri.clone(), true);
                        all.push(item);
                    }
                }
                break;
            }
        }
    }

    // 2. Avahi mDNS discovery for AirPrint / IPP Everywhere printers on LAN
    for svc in ["_ipp._tcp", "_ipps._tcp"] {
        if let Ok(out) = Command::new("avahi-browse")
            .args(["-t", "-r", "-p", svc])
            .output()
        {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                for line in text.lines() {
                    // =;iface;IPv4;Printer Name;_ipp._tcp;local;host.local;192.168.1.50;631;"rp=ipp/print"...
                    if !line.starts_with("=;") {
                        continue;
                    }
                    let cols: Vec<&str> = line.split(';').collect();
                    if cols.len() >= 9 {
                        let name = cols[3].replace("\\032", " ");
                        let ip = cols[7].trim();
                        let port = cols[8].trim();
                        if ip.is_empty() || port.is_empty() || ip.contains(':') {
                            continue;
                        }
                        let scheme = if svc == "_ipps._tcp" { "ipps" } else { "ipp" };
                        let mut rp = "ipp/print".to_string();
                        if cols.len() >= 10 {
                            for kv in cols[9].split('"') {
                                if let Some(v) = kv.strip_prefix("rp=") {
                                    let clean_rp = v.trim().trim_start_matches('/');
                                    if !clean_rp.is_empty()
                                        && clean_rp
                                            .chars()
                                            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '-' | '_' | '.'))
                                    {
                                        rp = clean_rp.to_string();
                                    }
                                }
                            }
                        }
                        let uri = format!("{}://{}:{}/{}", scheme, ip, port, rp);
                        if validate_printer_uri(&uri).is_ok() && !seen.contains_key(&uri) {
                            seen.insert(uri.clone(), true);
                            all.push(DiscoveredPrinter {
                                suggested_name: sanitize_suggested_name(&name),
                                display_name: name,
                                uri,
                                transport: "IPP/AirPrint".into(),
                                driverless_supported: true,
                            });
                        }
                    }
                }
            }
        }
    }

    Ok(all)
}

pub fn add_printer_linux(name: String, uri: String, driverless: bool) -> Result<String, String> {
    let valid_name = validate_printer_name(&name)?;
    let valid_uri = validate_printer_uri(&uri)?;

    let mut args = vec![
        "lpadmin".to_string(),
        "-p".into(),
        valid_name.clone(),
        "-E".into(),
        "-v".into(),
        valid_uri,
    ];
    if driverless {
        args.push("-m".into());
        args.push("everywhere".into());
    }

    let out = Command::new("pkexec")
        .args(&args)
        .output()
        .map_err(|e| format!("Không thể chạy pkexec lpadmin: {}", e))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Không thể thêm máy in (hãy kiểm tra quyền xác thực Polkit và dịch vụ CUPS)".into()
        } else {
            format!("Lỗi thêm máy in: {}", err)
        });
    }

    Ok(format!("Đã thêm máy in {}", valid_name))
}

pub fn remove_printer_linux(name: String) -> Result<String, String> {
    let valid_name = validate_printer_name(&name)?;
    let out = Command::new("pkexec")
        .args(["lpadmin", "-x", &valid_name])
        .output()
        .map_err(|e| format!("Không thể xóa máy in: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Xóa máy in bị hủy hoặc thất bại".into()
        } else {
            err
        });
    }
    Ok(format!("Đã xóa máy in {}", valid_name))
}

pub fn set_default_printer_linux(name: String) -> Result<String, String> {
    let valid_name = validate_printer_name(&name)?;
    let out = Command::new("lpoptions")
        .args(["-d", &valid_name])
        .output()
        .map_err(|e| format!("Không thể đặt máy in mặc định: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Đã đặt {} làm máy in mặc định", valid_name))
}

pub fn print_test_page_linux(name: String) -> Result<String, String> {
    let valid_name = validate_printer_name(&name)?;
    let test_file = if std::path::Path::new("/usr/share/cups/data/testprint").exists() {
        "/usr/share/cups/data/testprint".to_string()
    } else {
        let tmp = format!("/tmp/aether_testprint_{}.txt", std::process::id());
        let _ = std::fs::write(
            &tmp,
            "Aether Debian — CUPS Printer Test Page\nStatus: OK\n",
        );
        tmp
    };

    let out = Command::new("lp")
        .args(["-d", &valid_name, "-t", "Aether Test Page", &test_file])
        .output()
        .map_err(|e| format!("Không gửi được lệnh in thử: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Đã gửi trang in thử tới {}", valid_name))
}

pub fn cancel_print_job_linux(job_id: String) -> Result<String, String> {
    let valid_id = validate_job_id(&job_id)?;
    let out = Command::new("cancel")
        .arg(&valid_id)
        .output()
        .map_err(|e| format!("Không hủy được lệnh in: {}", e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Đã hủy lệnh in {}", valid_id))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_printer_validators_block_injection() {
        assert!(validate_printer_name("HP_LaserJet-M404").is_ok());
        assert!(validate_printer_name("-bad").is_err());
        assert!(validate_printer_name("hp; rm -rf /").is_err());

        assert!(validate_printer_uri("ipp://192.168.1.50:631/ipp/print").is_ok());
        assert!(validate_printer_uri("usb://Canon/MF240?serial=12345").is_ok());
        assert!(validate_printer_uri("file:///etc/shadow").is_err());
        assert!(validate_printer_uri("ipp://1.2.3.4;id").is_err());

        assert!(validate_job_id("HP_LaserJet-14").is_ok());
        assert!(validate_job_id("-a;id").is_err());
    }

    #[test]
    fn test_parse_lpstat_and_lpinfo() {
        let (def, printers) = parse_lpstat_output(
            "printer HP_LaserJet is idle.  enabled since Mon 27 Dec 2026\nprinter Canon_USB disabled since Mon 27 Dec 2026\n",
            "device for HP_LaserJet: ipp://192.168.1.50/ipp/print\ndevice for Canon_USB: usb://Canon/MF240\n",
            "system default destination: HP_LaserJet\n",
        );
        assert_eq!(def.as_deref(), Some("HP_LaserJet"));
        assert_eq!(printers.len(), 2);
        assert!(printers[0].is_default && printers[0].state == "idle");
        assert_eq!(printers[1].state, "disabled");

        let found = parse_lpinfo_discovered(
            "network ipp\ndirect usb://Canon/MF240?serial=ABC\nnetwork ipp://192.168.1.50:631/ipp/print\n",
        );
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].transport, "USB");
        assert_eq!(found[1].transport, "IPP/AirPrint");
    }
}
