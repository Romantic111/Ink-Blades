// 工作台本地草稿持久化工具：切换页面或刷新后自动恢复未提交内容，按用户 UID 隔离。

const MAX_ENTRIES = 24;

interface StoredDraftEntry<T> {
  value: T;
  updatedAt: number;
}

function storageKey(scope: string, uid?: number | string | null): string {
  return `ib-workbench-draft:${scope}:${uid ?? 'anon'}`;
}

function readAll<T>(scope: string, uid?: number | string | null): Record<string, StoredDraftEntry<T>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey(scope, uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, StoredDraftEntry<T>>;
  } catch {
    return {};
  }
}

function writeAll<T>(scope: string, uid: number | string | null | undefined, map: Record<string, StoredDraftEntry<T>>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    if (!entries.length) {
      window.localStorage.removeItem(storageKey(scope, uid));
      return;
    }
    // 超过上限时仅保留最近修改的草稿，防止本地存储膨胀。
    const trimmed =
      entries.length > MAX_ENTRIES
        ? Object.fromEntries(entries.sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0)).slice(0, MAX_ENTRIES))
        : map;
    window.localStorage.setItem(storageKey(scope, uid), JSON.stringify(trimmed));
  } catch {
    // 无痕模式或存储空间不足时静默降级，不阻断编辑。
  }
}

export function loadWorkbenchDraft<T>(scope: string, uid: number | string | null | undefined, key: string): T | undefined {
  const all = readAll<T>(scope, uid);
  return all[key]?.value;
}

export function saveWorkbenchDraft<T>(scope: string, uid: number | string | null | undefined, key: string, value: T): void {
  const all = readAll<T>(scope, uid);
  all[key] = { value, updatedAt: Date.now() };
  writeAll(scope, uid, all);
}

export function clearWorkbenchDraft(scope: string, uid: number | string | null | undefined, key: string): void {
  const all = readAll<unknown>(scope, uid);
  if (!(key in all)) return;
  delete all[key];
  writeAll(scope, uid, all);
}
