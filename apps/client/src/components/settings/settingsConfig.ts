/**
 * 设置页三端（Windows / Android / Web）专属导航与文案配置
 */
import type { ClientPlatform } from '@/adapters/runtime';

export type SettingsSection =
  | 'general'
  | 'notifications'
  | 'storage'
  | 'shortcuts'
  | 'login'
  | 'about';

export interface SettingsNavItem {
  key: SettingsSection;
  label: string;
  mobileLabel: string;
}

export const SETTINGS_PLATFORM_LABELS: Record<ClientPlatform, string> = {
  windows: 'Windows 桌面端',
  android: 'Android 客户端',
  web: '网页端',
};

const PLATFORM_NAV_MAP: Record<ClientPlatform, SettingsNavItem[]> = {
  windows: [
    { key: 'general', label: '通用', mobileLabel: '通用' },
    { key: 'notifications', label: '消息通知', mobileLabel: '通知' },
    { key: 'storage', label: '存储管理', mobileLabel: '存储' },
    { key: 'shortcuts', label: '快捷键', mobileLabel: '快捷键' },
    { key: 'login', label: '登录与启动', mobileLabel: '启动' },
    { key: 'about', label: '关于 Ink & Blades', mobileLabel: '关于' },
  ],
  android: [
    { key: 'general', label: '显示与外观', mobileLabel: '显示' },
    { key: 'notifications', label: '通知与提醒', mobileLabel: '通知' },
    { key: 'storage', label: '存储与清理', mobileLabel: '存储' },
    { key: 'login', label: '账号与连接', mobileLabel: '账号' },
    { key: 'about', label: '更新与关于', mobileLabel: '关于' },
  ],
  web: [
    { key: 'general', label: '界面与偏好', mobileLabel: '偏好' },
    { key: 'notifications', label: '浏览器通知', mobileLabel: '通知' },
    { key: 'shortcuts', label: '快捷键', mobileLabel: '快捷键' },
    { key: 'storage', label: '缓存与账号', mobileLabel: '缓存' },
    { key: 'about', label: '客户端与关于', mobileLabel: '关于' },
  ],
};

export function getSettingsNavItems(platform: ClientPlatform): SettingsNavItem[] {
  return PLATFORM_NAV_MAP[platform];
}
