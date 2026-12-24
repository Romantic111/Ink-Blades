use sha2::{Digest, Sha256};
use std::{
    io::Write,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::Manager;
use tauri_plugin_http::reqwest;

static BUSY: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub async fn install_native_update(app: tauri::AppHandle, version: String) -> Result<(), String> {
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("正在更新".into());
    }
    let result = download(app, version).await;
    BUSY.store(false, Ordering::Release);
    result
}

// 官方安装包和清单都优先直连，仅连接建立失败时再使用默认代理。
async fn official_get(url: String) -> Result<reqwest::Response, String> {
    let builder = || {
        reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(std::time::Duration::from_secs(5))
            .timeout(std::time::Duration::from_secs(300))
    };
    let direct = builder().no_proxy().build().map_err(|e| e.to_string())?;
    let result = direct.get(&url).send().await;
    let result = match result {
        Err(e) if e.is_connect() || e.is_timeout() => {
            builder()
                .build()
                .map_err(|e| e.to_string())?
                .get(url)
                .send()
                .await
        }
        other => other,
    };
    result
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())
}

async fn download(app: tauri::AppHandle, version: String) -> Result<(), String> {
    let semver = |s: &str| -> Option<[u32; 3]> {
        s.split('.')
            .map(|x| x.parse().ok())
            .collect::<Option<Vec<_>>>()?
            .try_into()
            .ok()
    };
    if semver(&version).ok_or("版本号无效")?
        <= semver(&app.package_info().version.to_string()).ok_or("无法读取本机版本")?
    {
        return Err("没有更高版本".into());
    }
    #[cfg(target_os = "windows")]
    let (key, suffix) = if matches!(
        tauri::utils::platform::bundle_type(),
        Some(tauri::utils::config::BundleType::Msi)
    ) {
        ("windowsMsi", "x64_zh-CN.msi")
    } else {
        ("windowsExe", "x64-setup.exe")
    };
    #[cfg(target_os = "android")]
    let (key, suffix) = ("androidApk", "android.apk");
    // 原生安装包只信任固定的官方 HTTPS 源，不接受网页传入的链接或哈希。
    let origin = "https://sjd-action.top";
    let meta = official_get(format!("{origin}/api/client/update"))
        .await?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;
    let info: serde_json::Value = serde_json::from_slice(&meta).map_err(|_| "更新清单格式错误")?;
    let name = format!("InkBlades_{version}_{suffix}");
    let path = format!("/downloads/{name}");
    let hash = info["sha256"][key]
        .as_str()
        .filter(|s| s.len() == 64)
        .ok_or("安装包尚未发布校验信息")?;
    if info["downloads"][key] != path {
        return Err("版本已变化或缺少对应安装包，请重新检查".into());
    }
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("updates");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut tmp = tempfile::NamedTempFile::new_in(&dir).map_err(|e| e.to_string())?;
    let mut response = official_get(format!("{origin}{path}")).await?;
    let mut sum = Sha256::new();
    let mut n = 0;
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        n += chunk.len();
        if n > 512 * 1024 * 1024 {
            return Err("安装包过大".into());
        }
        sum.update(&chunk);
        tmp.write_all(&chunk).map_err(|e| e.to_string())?;
    }
    if n == 0
        || sum
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
            != hash
    {
        return Err("安装包校验失败，请重试".into());
    }
    let dest = dir.join(name);
    drop(tmp.persist(&dest).map_err(|e| e.to_string())?);
    #[cfg(target_os = "windows")]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener()
            .open_path(dest.to_string_lossy().into_owned(), None::<&str>)
            .map_err(|e| e.to_string())?;
        app.exit(0);
    }
    Ok(())
}
