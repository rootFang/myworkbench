use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const DATA_FILE: &str = "data.json";
const TMP_FILE: &str = "data.json.tmp";
const BACKUP_FILE: &str = "data.bak.json";
/// 便携模式：设置该环境变量可把数据目录指向任意位置。
const DATA_DIR_ENV: &str = "WORKBENCH_DATA_DIR";
/// 便携模式标记文件：放在 exe 同目录即启用，数据与缓存都留在该目录。
const PORTABLE_FLAG: &str = "portable.txt";

#[derive(Serialize)]
pub struct LoadResult {
    pub json: Option<String>,
    pub recovered: bool,
    pub path: String,
    pub note: Option<String>,
}

#[derive(Serialize)]
pub struct TextExportResult {
    pub path: String,
    /// true 表示原位置不可写，已自动改存到数据目录
    pub fallback: bool,
}

/// 便携模式：exe 同目录存在 portable.txt 时返回该目录。
pub(crate) fn portable_root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.to_path_buf();
    if dir.join(PORTABLE_FLAG).is_file() {
        Some(dir)
    } else {
        None
    }
}

/// 目录是否真的可写：创建后写一个探针文件，避免只看 create_dir_all 的结果。
pub(crate) fn writable_dir(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".write-probe");
    let ok = fs::write(&probe, b"ok").is_ok();
    let _ = fs::remove_file(&probe);
    ok
}

pub(crate) fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(custom) = std::env::var(DATA_DIR_ENV) {
        if !custom.trim().is_empty() {
            candidates.push(PathBuf::from(custom));
        }
    }
    if let Some(root) = portable_root() {
        candidates.push(root.join("workbench-data"));
    }
    if let Ok(dir) = app.path().app_data_dir() {
        candidates.push(dir);
    }
    if let Ok(dir) = app.path().local_data_dir() {
        candidates.push(dir);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("workbench-data"));
        }
    }
    candidates.push(std::env::temp_dir().join("workbench-data"));

    for dir in candidates {
        if writable_dir(&dir) {
            return Ok(dir);
        }
    }
    Err("没有可写的数据目录，请检查磁盘权限".into())
}

fn data_path_of(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(DATA_FILE))
}

/// 读取并校验 JSON；任何一步失败都视为不可用。
fn read_valid_json(path: &Path) -> Option<String> {
    let text = fs::read_to_string(path).ok()?;
    if text.trim().is_empty() {
        return None;
    }
    serde_json::from_str::<serde_json::Value>(&text).ok()?;
    Some(text)
}

fn timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[tauri::command]
pub fn data_path(app: AppHandle) -> Result<String, String> {
    Ok(data_path_of(&app)?.display().to_string())
}

#[tauri::command]
pub fn load_workspace(app: AppHandle) -> Result<LoadResult, String> {
    let dir = data_dir(&app)?;
    let path = dir.join(DATA_FILE);
    let tmp = dir.join(TMP_FILE);
    let bak = dir.join(BACKUP_FILE);
    let display = path.display().to_string();

    if let Some(json) = read_valid_json(&path) {
        return Ok(LoadResult {
            json: Some(json),
            recovered: false,
            path: display,
            note: None,
        });
    }

    // 上次替换过程中崩溃：临时文件可能已经是完整内容
    if path.exists() {
        let corrupt = dir.join(format!("data.corrupt-{}.json", timestamp()));
        let _ = fs::rename(&path, &corrupt);
    }

    if let Some(json) = read_valid_json(&bak) {
        let _ = fs::write(&path, json.as_bytes());
        return Ok(LoadResult {
            json: Some(json),
            recovered: true,
            path: display,
            note: Some("数据文件损坏或缺失，已自动从备份恢复。".into()),
        });
    }

    if let Some(json) = read_valid_json(&tmp) {
        let _ = fs::write(&path, json.as_bytes());
        return Ok(LoadResult {
            json: Some(json),
            recovered: true,
            path: display,
            note: Some("数据文件缺失，已从上次未完成的写入中恢复。".into()),
        });
    }

    Ok(LoadResult {
        json: None,
        recovered: false,
        path: display,
        note: None,
    })
}

