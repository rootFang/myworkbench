mod storage;
mod window_state;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, AppHandle, Manager};

static CLOSING: AtomicBool = AtomicBool::new(false);

/// 选一个可写的 WebView2 缓存目录：默认 %LOCALAPPDATA%，不可写时退到程序目录与临时目录。
fn webview_data_dir(app: &AppHandle) -> PathBuf {
    let mut candidates: Vec<PathBuf> = Vec::new();
    // 便携模式：缓存也留在程序目录，不往宿主机器写东西
    if let Some(root) = storage::portable_root() {
        candidates.push(root.join("webview-data"));
    }
    if let Ok(dir) = app.path().app_local_data_dir() {
        candidates.push(dir);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("webview-data"));
        }
    }
    candidates.push(std::env::temp_dir().join("workbench-webview"));

    for dir in candidates {
        if storage::writable_dir(&dir) {
            return dir;
        }
    }
    std::env::temp_dir()
}

pub fn run() {
    // 便携分发时目标机器可能没有 WebView2，先给出可读的提示再退出
    if tauri::webview_version().is_err() {
        rfd::MessageDialog::new()
            .set_title("Workbench 无法启动")
            .set_description(
                "缺少 Microsoft Edge WebView2 运行时。\n\n\
                 Windows 11 已内置；Windows 10 请先安装：\n\
                 https://go.microsoft.com/fwlink/p/?LinkId=2124703",
            )
            .set_level(rfd::MessageLevel::Error)
            .set_buttons(rfd::MessageButtons::Ok)
            .show();
        return;
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            storage::load_workspace,
            storage::save_workspace,
            storage::export_workspace,
            storage::export_text_file,
            storage::export_binary_file,
            storage::export_dir,
            storage::import_workspace,
            storage::open_data_dir,
            storage::open_path_dir,
            storage::list_dir,
            storage::data_path,
        ])
        .setup(|app| {
            // 配置式窗口无法指定 WebView2 缓存目录，这里手动创建以便在受限环境回退
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("index.html".into()))
                .title("Workbench")
                .inner_size(1440.0, 900.0)
                .min_inner_size(960.0, 640.0)
                .center()
                .data_directory(webview_data_dir(app.handle()))
                .build()?;
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = window.current_monitor() {
                    let scale = monitor.scale_factor();
                    let width = (monitor.size().width as f64 / scale - 80.0).clamp(960.0, 1440.0);
                    let height = (monitor.size().height as f64 / scale - 120.0).clamp(640.0, 900.0);
                    let _ = window.set_size(tauri::LogicalSize::new(width, height));
                    let _ = window.center();
                }
            }
            window_state::restore(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // 只拦截一次：先让前端把防抖中的写入落盘，再真正关闭。
                if CLOSING.swap(true, Ordering::SeqCst) {
                    return;
                }
                window_state::save(window.app_handle());
                api.prevent_close();
                let _ = window.emit("wb://flush", ());
                let win = window.clone();
                std::thread::spawn(move || {
                    // 前端 flush 后通常会立刻 destroy；这里是兜底，避免卡住关不掉。
                    std::thread::sleep(std::time::Duration::from_millis(600));
                    let _ = win.destroy();
                });
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
