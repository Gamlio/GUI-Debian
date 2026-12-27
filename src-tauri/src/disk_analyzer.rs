use jwalk::WalkDir;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderNode {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub file_count: u64,
    pub is_dir: bool,
    pub children: Vec<FolderNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStat {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub extension: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskScanProgress {
    pub files_scanned: u64,
    pub bytes_scanned: u64,
    pub elapsed_ms: u64,
    pub current_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskScanResult {
    pub root: FolderNode,
    pub largest_files: Vec<FileStat>,
    pub total_size: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub elapsed_ms: u64,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub file_size: u64,
    pub wasted_bytes: u64,
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateReport {
    pub groups: Vec<DuplicateGroup>,
    pub total_wasted_bytes: u64,
    pub scanned_files: u64,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanCategory {
    pub id: String,
    pub title: String,
    pub description: String,
    pub path: String,
    pub total_bytes: u64,
    pub file_count: u64,
    pub sample_paths: Vec<String>,
}

pub struct ScanCancelState(pub Arc<AtomicBool>);

impl ScanCancelState {
    pub fn new() -> Self {
        Self(Arc::new(AtomicBool::new(false)))
    }
}

struct AccNode {
    size: u64,
    file_count: u64,
    direct_files: Vec<(String, String, u64)>,
    sub_dirs: Vec<String>,
}

fn is_virtual_linux_dir(path: &Path) -> bool {
    let s = path.to_string_lossy();
    s == "/proc" || s == "/sys" || s == "/dev" || s == "/run"
}

pub fn scan_disk_sync(
    app: &AppHandle,
    cancel: Arc<AtomicBool>,
    root_path: String,
) -> Result<DiskScanResult, String> {
    cancel.store(false, Ordering::SeqCst);
    let root = PathBuf::from(&root_path);
    if !root.exists() {
        return Err(format!("Đường dẫn không tồn tại: {}", root_path));
    }

    let start = Instant::now();
    let mut last_emit = Instant::now();
    let mut total_files = 0u64;
    let mut total_dirs = 0u64;
    let mut total_size = 0u64;
    let mut largest_files: Vec<FileStat> = Vec::with_capacity(64);
    let mut dir_map: HashMap<String, AccNode> = HashMap::with_capacity(4096);

    let root_key = normalize_key(&root);
    dir_map.insert(
        root_key.clone(),
        AccNode {
            size: 0,
            file_count: 0,
            direct_files: Vec::new(),
            sub_dirs: Vec::new(),
        },
    );

    let mut cancelled = false;

    for entry_res in WalkDir::new(&root)
        .skip_hidden(false)
        .follow_links(false)
        .parallelism(jwalk::Parallelism::RayonNewPool(0))
        .process_read_dir(|_depth, _path, _state, children| {
            children.retain(|res| {
                if let Ok(e) = res {
                    !is_virtual_linux_dir(&e.path())
                } else {
                    false
                }
            });
        })
    {
        if cancel.load(Ordering::Relaxed) {
            cancelled = true;
            break;
        }
        let Ok(entry) = entry_res else { continue };
        let path = entry.path();
        if path == root {
            continue;
        }
        let parent_key = path
            .parent()
            .map(normalize_key)
            .unwrap_or_else(|| root_key.clone());

        if entry.file_type().is_dir() {
            total_dirs += 1;
            let key = normalize_key(&path);
            dir_map.entry(key.clone()).or_insert_with(|| AccNode {
                size: 0,
                file_count: 0,
                direct_files: Vec::new(),
                sub_dirs: Vec::new(),
            });
            dir_map
                .entry(parent_key)
                .or_insert_with(|| AccNode {
                    size: 0,
                    file_count: 0,
                    direct_files: Vec::new(),
                    sub_dirs: Vec::new(),
                })
                .sub_dirs
                .push(key);
        } else if entry.file_type().is_file() {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            total_files += 1;
            total_size = total_size.saturating_add(size);

            let name = entry.file_name().to_string_lossy().to_string();
            let path_str = path.to_string_lossy().to_string();

            if largest_files.len() < 60 || size > largest_files.last().map(|f| f.size).unwrap_or(0) {
                let ext = path
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                largest_files.push(FileStat {
                    name: name.clone(),
                    path: path_str.clone(),
                    size,
                    extension: ext,
                });
                largest_files.sort_by(|a, b| b.size.cmp(&a.size));
                if largest_files.len() > 60 {
                    largest_files.truncate(60);
                }
            }

            let acc = dir_map.entry(parent_key).or_insert_with(|| AccNode {
                size: 0,
                file_count: 0,
                direct_files: Vec::new(),
                sub_dirs: Vec::new(),
            });
            acc.size = acc.size.saturating_add(size);
            acc.file_count += 1;
            if size >= 1_048_576 {
                acc.direct_files.push((name, path_str, size));
            }

            if last_emit.elapsed().as_millis() >= 160 {
                last_emit = Instant::now();
                let _ = app.emit(
                    "disk-scan-progress",
                    DiskScanProgress {
                        files_scanned: total_files,
                        bytes_scanned: total_size,
                        elapsed_ms: start.elapsed().as_millis() as u64,
                        current_path: path.to_string_lossy().to_string(),
                    },
                );
            }
        }
    }

    let root_node = build_tree(&root_key, &dir_map, 0, 4);

    Ok(DiskScanResult {
        root: root_node,
        largest_files,
        total_size,
        total_files,
        total_dirs,
        elapsed_ms: start.elapsed().as_millis() as u64,
        cancelled,
    })
}

fn normalize_key(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if s.len() > 1 && s.ends_with('/') {
        s.trim_end_matches('/').to_string()
    } else {
        s
    }
}

fn build_tree(
    key: &str,
    map: &HashMap<String, AccNode>,
    depth: usize,
    max_depth: usize,
) -> FolderNode {
    let name = Path::new(key)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| key.to_string());

    let Some(acc) = map.get(key) else {
        return FolderNode {
            name,
            path: key.to_string(),
            size: 0,
            file_count: 0,
            is_dir: true,
            children: Vec::new(),
        };
    };

    let mut total_size = acc.size;
    let mut total_files = acc.file_count;
    let mut children: Vec<FolderNode> = Vec::new();

    for sub in &acc.sub_dirs {
        let child = build_tree(sub, map, depth + 1, max_depth);
        total_size = total_size.saturating_add(child.size);
        total_files = total_files.saturating_add(child.file_count);
        if depth < max_depth && child.size > 0 {
            children.push(child);
        }
    }

    if depth < max_depth {
        for (fname, fpath, fsize) in &acc.direct_files {
            children.push(FolderNode {
                name: fname.clone(),
                path: fpath.clone(),
                size: *fsize,
                file_count: 1,
                is_dir: false,
                children: Vec::new(),
            });
        }
        children.sort_by(|a, b| b.size.cmp(&a.size));
        if children.len() > 28 {
            let tail = children.split_off(28);
            let tail_size: u64 = tail.iter().map(|c| c.size).sum();
            let tail_files: u64 = tail.iter().map(|c| c.file_count).sum();
            if tail_size > 0 {
                children.push(FolderNode {
                    name: format!("Khác ({} mục)", tail.len()),
                    path: key.to_string(),
                    size: tail_size,
                    file_count: tail_files,
                    is_dir: false,
                    children: Vec::new(),
                });
            }
        }
    }

    FolderNode {
        name,
        path: key.to_string(),
        size: total_size,
        file_count: total_files,
        is_dir: true,
        children,
    }
}

fn partial_blake3(path: &Path) -> Option<[u8; 32]> {
    let mut file = File::open(path).ok()?;
    let mut buf = [0u8; 4096];
    let n = file.read(&mut buf).ok()?;
    Some(*blake3::hash(&buf[..n]).as_bytes())
}

fn full_blake3(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hasher.finalize().to_hex().to_string())
}

pub fn find_duplicates_sync(root_path: String, min_size_bytes: u64) -> Result<DuplicateReport, String> {
    let start = Instant::now();
    let min_sz = min_size_bytes.max(1024);
    let scanned = AtomicU64::new(0);
    let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();

    for entry in WalkDir::new(&root_path)
        .skip_hidden(true)
        .follow_links(false)
        .process_read_dir(|_depth, _path, _state, children| {
            children.retain(|res| {
                if let Ok(e) = res {
                    !is_virtual_linux_dir(&e.path())
                } else {
                    false
                }
            });
        })
        .into_iter()
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        scanned.fetch_add(1, Ordering::Relaxed);
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        if size >= min_sz {
            by_size.entry(size).or_default().push(entry.path());
        }
    }

    let candidates: Vec<(u64, Vec<PathBuf>)> = by_size
        .into_iter()
        .filter(|(_, paths)| paths.len() >= 2)
        .collect();

    let groups: Vec<DuplicateGroup> = candidates
        .into_par_iter()
        .flat_map(|(file_size, paths)| {
            let mut by_partial: HashMap<[u8; 32], Vec<PathBuf>> = HashMap::new();
            for p in paths {
                if let Some(h) = partial_blake3(&p) {
                    by_partial.entry(h).or_default().push(p);
                }
            }
            let mut out = Vec::new();
            for (_, p_group) in by_partial {
                if p_group.len() < 2 {
                    continue;
                }
                let mut by_full: HashMap<String, Vec<String>> = HashMap::new();
                for p in p_group {
                    if let Some(fh) = full_blake3(&p) {
                        by_full
                            .entry(fh)
                            .or_default()
                            .push(p.to_string_lossy().to_string());
                    }
                }
                for (hash, mut files) in by_full {
                    if files.len() >= 2 {
                        files.sort();
                        let wasted = file_size.saturating_mul((files.len() as u64).saturating_sub(1));
                        out.push(DuplicateGroup {
                            hash: hash[..16].to_string(),
                            file_size,
                            wasted_bytes: wasted,
                            files,
                        });
                    }
                }
            }
            out
        })
        .collect();

    let mut groups = groups;
    groups.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));
    let total_wasted_bytes: u64 = groups.iter().map(|g| g.wasted_bytes).sum();
    groups.truncate(80);

    Ok(DuplicateReport {
        groups,
        total_wasted_bytes,
        scanned_files: scanned.load(Ordering::Relaxed),
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

fn measure_clean_dir(id: &str, title: &str, desc: &str, dir: PathBuf) -> Option<CleanCategory> {
    if !dir.exists() {
        return None;
    }
    let mut total_bytes = 0u64;
    let mut file_count = 0u64;
    let mut samples = Vec::new();

    for entry in WalkDir::new(&dir)
        .max_depth(3)
        .skip_hidden(false)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if entry.file_type().is_file() {
            file_count += 1;
            total_bytes = total_bytes.saturating_add(entry.metadata().map(|m| m.len()).unwrap_or(0));
            if samples.len() < 24 {
                samples.push(entry.path().to_string_lossy().to_string());
            }
        }
    }

    Some(CleanCategory {
        id: id.to_string(),
        title: title.to_string(),
        description: desc.to_string(),
        path: dir.to_string_lossy().to_string(),
        total_bytes,
        file_count,
        sample_paths: samples,
    })
}

pub fn scan_safe_temp_clean_sync() -> Vec<CleanCategory> {
    let mut cats = Vec::new();
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/tmp"));
    let cache_dir = dirs::cache_dir().unwrap_or_else(|| home.join(".cache"));

    let targets = [
        (
            "user_cache",
            "Bộ nhớ đệm ứng dụng (~/.cache)",
            "Tệp cache tạm của ứng dụng người dùng trên Debian",
            cache_dir.clone(),
        ),
        (
            "trash_files",
            "Thùng rác hệ thống",
            "Các tệp đã xóa nằm trong ~/.local/share/Trash/files",
            home.join(".local/share/Trash/files"),
        ),
        (
            "tmp_dir",
            "Thư mục tạm (/tmp)",
            "Tệp tạm hệ thống trong phiên làm việc",
            PathBuf::from("/tmp"),
        ),
        (
            "thumbnails",
            "Ảnh thu nhỏ (Thumbnails)",
            "Ảnh xem trước đã lưu trong ~/.cache/thumbnails",
            cache_dir.join("thumbnails"),
        ),
    ];

    for (id, title, desc, dir) in targets {
        if let Some(c) = measure_clean_dir(id, title, desc, dir) {
            cats.push(c);
        }
    }

    // Ensure top-level sample paths for easy safe cleanup
    let _ = fs::metadata(&home);
    cats
}
