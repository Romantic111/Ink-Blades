/**
 * 运行时环境检测适配器
 * 隔离 Tauri 桌面端、Tauri Android 移动端与普通 Web 浏览器预览差异
 */

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

export function isAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export type ClientPlatform = 'windows' | 'android' | 'web';

export function isDesktop(): boolean {
  return isTauri() && !isAndroid();
}

export function getClientPlatform(): ClientPlatform {
  if (!isTauri()) return 'web';
  return isAndroid() ? 'android' : 'windows';
}