#[tauri::command]
pub fn save_workspace(app: AppHandle, json: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&json)
        .map_err(|e| format!("拒绝写入非法 JSON: {e}"))?;

    let dir = data_dir(&app)?;
    let path = dir.join(DATA_FILE);
    let tmp = dir.join(TMP_FILE);
    let bak = dir.join(BACKUP_FILE);

    fs::write(&tmp, json.as_bytes()).map_err(|e| format!("写入临时文件失败: {e}"))?;

    if path.exists() {
        // 备份失败不阻断保存，但保留最后一次成功备份
        let _ = fs::copy(&path, &bak);
        fs::remove_file(&path).map_err(|e| format!("替换数据文件失败: {e}"))?;
    }
    fs::rename(&tmp, &path).map_err(|e| format!("替换数据文件失败: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn export_workspace(json: String, path: String) -> Result<String, String> {
    serde_json::from_str::<serde_json::Value>(&json)
        .map_err(|e| format!("导出内容不是合法 JSON: {e}"))?;
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    fs::write(&target, json.as_bytes()).map_err(|e| format!("写入文件失败: {e}"))?;
    Ok(target.display().to_string())
}

#[tauri::command]
pub fn export_dir(app: AppHandle) -> Result<String, String> {
    let dir = data_dir(&app)?.join("exports");
    fs::create_dir_all(&dir).map_err(|e| format!("创建导出目录失败: {e}"))?;
    Ok(dir.display().to_string())
}

fn write_text(path: &Path, contents: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, contents.as_bytes())
}

/// 导出 CSV 等文本。目标位置没有写权限时，自动改存到数据目录的 exports\，
/// 并把实际路径返回给前端提示，避免用户只看到一句「拒绝访问」。
#[tauri::command]
pub fn export_text_file(
    app: AppHandle,
    path: String,
    contents: String,
) -> Result<TextExportResult, String> {
    let target = PathBuf::from(&path);
    match write_text(&target, &contents) {
        Ok(()) => Ok(TextExportResult {
            path: target.display().to_string(),
            fallback: false,
        }),
        Err(error) => {
            let dir = data_dir(&app)?.join("exports");
            fs::create_dir_all(&dir).map_err(|e| format!("创建备用导出目录失败: {e}"))?;
            let name = target
                .file_name()
                .and_then(|value| value.to_str())
                .filter(|value| !value.trim().is_empty())
                .unwrap_or("workbench-report.csv");
            let fallback = dir.join(name);
            write_text(&fallback, &contents).map_err(|e| {
                format!("原位置无写入权限（{error}），备用位置也写入失败：{e}")
            })?;
            Ok(TextExportResult {
                path: fallback.display().to_string(),
                fallback: true,
            })
        }
    }
}

fn write_bytes(path: &Path, data: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, data)
}

/// 导出 xlsx 等二进制文件，写不进去时自动改存到数据目录的 exports\。
#[tauri::command]
pub fn export_binary_file(
    app: AppHandle,
    path: String,
    data: Vec<u8>,
) -> Result<TextExportResult, String> {
    let target = PathBuf::from(&path);
    match write_bytes(&target, &data) {
        Ok(()) => Ok(TextExportResult {
            path: target.display().to_string(),
            fallback: false,
        }),
        Err(error) => {
            let dir = data_dir(&app)?.join("exports");
            fs::create_dir_all(&dir).map_err(|e| format!("创建备用导出目录失败: {e}"))?;
            let name = target
                .file_name()
                .and_then(|value| value.to_str())
                .filter(|value| !value.trim().is_empty())
                .unwrap_or("workbench-export.xlsx");
            let fallback = dir.join(name);
            write_bytes(&fallback, &data).map_err(|e| {
                format!("原位置无写入权限（{error}），备用位置也写入失败：{e}")
            })?;
            Ok(TextExportResult {
                path: fallback.display().to_string(),
                fallback: true,
            })
        }
    }
}

