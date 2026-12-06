use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    borrow::Cow,
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::OnceLock,
};
use tauri::{
    utils::assets::{AssetKey, AssetsIter, CspHash},
    App, Assets, Manager, Wry,
};
use tauri_plugin_http::reqwest;

const LIMIT: usize = 64 * 1024 * 1024;

fn root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("ui-cache")
        .join(app.package_info().version.to_string()))
}

fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn valid_id(id: &str) -> bool {
    id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit())
}
fn safe_path(path: &str) -> bool {
    path.len() <= 200
        && path.split('/').all(|part| {
            !part.is_empty()
                && !part.starts_with('.')
                && part
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
        })
}

fn active(root: &Path) -> Option<String> {
    let id = fs::read_to_string(root.join("active")).ok()?;
    (valid_id(&id) && root.join(&id).join("index.html").is_file()).then_some(id)
}

pub struct CachedAssets {
    bundled: Box<dyn Assets<Wry>>,
    root: OnceLock<PathBuf>,
}

impl CachedAssets {
    pub fn new(bundled: Box<dyn Assets<Wry>>) -> Self {
        Self {
            bundled,
            root: OnceLock::new(),
        }
    }
}

impl Assets<Wry> for CachedAssets {
    fn setup(&self, app: &App<Wry>) {
        self.bundled.setup(app);
        if let Ok(path) = root(app.handle()) {
            let _ = self.root.set(path);
        }
    }
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let path = key.as_ref().trim_start_matches('/');
        if let Some(root) = self.root.get() {
            if path.is_empty() || path == "index.html" {
                if let Some(id) = active(root) {
                    // 保留独立聊天窗口的路由片段。
                    let page = format!("<meta charset=utf-8><script>location.replace('/_ink/{id}/index.html'+location.hash)</script>");
                    return Some(Cow::Owned(page.into_bytes()));
                }
            }
            if let Some((id, file)) = path.strip_prefix("_ink/").and_then(|p| p.split_once('/')) {
                if valid_id(id) && safe_path(file) {
                    return fs::read(root.join(id).join(file)).ok().map(Cow::Owned);
                }
                return None;
            }
        }
        self.bundled.get(key)
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.bundled.iter()
    }
    fn csp_hashes(&self, key: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.bundled.csp_hashes(key)
    }
}

#[derive(Deserialize)]
struct Index {
    hash: String,
    files: Vec<FileEntry>,
}
#[derive(Deserialize)]
struct FileEntry {
    path: String,
    sha256: String,
    size: usize,
}

async fn download(
    client: &reqwest::Client,
    url: tauri::Url,
    limit: usize,
) -> Result<Vec<u8>, String> {
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if chunk.len() > limit - out.len() {
            return Err("更新资源超过大小限制".into());
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

pub async fn install(
    app: &tauri::AppHandle,
    entry: tauri::Url,
    expected: String,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;
    let resolve = |path: &str| entry.join(path).map_err(|e| e.to_string());
    let bytes = download(&client, resolve("files.json")?, 256 * 1024).await?;
    let index: Index = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    if index.hash != expected || expected.is_empty() || index.files.len() > 1024 {
        return Err("热更新版本已变化，请重新检查更新".into());
    }
    let root = root(app)?;
    let id = digest(&bytes);
    let generation = root.join(&id);
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    if !generation.is_dir() {
        let temp = tempfile::tempdir_in(&root).map_err(|e| e.to_string())?;
        let mut remaining = LIMIT;
        let mut names = HashSet::new();
        for f in index.files {
            if !safe_path(&f.path)
                || !valid_id(&f.sha256)
                || f.size > remaining
                || !names.insert(f.path.to_ascii_lowercase())
            {
                return Err("无效的热更新文件清单".into());
            }
            remaining -= f.size;
            let data = download(&client, resolve(&f.path)?, f.size).await?;
            if data.len() != f.size || digest(&data) != f.sha256 {
                return Err("热更新文件校验失败".into());
            }
            let path = temp.path().join(&f.path);
            fs::create_dir_all(path.parent().unwrap())
                .and_then(|_| fs::write(path, data))
                .map_err(|e| e.to_string())?;
        }
        if !temp.path().join("index.html").is_file() {
            return Err("缺少热更新入口".into());
        }
        if let Err(e) = fs::rename(temp.path(), &generation) {
            if !generation.is_dir() {
                return Err(e.to_string());
            }
        }
    }
    let mut marker = tempfile::NamedTempFile::new_in(&root).map_err(|e| e.to_string())?;
    marker
        .write_all(id.as_bytes())
        .and_then(|_| marker.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    marker
        .persist(root.join("active"))
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn reset(app: &tauri::AppHandle) -> Result<(), String> {
    match fs::remove_file(root(app)?.join("active")) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_complete_generations_are_restored() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let id = digest(b"test");
        fs::write(root.join("active"), &id).unwrap();
        assert_eq!(active(root), None);
        fs::create_dir(root.join(&id)).unwrap();
        fs::write(root.join(&id).join("index.html"), "ok").unwrap();
        assert_eq!(active(root), Some(id.clone()));
        // 用全新的资源提供器模拟重启，直接读取磁盘上的已验证资源。
        let fresh = CachedAssets::new(tauri::generate_context!().assets);
        fresh.root.set(root.to_path_buf()).unwrap();
        let page = fresh.get(&AssetKey::from("/index.html")).unwrap();
        assert!(String::from_utf8_lossy(&page).contains(&format!("/_ink/{id}/index.html")));
        let entry = AssetKey::from(format!("/_ink/{id}/index.html"));
        assert_eq!(fresh.get(&entry).unwrap().as_ref(), b"ok");
        fs::remove_file(root.join("active")).unwrap();
        let key = AssetKey::from("/index.html");
        assert_eq!(fresh.get(&key), fresh.bundled.get(&key));
        assert!(!safe_path("../active"));
        assert!(!safe_path("C:/active"));
    }
}
