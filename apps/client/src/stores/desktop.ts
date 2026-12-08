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
export type FontSizeLevel = 'sm' | 'base' | 'md' | 'lg';

const SEND_HOTKEY_KEY = 'ink.desktop.sendHotkey';
const NOTIFY_ENABLED_KEY = 'ink.desktop.notifications';
const FONT_SIZE_KEY = 'ink.desktop.fontSizeLevel';
const DBLCLICK_POPOUT_KEY = 'ink.desktop.doubleClickPopout';
const AUTO_HOT_UPDATE_KEY = 'ink.desktop.autoHotUpdate';
const NOTIFY_DETAIL_KEY = 'ink.desktop.notifyShowDetail';
const NOTIFY_DM_KEY = 'ink.desktop.notifyDm';
const NOTIFY_GROUP_KEY = 'ink.desktop.notifyGroup';
const NOTIFY_SOUND_KEY = 'ink.desktop.notifySound';

const FONT_SCALE_TOKENS: Record<
  Exclude<FontSizeLevel, 'base'>,
  Record<string, string>
> = {
  sm: {
    '--text-xs': '11px',
    '--text-sm': '12px',
    '--text-base': '13px',
    '--text-md': '15px',
    '--text-lg': '18px',
  },
  md: {
    '--text-xs': '13px',
    '--text-sm': '14px',
    '--text-base': '15px',
    '--text-md': '17px',
    '--text-lg': '21px',
  },
  lg: {
    '--text-xs': '14px',
    '--text-sm': '15px',
    '--text-base': '16px',
    '--text-md': '18px',
    '--text-lg': '22px',
  },
};

function parseBoolPref(raw: string | null, fallback: boolean): boolean {
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return fallback;
}

