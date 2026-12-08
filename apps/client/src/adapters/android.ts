/**
 * Android 原生桥接适配器
 * 负责状态栏深浅主题同步及系统返回手势/返回键路由拦截
 */

declare global {
  interface Window {
    __INK_ANDROID_UI__?: {
      setTheme?: (isDark: boolean) => void;
    };
    __inkHandleAndroidBack?: () => boolean;
  }
}

/** 同步 Android 原生状态栏图标亮暗与顶部背景色 */
export function syncAndroidSystemTheme(isDark: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.__INK_ANDROID_UI__?.setTheme?.(isDark);
  } catch {
    // 非 Android WebView 环境下忽略
  }
}

/** 注册 Android 系统返回键处理函数，返回清理函数 */
export function registerAndroidBackHandler(handler: () => boolean): () => void {
  if (typeof window === 'undefined') return () => {};
  window.__inkHandleAndroidBack = handler;
  return () => {
    if (window.__inkHandleAndroidBack === handler) {
      delete window.__inkHandleAndroidBack;
    }
  };
}
