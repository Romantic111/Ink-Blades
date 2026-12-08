import { isDesktopTauri } from './desktop';
import { getStoredItem, removeStoredItem, setStoredItem } from './storage';

export interface ChatCacheLocation {
  folder: string;
  isCustom: boolean;
}

let nativeCacheAvailable: Promise<boolean> | undefined;
let pendingWrite = Promise.resolve();

export async function getChatCacheLocation(): Promise<ChatCacheLocation | null> {
  if (!isDesktopTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<ChatCacheLocation>('chat_cache_location');
  } catch {
    // 旧安装包仍可通过原有存储读取聊天缓存。
    return null;
  }
}

function usesNativeCache(): Promise<boolean> {
  return nativeCacheAvailable ??= getChatCacheLocation().then(Boolean);
}

export async function changeChatCacheFolder(reset: boolean): Promise<ChatCacheLocation | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ChatCacheLocation | null>(reset ? 'reset_chat_cache_folder' : 'choose_chat_cache_folder');
}

export async function readChatSnapshot(key: string): Promise<string | null> {
  if (!(await usesNativeCache())) return getStoredItem(key);
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const snapshot = await invoke<string | null>('read_chat_snapshot', { key });
    if (snapshot !== null) return snapshot;

    const previous = await getStoredItem(key);
    if (previous !== null) {
      // 新位置保存成功后再移除升级前的同账号快照。
      void writeChatSnapshot(key, previous).then(() => removeStoredItem(key)).catch(() => {});
    }
    return previous;
  } catch {
    return getStoredItem(key);
  }
}

export function writeChatSnapshot(key: string, snapshot: string): Promise<void> {
  const write = pendingWrite.then(async () => {
    if (!(await usesNativeCache())) {
      await setStoredItem(key, snapshot);
      return;
    }
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('write_chat_snapshot', { key, snapshot });
  });
  pendingWrite = write.catch(() => {});
  return write;
}
