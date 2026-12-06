import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  bindDesktopNavigationListener,
  getAutostartEnabled,
  isDesktopTauri,
  sendDesktopNotification,
  setAutostartEnabled,
  setTaskbarUnreadBadge,
} from '@/adapters/desktop';
import { getStoredItem, setStoredItem } from '@/adapters/storage';

export type SendHotkeyMode = 'enter' | 'ctrl_enter';

const SEND_HOTKEY_KEY = 'ink.desktop.sendHotkey';
const NOTIFY_ENABLED_KEY = 'ink.desktop.notifications';

export const useDesktopStore = defineStore('desktop', () => {
  const sendHotkey = ref<SendHotkeyMode>('enter');
  const notificationsEnabled = ref(true);
  const autostartEnabled = ref(false);
  const initialized = ref(false);
  const lastUnreadToastKey = new Map<string, number>();

  /** 读取本地保存的快捷键与桌面通知偏好，并同步开机自启真实状态 */
  async function initDesktopSettings(onNavigate?: (route: string) => void): Promise<void> {
    if (!initialized.value) {
      const [savedHotkey, savedNotify] = await Promise.all([
        getStoredItem(SEND_HOTKEY_KEY),
        getStoredItem(NOTIFY_ENABLED_KEY),
      ]);
      if (savedHotkey === 'ctrl_enter' || savedHotkey === 'enter') {
        sendHotkey.value = savedHotkey;
      }
      if (savedNotify === '0' || savedNotify === 'false') {
        notificationsEnabled.value = false;
      }
      if (isDesktopTauri()) {
        autostartEnabled.value = await getAutostartEnabled();
      }
      initialized.value = true;
    }

    if (onNavigate) {
      await bindDesktopNavigationListener(onNavigate);
    }
  }

  /** 切换消息发送快捷键（Enter 发送 / Ctrl+Enter 发送） */
  async function setSendHotkey(mode: SendHotkeyMode): Promise<void> {
    sendHotkey.value = mode;
    await setStoredItem(SEND_HOTKEY_KEY, mode);
  }

  /** 切换是否允许弹出系统消息通知 */
  async function setNotificationsEnabled(enabled: boolean): Promise<void> {
    notificationsEnabled.value = enabled;
    await setStoredItem(NOTIFY_ENABLED_KEY, enabled ? '1' : '0');
  }

  /** 切换开机自启（仅桌面 Tauri 下真实写入系统启动项） */
  async function toggleAutostart(enabled: boolean): Promise<boolean> {
    if (!isDesktopTauri()) {
      autostartEnabled.value = false;
      return false;
    }
    const next = await setAutostartEnabled(enabled);
    autostartEnabled.value = next;
    return next;
  }

  /** 同步 Windows 任务栏未读角标 */
  async function syncTaskbarBadge(totalUnread: number): Promise<void> {
    await setTaskbarUnreadBadge(totalUnread);
  }

  /** 触发带节流的新消息桌面通知 */
  async function notifyIncomingMessage(
    convKey: string,
    title: string,
    body: string,
  ): Promise<boolean> {
    if (!notificationsEnabled.value) return false;
    const now = Date.now();
    const lastAt = lastUnreadToastKey.get(convKey) ?? 0;
    if (now - lastAt < 3500) return false;
    lastUnreadToastKey.set(convKey, now);
    return sendDesktopNotification(title, body, `chat:${convKey}`);
  }

  return {
    sendHotkey,
    notificationsEnabled,
    autostartEnabled,
    isDesktop: isDesktopTauri,
    initDesktopSettings,
    setSendHotkey,
    setNotificationsEnabled,
    toggleAutostart,
    syncTaskbarBadge,
    notifyIncomingMessage,
  };
});
