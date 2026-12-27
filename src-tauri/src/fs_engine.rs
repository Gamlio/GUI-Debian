use base64::Engine;
use jwalk::WalkDir;
use nucleo_matcher::pattern::{CaseMatching, Normalization, Pattern};
use nucleo_matcher::{Config, Matcher, Utf32Str};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, UNIX_EPOCH};
use sysinfo::Disks;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub used_percent: f64,
    pub is_removable: bool,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickAccessItem {
    pub label: String,
    pub path: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified_ts: i64,
    pub extension: String,
    pub category: String,
    pub is_hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirListing {
    pub path: String,
    pub parent: Option<String>,
    pub entries: Vec<FileEntry>,
    pub total_dirs: usize,
    pub total_files: usize,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilePreview {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub modified_ts: i64,
    pub extension: String,
    pub kind: String, // "text" | "image" | "binary" | "dir"
    pub text_content: Option<String>,
    pub image_data_uri: Option<String>,
    pub truncated: bool,
    pub line_count: Option<usize>,
    pub blake3_hash: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub score: u32,
}

fn classify_ext(ext: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "dir";
    }
    match ext {
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "go" | "c" | "cpp" | "h" | "hpp" | "cs"
        | "java" | "json" | "toml" | "yaml" | "yml" | "html" | "css" | "scss" | "sql" | "sh"
        | "bash" | "zsh" | "md" | "xml" | "ini" | "cfg" | "conf" | "service" => "code",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "ico" | "avif" => "image",
        "mp4" | "mkv" | "avi" | "mov" | "webm" => "video",
        "mp3" | "wav" | "flac" | "ogg" | "m4a" | "aac" | "opus" => "audio",
        "zip" | "rar" | "7z" | "tar" | "gz" | "xz" | "zst" | "iso" | "deb" => "archive",
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "rtf" | "odt" => "doc",
        "appimage" | "bin" | "run" | "desktop" => "exe",
        _ => "other",
    }
}

fn is_pseudo_fs(fs_type: &str, mount: &str) -> bool {
    let low = fs_type.to_ascii_lowercase();
    if matches!(
        low.as_str(),
        "tmpfs"
            | "devtmpfs"
            | "squashfs"
            | "proc"
            | "sysfs"
            | "cgroup"
            | "cgroup2"
            | "efivarfs"
            | "nsfs"
            | "mqueue"
            | "hugetlbfs"
            | "debugfs"
            | "tracefs"
            | "fuse.portal"
            | "fusectl"
            | "pstore"
            | "autofs"
            | "ramfs"
    ) {
        return true;
    }
    mount.starts_with("/proc")
        || mount.starts_with("/sys")
        || mount.starts_with("/dev")
        || mount.starts_with("/run")
        || mount.starts_with("/snap")
}

pub fn get_drives() -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let mut out = Vec::new();
    let mut seen_mounts = HashSet::new();

    for d in disks.list() {
        let mount = d.mount_point().to_string_lossy().to_string();
        let fs_type = d.file_system().to_string_lossy().to_string();
        let total = d.total_space();
        if total == 0 || !seen_mounts.insert(mount.clone()) {
            continue;
        }
        // Keep root `/` even in Docker overlayfs; filter other pseudo filesystems
        if mount != "/" && is_pseudo_fs(&fs_type, &mount) {
            continue;
        }
        let avail = d.available_space();
        let used = total.saturating_sub(avail);
        let pct = (used as f64 / total as f64) * 100.0;
        let name = if mount == "/" {
            "Hệ thống (/)".to_string()
        } else if mount == "/home" {
            "Home (/home)".to_string()
        } else {
            let tail = Path::new(&mount)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(&mount);
            format!("{} ({})", tail, mount)
        };
        out.push(DriveInfo {
            name,
            mount_point: mount,
            file_system: fs_type,
            total_bytes: total,
            available_bytes: avail,
            used_bytes: used,
            used_percent: (pct * 10.0).round() / 10.0,
            is_removable: d.is_removable(),
            kind: format!("{:?}", d.kind()),
        });
    }

    if out.is_empty() {
        out.push(DriveInfo {
            name: "Hệ thống (/)".into(),
            mount_point: "/".into(),
            file_system: "ext4".into(),
            total_bytes: 1,
            available_bytes: 1,
            used_bytes: 0,
            used_percent: 0.0,
            is_removable: false,
            kind: "SSD".into(),
        });
    }

    out.sort_by(|a, b| a.mount_point.len().cmp(&b.mount_point.len()).then_with(|| a.mount_point.cmp(&b.mount_point)));
    out
}

