mod hot_ui;
#[cfg(any(target_os="windows",target_os="android"))]
mod native_update;
#[cfg(target_os = "windows")]
mod desktop_session;
#[cfg(target_os = "windows")]
mod chat_cache;
#[cfg(desktop)]
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Manager;

#[cfg(desktop)]
static QUITTING: AtomicBool = AtomicBool::new(false);

#[cfg(desktop)]
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

#[cfg(target_os = "windows")]
fn build_badge_rgba(count: u32) -> Vec<u8> {
    // 绘制 32x32 红色任务栏角标（含白色外环，小数字 1-9 绘制简洁数字，9+ 绘制白点）
    let size = 32usize;
    let mut rgba = vec![0u8; size * size * 4];
    let center = 15.5f32;
    let outer_r = 14.5f32;
    let inner_r = 12.0f32;

    for y in 0..size {
        for x in 0..size {
            let dx = x as f32 - center;
            let dy = y as f32 - center;
            let dist = (dx * dx + dy * dy).sqrt();
            let idx = (y * size + x) * 4;
            if dist <= inner_r {
                // 朱红强调色 #9E2A2B
                rgba[idx] = 0x9E;
                rgba[idx + 1] = 0x2A;
                rgba[idx + 2] = 0x2B;
                rgba[idx + 3] = 0xFF;
            } else if dist <= outer_r {
                rgba[idx] = 0xFF;
                rgba[idx + 1] = 0xFF;
                rgba[idx + 2] = 0xFF;
                rgba[idx + 3] = 0xF0;
            }
        }
    }

    // 中心白色未读指示点（大尺寸下清晰可读）
    for y in 11..=20 {
        for x in 11..=20 {
            let dx = x as f32 - center;
            let dy = y as f32 - center;
            if (dx * dx + dy * dy).sqrt() <= if count > 9 { 4.2 } else { 3.5 } {
                let idx = (y * size + x) * 4;
                rgba[idx] = 0xFF;
                rgba[idx + 1] = 0xFF;
                rgba[idx + 2] = 0xFF;
                rgba[idx + 3] = 0xFF;
            }
        }
    }
    rgba
}

#[cfg(desktop)]
fn show_and_focus_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(desktop)]
fn sanitize_window_label(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    format!("popout-{}", cleaned.trim_matches('-'))
}

#[tauri::command]
fn set_taskbar_badge(app: tauri::AppHandle, count: u32) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if let Some(window) = app.get_webview_window("main") {
            if count == 0 {
                window.set_overlay_icon(None).map_err(|e| e.to_string())?;
            } else {
                let icon = Image::new_owned(build_badge_rgba(count), 32, 32);
                window
                    .set_overlay_icon(Some(icon))
                    .map_err(|e| e.to_string())?;
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, count);
    Ok(())
}

#[tauri::command]
fn focus_main_window(app: tauri::AppHandle, route_hash: Option<String>) -> Result<(), String> {
    #[cfg(desktop)]
    {
        show_and_focus_main(&app);
        if let Some(target) = route_hash.filter(|s| !s.is_empty()) {
            let _ = app.emit("desktop:navigate", target);
        }
    }
    #[cfg(not(desktop))]
    let _ = (app, route_hash);
    Ok(())
}

#[tauri::command]
async fn open_chat_window(
    app: tauri::AppHandle,
    key: String,
    title: String,
    x: Option<f64>,
    y: Option<f64>,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let label = sanitize_window_label(&key);
        if let Some(existing) = app.get_webview_window(&label) {
            let _ = existing.unminimize();
            let _ = existing.show();
            let _ = existing.set_focus();
            return Ok(());
        }

        // 在异步命令线程创建子窗口，并注入初始化路由，避免阻塞 Windows WebView2 主线程并兼容热更新跳转
        let key_json = serde_json::to_string(&key).map_err(|e| e.to_string())?;
        let init_script = format!(
            "if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {{ window.location.hash = '#/popout/' + encodeURIComponent({key_json}); }}"
        );
        let mut builder = WebviewWindowBuilder::new(&app, label, WebviewUrl::App("index.html".into()))
            .title(if title.trim().is_empty() {
                "Ink & Blades 会话".to_string()
            } else {
                title
            })
            .initialization_script(&init_script)
            .inner_size(520.0, 680.0)
            .min_inner_size(360.0, 480.0);

        if let (Some(pos_x), Some(pos_y)) = (x, y) {
            builder = builder.position(pos_x, pos_y);
        }
        builder.build().map_err(|e| e.to_string())?;
    }
    #[cfg(not(desktop))]
    let _ = (app, key, title, x, y);
    Ok(())
}

