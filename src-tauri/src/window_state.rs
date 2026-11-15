use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct WindowState {
    /// 布局版本：旧文件没有该字段，升级后按新的默认尺寸打开一次
    #[serde(default)]
    pub version: u32,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub maximized: bool,
}

/// 3 = 默认窗口改为 1440×900 并按屏幕自适应，旧尺寸忽略一次
const WINDOW_STATE_VERSION: u32 = 3;

/// 与数据文件放在同一目录，便于整体搬迁。
fn state_path(app: &AppHandle) -> Option<PathBuf> {
    crate::storage::data_dir(app).ok().map(|dir| dir.join("window.json"))
}

pub fn restore(app: &AppHandle) {
    let Some(path) = state_path(app) else { return };
    let Ok(text) = fs::read_to_string(&path) else { return };
    let Ok(state) = serde_json::from_str::<WindowState>(&text) else {
        return;
    };
    let Some(win) = app.get_webview_window("main") else {
        return;
    };

    // 换机器/换显示器后旧尺寸可能超出屏幕，按当前显示器夹紧
    let monitor = win.current_monitor().ok().flatten();
    let (mut width, mut height) = (state.width, state.height);
    if let Some(monitor) = &monitor {
        width = width.min(monitor.size().width.saturating_sub(40)).max(960);
        height = height.min(monitor.size().height.saturating_sub(80)).max(640);
    }

    // 老版本保存的尺寸/位置不再沿用，让新的默认尺寸生效一次
    if state.version == WINDOW_STATE_VERSION && width >= 960 && height >= 640 {
        let _ = win.set_size(PhysicalSize::new(width, height));
    }

    if state.version != WINDOW_STATE_VERSION {
        return;
    }

    let on_screen = match &monitor {
        Some(monitor) => {
            let screen_w = monitor.size().width as i32;
            let screen_h = monitor.size().height as i32;
            state.x >= 0 && state.y >= 0 && state.x < screen_w - 120 && state.y < screen_h - 120
        }
        None => true,
    };
    if on_screen {
        let _ = win.set_position(PhysicalPosition::new(state.x, state.y));
    }
    if state.maximized {
        let _ = win.maximize();
    }
}

pub fn save(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(size), Ok(pos)) = (win.outer_size(), win.outer_position()) else {
        return;
    };
    let state = WindowState {
        version: WINDOW_STATE_VERSION,
        width: size.width,
        height: size.height,
        x: pos.x,
        y: pos.y,
        maximized: win.is_maximized().unwrap_or(false),
    };
    let Some(path) = state_path(app) else { return };
    if let Ok(text) = serde_json::to_string(&state) {
        let _ = fs::write(path, text);
    }
}