pub fn get_quick_access() -> Vec<QuickAccessItem> {
    let mut items = Vec::new();
    let candidates: [(&str, Option<PathBuf>, &str); 8] = [
        ("Home", dirs::home_dir(), "home"),
        ("Desktop", dirs::desktop_dir(), "monitor"),
        ("Downloads", dirs::download_dir(), "download"),
        ("Documents", dirs::document_dir(), "file-text"),
        ("Pictures", dirs::picture_dir(), "image"),
        ("Videos", dirs::video_dir(), "film"),
        ("Music", dirs::audio_dir(), "music"),
        ("Root (/)", Some(PathBuf::from("/")), "home"),
    ];
    let mut seen = HashSet::new();
    for (label, maybe_path, icon) in candidates {
        if let Some(p) = maybe_path {
            let s = p.to_string_lossy().to_string();
            if p.exists() && seen.insert(s.clone()) {
                items.push(QuickAccessItem {
                    label: label.to_string(),
                    path: s,
                    icon: icon.to_string(),
                });
            }
        }
    }
    items
}

pub fn list_directory_sync(path: String, show_hidden: bool) -> Result<DirListing, String> {
    let start = Instant::now();
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("Đường dẫn không tồn tại: {}", path));
    }
    let read_dir = fs::read_dir(&target).map_err(|e| format!("Không thể đọc thư mục: {}", e))?;

    let mut entries = Vec::with_capacity(128);
    let mut total_dirs = 0usize;
    let mut total_files = 0usize;

    for entry in read_dir.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let hidden = name.starts_with('.');
        if !show_hidden && hidden {
            continue;
        }
        let full_path = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_dir = meta.is_dir();
        if is_dir {
            total_dirs += 1;
        } else {
            total_files += 1;
        }
        let size = if is_dir { 0 } else { meta.len() };
        let modified_ts = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let extension = if is_dir {
            String::new()
        } else {
            full_path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase()
        };
        let category = classify_ext(&extension, is_dir).to_string();

        entries.push(FileEntry {
            name,
            path: full_path.to_string_lossy().to_string(),
            is_dir,
            size,
            modified_ts,
            extension,
            category,
            is_hidden: hidden,
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let parent = target.parent().map(|p| p.to_string_lossy().to_string());

    Ok(DirListing {
        path: target.to_string_lossy().to_string(),
        parent,
        entries,
        total_dirs,
        total_files,
        elapsed_ms: (start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
    })
}

pub fn preview_file_sync(path: String) -> Result<FilePreview, String> {
    let p = PathBuf::from(&path);
    let meta = fs::metadata(&p).map_err(|e| format!("Không đọc được thông tin tệp: {}", e))?;
    let name = p
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.clone());
    let modified_ts = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    if meta.is_dir() {
        return Ok(FilePreview {
            path,
            name,
            size: 0,
            modified_ts,
            extension: String::new(),
            kind: "dir".into(),
            text_content: None,
            image_data_uri: None,
            truncated: false,
            line_count: None,
            blake3_hash: None,
        });
    }

    let size = meta.len();
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    let is_image = matches!(
        ext.as_str(),
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "ico"
    );
    if is_image && size <= 6 * 1024 * 1024 {
        if let Ok(bytes) = fs::read(&p) {
            let mime = match ext.as_str() {
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "webp" => "image/webp",
                "gif" => "image/gif",
                "bmp" => "image/bmp",
                "svg" => "image/svg+xml",
                "ico" => "image/x-icon",
                _ => "application/octet-stream",
            };
            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            let hash = blake3::hash(&bytes).to_hex().to_string();
            return Ok(FilePreview {
                path,
                name,
                size,
                modified_ts,
                extension: ext,
                kind: "image".into(),
                text_content: None,
                image_data_uri: Some(format!("data:{};base64,{}", mime, b64)),
                truncated: false,
                line_count: None,
                blake3_hash: Some(hash[..16].to_string()),
            });
        }
    }

    let is_text_ext = matches!(
        ext.as_str(),
        "rs" | "ts"
            | "tsx"
            | "js"
            | "jsx"
            | "json"
            | "toml"
            | "yaml"
            | "yml"
            | "md"
            | "txt"
            | "html"
            | "css"
            | "scss"
            | "py"
            | "go"
            | "c"
            | "cpp"
            | "h"
            | "hpp"
            | "sh"
            | "bash"
            | "conf"
            | "cfg"
            | "ini"
            | "log"
            | "xml"
            | "sql"
            | "env"
            | "desktop"
            | "service"
    );

    if is_text_ext || size <= 256 * 1024 {
        use std::io::Read;
        if let Ok(mut f) = fs::File::open(&p) {
            let cap = (size.min(128 * 1024)) as usize;
            let mut buf = vec![0u8; cap];
            if let Ok(n) = f.read(&mut buf) {
                buf.truncate(n);
                let is_utf8 = !buf.contains(&0) && std::str::from_utf8(&buf).is_ok();
                let hash = blake3::hash(&buf).to_hex().to_string();
                if is_utf8 {
                    let txt = String::from_utf8_lossy(&buf).to_string();
                    let line_count = txt.lines().count();
                    return Ok(FilePreview {
                        path,
                        name,
                        size,
                        modified_ts,
                        extension: ext,
                        kind: "text".into(),
                        text_content: Some(txt),
                        image_data_uri: None,
                        truncated: size > cap as u64,
                        line_count: Some(line_count),
                        blake3_hash: Some(hash[..16].to_string()),
                    });
                }
                return Ok(FilePreview {
                    path,
                    name,
                    size,
                    modified_ts,
                    extension: ext,
                    kind: "binary".into(),
                    text_content: None,
                    image_data_uri: None,
                    truncated: false,
                    line_count: None,
                    blake3_hash: Some(hash[..16].to_string()),
                });
            }
        }
    }

    Ok(FilePreview {
        path,
        name,
        size,
        modified_ts,
        extension: ext,
        kind: "binary".into(),
        text_content: None,
        image_data_uri: None,
        truncated: false,
        line_count: None,
        blake3_hash: None,
    })
}

pub fn fuzzy_search_sync(root: String, query: String, max_results: usize) -> Result<Vec<SearchHit>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let root_path = PathBuf::from(&root);
    if !root_path.exists() {
        return Err(format!("Không tìm thấy thư mục: {}", root));
    }

    let mut matcher = Matcher::new(Config::DEFAULT.match_paths());
    let pattern = Pattern::parse(q, CaseMatching::Ignore, Normalization::Smart);
    let mut buf = Vec::new();
    let mut hits = Vec::new();
    let mut visited = 0usize;

    for entry in WalkDir::new(&root_path)
        .max_depth(6)
        .skip_hidden(true)
        .process_read_dir(|_depth, _path, _state, children| {
            children.retain(|res| {
                if let Ok(e) = res {
                    let p = e.path();
                    let s = p.to_string_lossy();
                    !(s == "/proc" || s == "/sys" || s == "/dev" || s == "/run")
                } else {
                    false
                }
            });
        })
        .into_iter()
        .flatten()
    {
        visited += 1;
        if visited > 60_000 {
            break;
        }
        if entry.depth() == 0 {
            continue;
        }
        let name = entry.file_name().to_string_lossy();
        let hay = Utf32Str::new(&name, &mut buf);
        if let Some(score) = pattern.score(hay, &mut matcher) {
            let is_dir = entry.file_type().is_dir();
            let size = if is_dir {
                0
            } else {
                entry.metadata().map(|m| m.len()).unwrap_or(0)
            };
            hits.push(SearchHit {
                name: name.to_string(),
                path: entry.path().to_string_lossy().to_string(),
                is_dir,
                size,
                score,
            });
        }
    }

    hits.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.name.len().cmp(&b.name.len())));
    hits.truncate(max_results.min(200));
    Ok(hits)
}

