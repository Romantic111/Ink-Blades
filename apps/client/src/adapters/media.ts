import { getApiBaseUrl, getAuthToken, getPlatformFetch } from './http';

const MAX_CACHE_ITEMS = 120;
const objectUrlCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

function touchCache(key: string, url: string): void {
  if (objectUrlCache.has(key)) {
    objectUrlCache.delete(key);
  }
  objectUrlCache.set(key, url);
  while (objectUrlCache.size > MAX_CACHE_ITEMS) {
    const oldest = objectUrlCache.keys().next().value;
    if (!oldest) break;
    const oldUrl = objectUrlCache.get(oldest);
    objectUrlCache.delete(oldest);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
  }
}

/** 带 Bearer 鉴权拉取受保护的图片（头像、群头像、动态图片）并转为可复用的 Blob URL */
export async function fetchAuthorizedMedia(relativePath: string): Promise<string | null> {
  const base = getApiBaseUrl();
  const fullUrl = relativePath.startsWith('http://') || relativePath.startsWith('https://')
    ? relativePath
    : `${base}${relativePath}`;
  const token = new URL(fullUrl).origin === new URL(base).origin ? getAuthToken() : null;
  const cacheKey = `${token ?? 'guest'}::${fullUrl}`;

  const cached = objectUrlCache.get(cacheKey);
  if (cached) {
    touchCache(cacheKey, cached);
    return cached;
  }

  const pending = inflightRequests.get(cacheKey);
  if (pending) return pending;

  const task = (async () => {
    try {
      const fetcher = await getPlatformFetch();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetcher(fullUrl, { headers, cache: 'no-store' });
      if (!res.ok) return null;
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      touchCache(cacheKey, blobUrl);
      return blobUrl;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, task);
  return task;
}

/** 退出登录或切换服务器时清空图片对象缓存，释放内存 */
export function clearMediaCache(): void {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
}

/** 带 Bearer 鉴权下载聊天附件并触发本地保存 */
export async function downloadAuthorizedFile(relativePath: string, filename: string): Promise<boolean> {
  const base = getApiBaseUrl();
  const fullUrl = relativePath.startsWith('http://') || relativePath.startsWith('https://')
    ? relativePath
    : `${base}${relativePath}`;
  const token = new URL(fullUrl).origin === new URL(base).origin ? getAuthToken() : null;

  try {
    const fetcher = await getPlatformFetch();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetcher(fullUrl, { headers, cache: 'no-store' });
    if (!res.ok) return false;
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || 'attachment';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    return true;
  } catch {
    return false;
  }
}