#[tauri::command]
fn set_window_mode(app: tauri::AppHandle, mode: String) -> Result<(), String> {
    #[cfg(desktop)]
    {
        if let Some(window) = app.get_webview_window("main") {
            if mode == "login" {
                let _ = window.set_resizable(true);
                let _ = window.set_min_size(Some(tauri::LogicalSize::new(400.0, 480.0)));
                let _ = window.set_size(tauri::LogicalSize::new(440.0, 520.0));
                let _ = window.set_resizable(false);
                let _ = window.center();
            } else {
                let _ = window.set_resizable(true);
                let _ = window.set_min_size(Some(tauri::LogicalSize::new(360.0, 640.0)));
                let _ = window.set_size(tauri::LogicalSize::new(1280.0, 840.0));
                let _ = window.center();
            }
        }
    }
    #[cfg(not(desktop))]
    let _ = (app, mode);
    Ok(())
}

fn is_allowed_hot_update_url(parsed: &tauri::Url) -> bool {
    let path_ok = parsed.path() == "/client-hot/index.html"
        && parsed.username().is_empty()
        && parsed.password().is_none();
    if !path_ok {
        return false;
    }
    let host = parsed.host_str().unwrap_or_default();
    (parsed.scheme() == "https" && host == "sjd-action.top" && parsed.port().is_none())
        || (cfg!(debug_assertions) && parsed.scheme() == "http" && host == "127.0.0.1")
}

#[tauri::command]
async fn apply_hot_update(app: tauri::AppHandle, url: String, hash: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|e| format!("热更新地址无效：{e}"))?;
    if !is_allowed_hot_update_url(&parsed) {
        return Err("仅允许从受信任服务端加载 /client-hot/ 热更新包。".to_string());
    }
    hot_ui::install(&app, parsed, hash).await
}

#[tauri::command]
fn reset_to_bundled_ui(app: tauri::AppHandle) -> Result<(), String> {
    hot_ui::reset(&app)?;
    #[cfg(any(target_os = "windows", target_os = "android"))]
    let raw_url = "http://tauri.localhost/index.html";
    #[cfg(not(any(target_os = "windows", target_os = "android")))]
    let raw_url = "tauri://localhost/index.html";

    let parsed = tauri::Url::parse(raw_url).map_err(|e| e.to_string())?;
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "未找到主窗口".to_string())?;
    window.navigate(parsed).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init());

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if !QUITTING.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        });

    let builder = builder.setup(|app| {
        #[cfg(target_os = "windows")]
        app.manage(desktop_session::DesktopSession::new(app.path().app_local_data_dir()?.join("desktop-sessions"))?);
        // 资源提供器就绪后再创建首窗，保证冷启动能读到已启用的离线版本。
        let config = app.config().app.windows.first().ok_or("缺少主窗口配置")?;
        tauri::WebviewWindowBuilder::from_config(app.handle(), config)?.build()?;
        #[cfg(desktop)]
        {
            let show_item =
                MenuItem::with_id(app, "show", "打开 Ink & Blades", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("Ink & Blades")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_and_focus_main(app),
                    "quit" => {
                        QUITTING.store(true, Ordering::SeqCst);
                        for (label, win) in app.webview_windows() {
                            if label != "main" {
                                let _ = win.destroy();
                            }
                        }
                        if let Some(main_win) = app.get_webview_window("main") {
                            let _ = main_win.destroy();
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_and_focus_main(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder.build(app)?;
        }
        Ok(())
    });

    let mut context = tauri::generate_context!();
    context.assets = Box::new(hot_ui::CachedAssets::new(context.assets));
    builder
        .invoke_handler(tauri::generate_handler![
            #[cfg(target_os = "windows")]
            desktop_session::desktop_is_secondary,
            #[cfg(target_os = "windows")]
            desktop_session::desktop_account_available,
            #[cfg(target_os = "windows")]
            desktop_session::desktop_claim_account,
            #[cfg(target_os = "windows")]
            desktop_session::desktop_release_account,
            #[cfg(target_os = "windows")]
            desktop_session::desktop_session_value,
            #[cfg(target_os = "windows")]
            desktop_session::desktop_set_session_value,
            #[cfg(target_os = "windows")]
            chat_cache::chat_cache_location,
            #[cfg(target_os = "windows")]
            chat_cache::choose_chat_cache_folder,
            #[cfg(target_os = "windows")]
            chat_cache::reset_chat_cache_folder,
            #[cfg(target_os = "windows")]
            chat_cache::read_chat_snapshot,
            #[cfg(target_os = "windows")]
            chat_cache::write_chat_snapshot,
            set_taskbar_badge,
            focus_main_window,
            open_chat_window,
            set_window_mode,
            #[cfg(any(target_os="windows",target_os="android"))]
            native_update::install_native_update,
            apply_hot_update,
            reset_to_bundled_ui
        ])
        .run(context)
        .expect("error while running Ink & Blades application");
}
