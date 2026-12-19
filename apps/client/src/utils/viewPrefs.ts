/**
 * 视图偏好本地记忆工具：
 * 首次渲染同步读取 localStorage 防止闪烁，挂载后通过 adapters/storage 与桌面/安卓原生存储对齐。
 */
import { getStoredItem, setStoredItem } from '@/adapters/storage';

export function readSyncPref<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key) as T | null;
    if (raw && allowed.includes(raw)) return raw;
  } catch {
    // 忽略本地存储读取异常
  }
  return fallback;
}

export async function hydratePref<T extends string>(
  key: string,
  allowed: readonly T[],
  apply: (value: T) => void,
): Promise<void> {
  try {
    const raw = (await getStoredItem(key)) as T | null;
    if (raw && allowed.includes(raw)) {
      apply(raw);
    }
  } catch {
    // 忽略原生存储读取异常
  }
}

export function savePref<T extends string>(key: string, value: T): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // 忽略存储配额异常
    }
  }
  void setStoredItem(key, value);
}
