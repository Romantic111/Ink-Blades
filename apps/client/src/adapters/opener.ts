import { isTauri } from './runtime';

/** 统一外部链接打开适配器（规避 Tauri WebView 拦截 window.open） */
export async function openExternalUrl(url: string): Promise<void> {
  if (isTauri()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
