use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, Write},
    os::windows::ffi::OsStringExt,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};
use tauri::{Manager, WebviewWindow};
use windows::{
    core::{w, HRESULT},
    Win32::{
        Foundation::HWND,
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED,
        },
        UI::Shell::{
            FileOpenDialog, IFileOpenDialog, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS,
            SIGDN_FILESYSPATH,
        },
    },
};

const CACHE_FILE: &str = "ink-blades-chat-cache-v1.json";
const FOLDER_SETTING: &str = "chat-cache-folder-v1.json";
static CACHE_LOCK: Mutex<()> = Mutex::new(());

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct ChatCache {
    snapshots: BTreeMap<String, String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CacheLocation {
    folder: PathBuf,
    is_custom: bool,
}

fn lock_cache() -> Result<MutexGuard<'static, ()>, String> {
    CACHE_LOCK.lock().map_err(|err| err.to_string())
}

fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> io::Result<Option<T>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err),
    }
}

fn write_json(path: &Path, value: &impl Serialize) -> io::Result<()> {
    let folder = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(folder)?;
    let mut file = tempfile::NamedTempFile::new_in(folder)?;
    serde_json::to_writer(file.as_file_mut(), value)?;
    file.flush()?;
    file.as_file().sync_all()?;
    file.persist(path).map_err(|err| err.error)?;
    Ok(())
}

fn cache_root(window: &WebviewWindow) -> Result<PathBuf, String> {
    if window.label() != "main" {
        return Err("请在主窗口管理聊天缓存。".into());
    }
    window
        .path()
        .app_local_data_dir()
        .map_err(|err| err.to_string())
}

fn location(root: &Path) -> io::Result<CacheLocation> {
    let custom: Option<PathBuf> = read_json(&root.join(FOLDER_SETTING))?.flatten();
    Ok(CacheLocation {
        is_custom: custom.is_some(),
        folder: custom.unwrap_or_else(|| root.join("chat-cache")),
    })
}

fn read_cache(folder: &Path) -> io::Result<ChatCache> {
    Ok(read_json(&folder.join(CACHE_FILE))?.unwrap_or_default())
}

fn change_location(root: &Path, custom: Option<PathBuf>) -> io::Result<CacheLocation> {
    let current = location(root)?;
    let folder = custom.clone().unwrap_or_else(|| root.join("chat-cache"));
    let mut target = read_cache(&folder)?;
    if current.folder != folder {
        target
            .snapshots
            .extend(read_cache(&current.folder)?.snapshots);
    }
    // 先确认新位置可落盘，再切换设置。保留原文件，写入失败时仍可使用原目录。
    write_json(&folder.join(CACHE_FILE), &target)?;
    write_json(&root.join(FOLDER_SETTING), &custom)?;
    Ok(CacheLocation {
        folder,
        is_custom: custom.is_some(),
    })
}

#[tauri::command]
pub(crate) fn chat_cache_location(window: WebviewWindow) -> Result<CacheLocation, String> {
    let root = cache_root(&window)?;
    let _lock = lock_cache()?;
    location(&root).map_err(|err| err.to_string())
}

#[tauri::command]
pub(crate) async fn read_chat_snapshot(
    window: WebviewWindow,
    key: String,
) -> Result<Option<String>, String> {
    let root = cache_root(&window)?;
    let _lock = lock_cache()?;
    let cache = location(&root).and_then(|setting| read_cache(&setting.folder));
    cache
        .map(|mut cache| cache.snapshots.remove(&key))
        .map_err(|err| err.to_string())
}

#[tauri::command]
pub(crate) async fn write_chat_snapshot(
    window: WebviewWindow,
    key: String,
    snapshot: String,
) -> Result<(), String> {
    let root = cache_root(&window)?;
    let _lock = lock_cache()?;
    let write = || -> io::Result<()> {
        let folder = location(&root)?.folder;
        let mut cache = read_cache(&folder)?;
        if cache.snapshots.get(&key) == Some(&snapshot) {
            return Ok(());
        }
        cache.snapshots.insert(key, snapshot);
        write_json(&folder.join(CACHE_FILE), &cache)
    };
    write().map_err(|err| err.to_string())
}

#[tauri::command]
pub(crate) async fn reset_chat_cache_folder(
    window: WebviewWindow,
) -> Result<CacheLocation, String> {
    let root = cache_root(&window)?;
    let _lock = lock_cache()?;
    change_location(&root, None).map_err(|err| err.to_string())
}

#[tauri::command]
pub(crate) async fn choose_chat_cache_folder(
    window: WebviewWindow,
) -> Result<Option<CacheLocation>, String> {
    let root = cache_root(&window)?;
    let owner = window.hwnd().map_err(|err| err.to_string())?.0 as isize;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = pick_folder(owner).map_err(|err| err.to_string())? else {
            return Ok(None);
        };
        let _lock = lock_cache()?;
        change_location(&root, Some(folder))
            .map(Some)
            .map_err(|err| err.to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}

fn pick_folder(owner: isize) -> windows::core::Result<Option<PathBuf>> {
    struct ComApartment;
    impl Drop for ComApartment {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }

    // 在拥有 STA 的专用调用线程上打开原生对话框，关闭后回收 COM 资源。
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let _apartment = ComApartment;
        let dialog: IFileOpenDialog =
            CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        dialog.SetOptions(dialog.GetOptions()? | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)?;
        dialog.SetTitle(w!("选择聊天缓存目录"))?;
        if let Err(err) = dialog.Show(Some(HWND(owner as *mut _))) {
            if err.code() == HRESULT::from_win32(1223) {
                return Ok(None);
            }
            return Err(err);
        }
        let item = dialog.GetResult()?;
        let name = item.GetDisplayName(SIGDN_FILESYSPATH)?;
        let path = PathBuf::from(std::ffi::OsString::from_wide(name.as_wide()));
        CoTaskMemFree(Some(name.0.cast()));
        Ok(Some(path))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn changing_location_preserves_snapshots_and_can_reset() {
        let root = tempfile::tempdir().unwrap();
        let custom = tempfile::tempdir().unwrap();
        let default = location(root.path()).unwrap();
        let cache = ChatCache {
            snapshots: BTreeMap::from([("account-1".into(), "first".into())]),
        };
        write_json(&default.folder.join(CACHE_FILE), &cache).unwrap();

        let selected = change_location(root.path(), Some(custom.path().to_path_buf())).unwrap();
        assert!(selected.is_custom);
        assert_eq!(location(root.path()).unwrap().folder, custom.path());
        let mut copied = read_cache(custom.path()).unwrap();
        assert_eq!(copied.snapshots, cache.snapshots);
        copied.snapshots.insert("account-2".into(), "second".into());
        write_json(&custom.path().join(CACHE_FILE), &copied).unwrap();

        let reset = change_location(root.path(), None).unwrap();
        assert!(!reset.is_custom);
        assert_eq!(
            read_cache(&reset.folder).unwrap().snapshots,
            copied.snapshots
        );
    }

    #[test]
    fn leaving_location_unchanged_when_target_cannot_be_written() {
        let root = tempfile::tempdir().unwrap();
        let invalid = root.path().join("file");
        fs::write(&invalid, "existing").unwrap();

        assert!(change_location(root.path(), Some(invalid.clone())).is_err());
        assert!(!location(root.path()).unwrap().is_custom);
        assert_eq!(fs::read_to_string(invalid).unwrap(), "existing");
    }
}
