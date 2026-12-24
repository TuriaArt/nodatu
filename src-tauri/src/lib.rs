mod audio;
mod osc;

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const PREVIEW_LABEL: &str = "preview";

#[tauri::command]
async fn open_preview_window(
    app: tauri::AppHandle,
    width: Option<f64>,
    height: Option<f64>,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(PREVIEW_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }

    let w = width.unwrap_or(960.0).clamp(320.0, 3840.0);
    let h = height.unwrap_or(540.0).clamp(200.0, 2160.0);

    WebviewWindowBuilder::new(
        &app,
        PREVIEW_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title("NodaTU · Просмотр")
    .inner_size(w, h)
    .min_inner_size(320.0, 200.0)
    .resizable(true)
    .background_color(tauri::window::Color(5, 6, 7, 255))
    .initialization_script("window.__NODATU_PREVIEW__ = true;")
    .build()
    .map_err(|err| format!("Не удалось открыть окно просмотра: {err}"))?;

    Ok(())
}

#[tauri::command]
fn close_preview_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(PREVIEW_LABEL) {
        window
            .close()
            .map_err(|err| format!("Не удалось закрыть окно просмотра: {err}"))?;
    }
    Ok(())
}

#[tauri::command]
fn is_preview_window_open(app: tauri::AppHandle) -> bool {
    app.get_webview_window(PREVIEW_LABEL).is_some()
}

#[tauri::command]
fn toggle_preview_fullscreen(app: tauri::AppHandle) -> Result<bool, String> {
    let window = app
        .get_webview_window(PREVIEW_LABEL)
        .ok_or_else(|| "Окно просмотра не открыто".to_string())?;
    let next = !window.is_fullscreen().unwrap_or(false);
    window
        .set_fullscreen(next)
        .map_err(|err| format!("Не удалось переключить полный экран: {err}"))?;
    Ok(next)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_preview_window,
            close_preview_window,
            is_preview_window_open,
            toggle_preview_fullscreen,
            audio::list_audio_devices,
            audio::start_audio_capture,
            audio::stop_audio_capture,
            audio::get_audio_snapshots,
            osc::start_osc_server,
            osc::stop_osc_server,
            osc::get_osc_snapshot,
            osc::clear_osc_entries,
            osc::send_test_osc
        ])
        .run(tauri::generate_context!())
        .expect("error while running NodaTU");
}