export const useDesktopStore = defineStore('desktop', () => {
  const sendHotkey = ref<SendHotkeyMode>('enter');
  const fontSizeLevel = ref<FontSizeLevel>('base');
  const doubleClickPopout = ref(false);
  const autoHotUpdate = ref(true);
  const notificationsEnabled = ref(true);
  const notifyShowDetail = ref(true);
  const notifyDm = ref(true);
  const notifyGroup = ref(true);
  const notifySound = ref(false);
  const autostartEnabled = ref(false);
  const initialized = ref(false);
  const lastUnreadToastKey = new Map<string, number>();

  /** 将当前字体大小档位同步到根节点 CSS 变量 */
  function applyFontSize(level: FontSizeLevel = fontSizeLevel.value): void {
    if (typeof document === 'undefined') return;
    const style = document.documentElement.style;
    const keys = ['--text-xs', '--text-sm', '--text-base', '--text-md', '--text-lg'];
    if (level === 'base') {
      for (const k of keys) style.removeProperty(k);
      return;
    }
    const tokens = FONT_SCALE_TOKENS[level];
    for (const [k, v] of Object.entries(tokens)) {
      style.setProperty(k, v);
    }
  }

  /** 读取本地保存的快捷键、界面与桌面通知偏好，并同步开机自启真实状态 */
  async function initDesktopSettings(onNavigate?: (route: string) => void): Promise<void> {
    if (!initialized.value) {
      const [
        savedHotkey,
        savedNotify,
        savedFontSize,
        savedDblPopout,
        savedAutoUpdate,
        savedNotifyDetail,
        savedNotifyDm,
        savedNotifyGroup,
        savedNotifySound,
      ] = await Promise.all([
        getStoredItem(SEND_HOTKEY_KEY),
        getStoredItem(NOTIFY_ENABLED_KEY),
        getStoredItem(FONT_SIZE_KEY),
        getStoredItem(DBLCLICK_POPOUT_KEY),
        getStoredItem(AUTO_HOT_UPDATE_KEY),
        getStoredItem(NOTIFY_DETAIL_KEY),
        getStoredItem(NOTIFY_DM_KEY),
        getStoredItem(NOTIFY_GROUP_KEY),
        getStoredItem(NOTIFY_SOUND_KEY),
      ]);

      if (savedHotkey === 'ctrl_enter' || savedHotkey === 'enter') {
        sendHotkey.value = savedHotkey;
      }
      if (savedFontSize === 'sm' || savedFontSize === 'base' || savedFontSize === 'md' || savedFontSize === 'lg') {
        fontSizeLevel.value = savedFontSize;
      }
      doubleClickPopout.value = parseBoolPref(savedDblPopout, false);
      autoHotUpdate.value = parseBoolPref(savedAutoUpdate, true);
      notificationsEnabled.value = parseBoolPref(savedNotify, true);
      notifyShowDetail.value = parseBoolPref(savedNotifyDetail, true);
      notifyDm.value = parseBoolPref(savedNotifyDm, true);
      notifyGroup.value = parseBoolPref(savedNotifyGroup, true);
      notifySound.value = parseBoolPref(savedNotifySound, false);

      applyFontSize(fontSizeLevel.value);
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

  /** 调整全局界面字体大小 */
  async function setFontSizeLevel(level: FontSizeLevel): Promise<void> {
    fontSizeLevel.value = level;
    applyFontSize(level);
    await setStoredItem(FONT_SIZE_KEY, level);
  }

  /** 设置是否允许双击会话打开独立窗口 */
  async function setDoubleClickPopout(enabled: boolean): Promise<void> {
    doubleClickPopout.value = enabled;
    await setStoredItem(DBLCLICK_POPOUT_KEY, enabled ? '1' : '0');
  }

  /** 设置启动时是否自动热更新 */
  async function setAutoHotUpdate(enabled: boolean): Promise<void> {
    autoHotUpdate.value = enabled;
    await setStoredItem(AUTO_HOT_UPDATE_KEY, enabled ? '1' : '0');
  }

  /** 切换是否允许弹出系统消息通知 */
  async function setNotificationsEnabled(enabled: boolean): Promise<void> {
    notificationsEnabled.value = enabled;
    await setStoredItem(NOTIFY_ENABLED_KEY, enabled ? '1' : '0');
  }

  /** 切换通知是否显示消息正文详情 */
  async function setNotifyShowDetail(enabled: boolean): Promise<void> {
    notifyShowDetail.value = enabled;
    await setStoredItem(NOTIFY_DETAIL_KEY, enabled ? '1' : '0');
  }

  /** 切换是否通知好友私聊消息 */
  async function setNotifyDm(enabled: boolean): Promise<void> {
    notifyDm.value = enabled;
    await setStoredItem(NOTIFY_DM_KEY, enabled ? '1' : '0');
  }

  /** 切换是否通知群聊消息 */
  async function setNotifyGroup(enabled: boolean): Promise<void> {
    notifyGroup.value = enabled;
    await setStoredItem(NOTIFY_GROUP_KEY, enabled ? '1' : '0');
  }

  /** 切换新消息提示音 */
  async function setNotifySound(enabled: boolean): Promise<void> {
    notifySound.value = enabled;
    await setStoredItem(NOTIFY_SOUND_KEY, enabled ? '1' : '0');
  }

  /** 播放轻柔的新消息提示音（基于 Web Audio API） */
  function playNotificationSound(): void {
    try {
      if (typeof window === 'undefined') return;
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = new AudioCtor();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
      osc.onended = () => {
        void ctx.close().catch(() => {});
      };
    } catch {
      // 无音频设备或环境受限时静默忽略
    }
  }

  /** 恢复默认快捷键设置 */
  async function resetShortcuts(): Promise<void> {
    await setSendHotkey('enter');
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
    convType?: 'dm' | 'group' | 'public',
  ): Promise<boolean> {
    if (!notificationsEnabled.value) return false;
    if (convType === 'dm' && !notifyDm.value) return false;
    if (convType === 'group' && !notifyGroup.value) return false;
    const now = Date.now();
    const lastAt = lastUnreadToastKey.get(convKey) ?? 0;
    if (now - lastAt < 3500) return false;
    lastUnreadToastKey.set(convKey, now);
    if (notifySound.value) {
      playNotificationSound();
    }
    const displayBody = notifyShowDetail.value ? body : '收到一条新消息';
    return sendDesktopNotification(title, displayBody, `chat:${convKey}`);
  }

  return {
    sendHotkey,
    fontSizeLevel,
    doubleClickPopout,
    autoHotUpdate,
    notificationsEnabled,
    notifyShowDetail,
    notifyDm,
    notifyGroup,
    notifySound,
    autostartEnabled,
    isDesktop: isDesktopTauri,
    initDesktopSettings,
    applyFontSize,
    setSendHotkey,
    setFontSizeLevel,
    setDoubleClickPopout,
    setAutoHotUpdate,
    setNotificationsEnabled,
    setNotifyShowDetail,
    setNotifyDm,
    setNotifyGroup,
    setNotifySound,
    playNotificationSound,
    resetShortcuts,
    toggleAutostart,
    syncTaskbarBadge,
    notifyIncomingMessage,
  };
});