#[tauri::command]
pub fn import_workspace(app: AppHandle, path: String) -> Result<String, String> {
    let text = fs::read_to_string(&path).map_err(|e| format!("读取文件失败: {e}"))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|_| "文件不是合法的 JSON".to_string())?;

    let has_projects = value.get("projects").and_then(|v| v.as_array()).is_some();
    let has_tasks = value.get("tasks").and_then(|v| v.as_array()).is_some();
    if !has_projects || !has_tasks {
        return Err("文件不是 Workbench 数据（缺少 projects 或 tasks）".into());
    }

    // 导入前先备份当前数据，方便回退
    let dir = data_dir(&app)?;
    let current = dir.join(DATA_FILE);
    if current.exists() {
        let _ = fs::copy(&current, dir.join(BACKUP_FILE));
    }
    Ok(text)
}

#[derive(serde::Serialize)]
pub struct DirEntryInfo {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
    modified: Option<u64>,
}

#[derive(serde::Serialize)]
pub struct DirListing {
    path: String,
    entries: Vec<DirEntryInfo>,
}

#[tauri::command]
pub fn list_dir(path: String) -> Result<DirListing, String> {
    let input = PathBuf::from(&path);
    let dir = if input.is_file() {
        input.parent().unwrap_or(&input).to_path_buf()
    } else {
        input
    };
    let mut entries = Vec::new();
    for entry in std::fs::read_dir(&dir).map_err(|e| format!("读取目录失败: {e}"))? {
        let entry = match entry {
            Ok(value) => value,
            Err(_) => continue,
        };
        let metadata = match entry.metadata() {
            Ok(value) => value,
            Err(_) => continue,
        };
        entries.push(DirEntryInfo {
            name: entry.file_name().to_string_lossy().to_string(),
            path: entry.path().display().to_string(),
            is_dir: metadata.is_dir(),
            size: metadata.len(),
            modified: metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_millis() as u64),
        });
    }
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    entries.truncate(800);
    Ok(DirListing {
        path: dir.display().to_string(),
        entries,
    })
}

#[tauri::command]
pub fn open_data_dir(app: AppHandle) -> Result<(), String> {
    // 始终取数据文件的父目录，避免把 data.json 当成要打开的文件。
    let file = data_path_of(&app)?;
    let dir = file.parent().ok_or_else(|| "找不到数据目录".to_string())?;
    open_dir_path(dir)
}

#[tauri::command]
pub fn open_path_dir(path: String) -> Result<(), String> {
    open_dir_path(&PathBuf::from(path))
}

fn open_dir_path(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        // 传进来的是文件时，打开它所在的目录，而不是让 Windows 去打开这个文件。
        let dir = if path.is_file() {
            path.parent().unwrap_or(path)
        } else {
            path
        };
        // 先确保目录存在；自定义导出目录被删掉时，直接打开会报「找不到路径」。
        std::fs::create_dir_all(dir).map_err(|e| format!("创建目录失败: {e}"))?;

        use std::os::windows::ffi::OsStrExt;
        use windows::core::PCWSTR;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let operation: Vec<u16> = "open\0".encode_utf16().collect();
        let wide: Vec<u16> = dir
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        // ShellExecuteW 走 Windows 外壳，不依赖 PATH 里是否有 explorer.exe。
        // 必须显式传 "open"：传 NULL 在某些系统上会失败并误触发下面的兜底进程。
        let result = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(operation.as_ptr()),
                PCWSTR(wide.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if result.0 as isize > 32 {
            return Ok(());
        }

        // 受限环境（例如当前进程被放在 job 里）会返回 5；
        // 不在后端拉起 explorer/powershell，交给前端内置文件列表兜底，避免 CMD 闪窗。
        return Err(format!(
            "系统资源管理器不可用（ShellExecuteW 返回 {}）",
            result.0 as isize
        ));
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Ok(())
    }
}