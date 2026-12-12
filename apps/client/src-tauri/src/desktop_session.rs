use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{File, OpenOptions, TryLockError},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::State;

fn try_lease(path: &Path) -> Result<Option<File>, String> {
    let file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

pub struct DesktopSession {
    folder: PathBuf,
    primary: Option<File>,
    account: Mutex<Option<(String, File)>>,
    values: Mutex<HashMap<String, String>>,
}

impl DesktopSession {
    pub fn new(folder: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let primary = try_lease(&folder.join("primary.lock"))?;
        Ok(Self {
            folder,
            primary,
            account: Mutex::new(None),
            values: Mutex::new(HashMap::new()),
        })
    }

    fn account_path(&self, account: &str) -> PathBuf {
        let digest: String = Sha256::digest(account.as_bytes())
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        self.folder.join(format!("{digest}.lock"))
    }
}

#[tauri::command]
pub fn desktop_is_secondary(state: State<'_, DesktopSession>) -> bool {
    state.primary.is_none()
}

#[tauri::command]
pub fn desktop_account_available(
    state: State<'_, DesktopSession>,
    account: String,
) -> Result<bool, String> {
    let current = state.account.lock().map_err(|e| e.to_string())?;
    if current.as_ref().is_some_and(|(key, _)| key == &account) {
        return Ok(true);
    }
    Ok(try_lease(&state.account_path(&account))?.is_some())
}

#[tauri::command]
pub fn desktop_claim_account(
    state: State<'_, DesktopSession>,
    account: String,
) -> Result<bool, String> {
    let mut current = state.account.lock().map_err(|e| e.to_string())?;
    if current.as_ref().is_some_and(|(key, _)| key == &account) {
        return Ok(true);
    }
    let Some(lease) = try_lease(&state.account_path(&account))? else {
        return Ok(false);
    };
    *current = Some((account, lease));
    Ok(true)
}

#[tauri::command]
pub fn desktop_release_account(state: State<'_, DesktopSession>) -> Result<(), String> {
    *state.account.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

#[tauri::command]
pub fn desktop_session_value(
    state: State<'_, DesktopSession>,
    key: String,
) -> Result<Option<String>, String> {
    Ok(state
        .values
        .lock()
        .map_err(|e| e.to_string())?
        .get(&key)
        .cloned())
}

#[tauri::command]
pub fn desktop_set_session_value(
    state: State<'_, DesktopSession>,
    key: String,
    value: Option<String>,
) -> Result<(), String> {
    let mut values = state.values.lock().map_err(|e| e.to_string())?;
    if let Some(value) = value {
        values.insert(key, value);
    } else {
        values.remove(&key);
    }
    Ok(())
}
