import { isTauri } from './runtime';
import { getDesktopSessionMode, getDesktopSessionValue, setDesktopSessionValue } from './desktopSession';

const STORE_FILE = 'ink-blades-state.json';
const SHARED_READ_KEYS = new Set(['ink-blades-saved-accounts', 'ink-blades-remembered-qq', 'ink-blades-server-url']);

type StoreInstance = {
  get<T>(key: string): Promise<T | null | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  save(): Promise<void>;
};

let storePromise: Promise<StoreInstance> | null = null;

async function getStore(): Promise<StoreInstance> {
  if (!storePromise) {
    storePromise = import('@tauri-apps/plugin-store').then(({ load }) =>
      load(STORE_FILE, { autoSave: true, defaults: {} }) as Promise<StoreInstance>
    );
  }
  return storePromise;
}

/** 读取本地持久化键值（Tauri 下使用 tauri-plugin-store，浏览器预览下使用 localStorage） */
export async function getStoredItem(key: string): Promise<string | null> {
  if (await getDesktopSessionMode() === 'secondary') {
    const value = await getDesktopSessionValue(key);
    if (value !== null || !SHARED_READ_KEYS.has(key)) return value;
  }
  if (isTauri()) {
    try {
      const store = await getStore();
      const val = await store.get<string>(key);
      if (typeof val === 'string') return val;
    } catch {
      // 插件异常时回退到 localStorage
    }
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 写入本地持久化键值并立即落盘 */
export async function setStoredItem(key: string, value: string): Promise<void> {
  if (await getDesktopSessionMode() === 'secondary') {
    await setDesktopSessionValue(key, value);
    return;
  }
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 忽略浏览器隐私模式限制
  }
  if (isTauri()) {
    try {
      const store = await getStore();
      await store.set(key, value);
      await store.save();
    } catch {
      // 忽略插件写入异常
    }
  }
}

/** 删除本地持久化键值 */
export async function removeStoredItem(key: string): Promise<void> {
  if (await getDesktopSessionMode() === 'secondary') {
    await setDesktopSessionValue(key, SHARED_READ_KEYS.has(key) ? '' : null);
    return;
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 忽略
  }
  if (isTauri()) {
    try {
      const store = await getStore();
      await store.delete(key);
      await store.save();
    } catch {
      // 忽略
    }
  }
}
