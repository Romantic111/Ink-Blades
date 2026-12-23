import { isTauri } from './runtime';

const MOBILE_UA_RE = /android|iphone|ipad|ipod|mobile/i;

/** 判断当前是否处于桌面端 Tauri 运行环境（排除移动端与纯浏览器预览） */
export function isDesktopTauri(): boolean {
  if (!isTauri()) return false;
  if (typeof navigator !== 'undefined' && MOBILE_UA_RE.test(navigator.userAgent)) {
    return false;
  }
  return true;
}

/** 切换桌面端主窗口尺寸（P9 登录小窗 440×520 / 主工作区 1280×840） */
export async function setDesktopWindowMode(mode: 'login' | 'workspace'): Promise<void> {
  if (!isDesktopTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_window_mode', { mode });
  } catch {
    // 忽略窗口调整异常
  }
}

/** 更新 Windows 任务栏图标上的未读角标 */
export async function setTaskbarUnreadBadge(count: number): Promise<void> {
  if (!isDesktopTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_taskbar_badge', { count: Math.max(0, Math.floor(count)) });
  } catch {
    // 非 Windows 平台或旧内核环境下静默忽略
  }
}

/** 唤醒并聚焦主窗口，可选附带目标路由跳转 */
export async function focusMainWindow(routeHash?: string): Promise<void> {
  if (!isTauri()) {
    window.focus();
    return;
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('focus_main_window', { routeHash: routeHash ?? null });
  } catch {
    // 忽略窗口控制异常
  }
}

/** 拖出或点击按钮打开独立聊天子窗口 */
export async function openPopoutChatWindow(
  key: string,
  title: string,
  x?: number,
  y?: number,
): Promise<boolean> {
  if (isDesktopTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_chat_window', {
        key,
        title,
        x: typeof x === 'number' && Number.isFinite(x) ? x : null,
        y: typeof y === 'number' && Number.isFinite(y) ? y : null,
      });
      return true;
    } catch {
      return false;
    }
  }

  // 浏览器 E2E / 桌面调试回退：使用独立标签或弹窗打开 #/popout/:key
  const url = `${window.location.origin}${window.location.pathname}#/popout/${encodeURIComponent(key)}`;
  const win = window.open(url, `popout-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`, 'width=520,height=680');
  return Boolean(win);
}

/** 读取当前系统开机自启状态 */
export async function getAutostartEnabled(): Promise<boolean> {
  if (!isDesktopTauri()) return false;
  try {
    const { isEnabled } = await import('@tauri-apps/plugin-autostart');
    return await isEnabled();
  } catch {
    return false;
  }
}

/** 开启或关闭桌面端开机自启 */
export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isDesktopTauri()) return false;
  const { enable, disable, isEnabled } = await import('@tauri-apps/plugin-autostart');
  if (enabled) {
    await enable();
  } else {
    await disable();
  }
  return isEnabled();
}

/** 切换主窗口到远程 /client-hot/ 热更新 UI（Windows 与 Android 通用） */
export async function applyClientHotUpdate(fullUrl: string, hash: string): Promise<boolean> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('apply_hot_update', { url: fullUrl, hash });
      return true;
    } catch {
      return false;
    }
  }
  // 统一网页端直接刷新当前根页面即可获取服务端最新静态资源
  window.location.reload();
  return true;
}

/** 恢复主窗口到安装包内置的本地 UI */
export async function resetClientToBundledUi(): Promise<boolean> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('reset_to_bundled_ui');
      return true;
    } catch {
      return false;
    }
  }
  window.location.assign('/');
  return true;
}

/** 使用系统默认浏览器打开外部安装包下载地址 */
export async function openExternalDownload(url: string): Promise<void> {
  if (!url) return;
  if (isTauri()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // 回退到浏览器弹窗
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

let notificationListenerReady = false;
let lastNotificationRoute = '';
let desktopNavigateHandler: ((routeHash: string) => void) | null = null;

/** 注册通知点击与跨窗口导航回调 */
export async function bindDesktopNavigationListener(
  onNavigate: (routeHash: string) => void,
): Promise<void> {
  desktopNavigateHandler = onNavigate;
  if (!isTauri() || notificationListenerReady) return;
  notificationListenerReady = true;

  try {
    const { listen } = await import('@tauri-apps/api/event');
    await listen<string>('desktop:navigate', (event) => {
      if (event.payload && desktopNavigateHandler) {
        desktopNavigateHandler(event.payload);
      }
    });
  } catch {
    // 忽略事件监听初始化异常
  }

  try {
    const { onAction } = await import('@tauri-apps/plugin-notification');
    await onAction((event) => {
      const extraRoute = typeof event.notification?.extra?.route === 'string'
        ? event.notification.extra.route
        : lastNotificationRoute;
      void focusMainWindow(extraRoute);
      if (extraRoute && desktopNavigateHandler) {
        desktopNavigateHandler(extraRoute);
      }
    });
  } catch {
    // 移动端或不支持动作回调时忽略
  }
}

/** 发送桌面系统通知（点击通知后聚焦窗口并跳转到指定会话） */
export async function sendDesktopNotification(
  title: string,
  body: string,
  routeTarget?: string,
): Promise<boolean> {
  if (routeTarget) {
    lastNotificationRoute = routeTarget;
  }

  if (isTauri()) {
    try {
      const { isPermissionGranted, requestPermission, sendNotification } = await import(
        '@tauri-apps/plugin-notification'
      );
      let granted = await isPermissionGranted();
      if (!granted) {
        granted = (await requestPermission()) === 'granted';
      }
      if (!granted) return false;

      sendNotification({
        title,
        body,
        extra: routeTarget ? { route: routeTarget } : undefined,
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => 'denied');
    }
    if (Notification.permission === 'granted') {
      const notice = new Notification(title, { body });
      notice.onclick = () => {
        window.focus();
        if (routeTarget && desktopNavigateHandler) {
          desktopNavigateHandler(routeTarget);
        }
      };
      return true;
    }
  }
  return false;
}

export async function installNativeUpdate(version: string, android: boolean) {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('install_native_update', { version });
  if (android) {
    const bridge = (window as unknown as { __INK_ANDROID_UI__?: { installUpdate(version: string): void } }).__INK_ANDROID_UI__;
    if (!bridge?.installUpdate) throw new Error('当前安卓客户端缺少安装组件');
    bridge.installUpdate(version);
  }
}