pub fn compute_folder_size_sync(path: String) -> Result<(u64, u64), String> {
    let mut total_bytes = 0u64;
    let mut file_count = 0u64;
    for entry in WalkDir::new(&path)
        .skip_hidden(false)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if entry.file_type().is_file() {
            file_count += 1;
            total_bytes = total_bytes.saturating_add(entry.metadata().map(|m| m.len()).unwrap_or(0));
        }
    }
    Ok((total_bytes, file_count))
}

pub fn create_folder_sync(parent: String, name: String) -> Result<String, String> {
    let clean = name.trim();
    if clean.is_empty() || clean.contains('/') {
        return Err("Tên thư mục không hợp lệ".into());
    }
    let dest = PathBuf::from(&parent).join(clean);
    fs::create_dir(&dest).map_err(|e| format!("Không thể tạo thư mục: {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn rename_item_sync(path: String, new_name: String) -> Result<String, String> {
    let clean = new_name.trim();
    if clean.is_empty() || clean.contains('/') {
        return Err("Tên mới không hợp lệ".into());
    }
    let src = PathBuf::from(&path);
    let parent = src.parent().ok_or("Không xác định được thư mục cha")?;
    let dest = parent.join(clean);
    fs::rename(&src, &dest).map_err(|e| format!("Không thể đổi tên: {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn delete_to_trash_sync(paths: Vec<String>) -> Result<usize, String> {
    if paths.is_empty() {
        return Ok(0);
    }
    let mut count = 0usize;
    for p in &paths {
        if trash::delete(p).is_ok() {
            count += 1;
        } else {
            // Fallback for headless containers without XDG Trash permissions
            let pb = PathBuf::from(p);
            let res = if pb.is_dir() {
                fs::remove_dir_all(&pb)
            } else {
                fs::remove_file(&pb)
            };
            res.map_err(|e| format!("Không thể xóa {}: {}", p, e))?;
            count += 1;
        }
    }
    Ok(count)
}

pub fn open_with_default_sync(path: String) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(&path)
        .spawn()
        .map_err(|e| format!("Không thể mở {}: {}", path, e))?;
    Ok(())
}

pub fn reveal_in_explorer_sync(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let dir = if p.is_dir() {
        p
    } else {
        p.parent().map(Path::to_path_buf).unwrap_or(p)
    };
    open_with_default_sync(dir.to_string_lossy().to_string())
}
