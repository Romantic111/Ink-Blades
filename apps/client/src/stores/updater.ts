import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import {
  applyClientHotUpdate,
  openExternalDownload,
  installNativeUpdate,
  resetClientToBundledUi,
} from '@/adapters/desktop';
import { getApiBaseUrl, getPlatformFetch } from '@/adapters/http';
import { getStoredItem, removeStoredItem, setStoredItem } from '@/adapters/storage';
import { isTauri } from '@/adapters/runtime';
import { getVersion } from '@tauri-apps/api/app';
import { platformApi } from '@/api/client';
import type { ClientUpdateInfo } from '@/api/schemas';
import { useDesktopStore } from '@/stores/desktop';

const HOT_UI_VERSION_KEY = 'ink-blades-hot-ui-version';
const HOT_UI_HASH_KEY = 'ink-blades-hot-ui-hash';
const HOT_AUTO_ATTEMPTED_KEY = 'ink-blades-hot-auto-attempted-hash';
const attemptedAutoHashes = new Set<string>();
function resolveClientDownloadUrl(rawUrl?: string): string {
  if (!rawUrl?.trim()) return '';
  try {
    const server = new URL(getApiBaseUrl());
    const download = new URL(rawUrl, server);
    return download.origin === server.origin && download.pathname.startsWith('/downloads/')
      ? download.href
      : '';
  } catch {
    return '';
  }
}

/** 比较形如 1.0.1 的三段式版本号，a > b 返回 1，a < b 返回 -1，相等返回 0 */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export type UpdateKind = 'none' | 'hot' | 'native';

export const useUpdaterStore = defineStore('updater', () => {
  const uiVersion = __APP_VERSION__;
  const nativeVersion = ref(isTauri() ? '' : uiVersion);
  const isRunningHotUi = computed(
    () => typeof window !== 'undefined' && /^\/(?:client-hot|_ink)\//.test(window.location.pathname)
  );

  const hotUiVersion = ref('');
  const hotUiHash = ref('');
  const checking = ref(false);
  const applying = ref(false);
  const dismissedBanner = ref(false);
  const remoteInfo = ref<ClientUpdateInfo | null>(null);
  const available = ref<UpdateKind>('none');
  const statusMessage = ref('');

  const currentUiVersion = computed(() =>
    uiVersion
  );

  const resolvedDownloads = computed(() => {
    const raw = remoteInfo.value?.downloads;
    return {
      windowsExe: resolveClientDownloadUrl(raw?.windowsExe),
      windowsMsi: resolveClientDownloadUrl(raw?.windowsMsi),
      androidApk: resolveClientDownloadUrl(raw?.androidApk),
      windowsVersion: remoteInfo.value?.platformVersions?.windows ?? remoteInfo.value?.nativeVersion ?? '',
      androidVersion: remoteInfo.value?.platformVersions?.android ?? remoteInfo.value?.nativeVersion ?? '',
    };
  });

  const android = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const platformVersion = computed(() => android ? resolvedDownloads.value.androidVersion : resolvedDownloads.value.windowsVersion);

  async function loadStoredHotState(): Promise<void> {
    const [savedVer, savedHash] = await Promise.all([
      getStoredItem(HOT_UI_VERSION_KEY),
      getStoredItem(HOT_UI_HASH_KEY),
    ]);
    if (savedVer) hotUiVersion.value = savedVer;
    if (savedHash) hotUiHash.value = savedHash;
  }

  /** 向当前已连接服务端查询热更新与安装包版本 */
  async function checkForUpdate(silent = false): Promise<UpdateKind> {
    checking.value = true;
    if (!silent) statusMessage.value = '';
    try {
      if (isTauri()) nativeVersion.value = await getVersion();
      await loadStoredHotState();
      const info = await platformApi.getClientUpdate();
      remoteInfo.value = info;

      // 原生壳低于服务端要求最低版本时，提示下载安装新版安装包
      if (isTauri() && (compareSemver(info.minNativeVersion, nativeVersion.value) > 0 ||
        (compareSemver(platformVersion.value, nativeVersion.value) > 0 &&
          (android ? resolvedDownloads.value.androidApk : resolvedDownloads.value.windowsExe || resolvedDownloads.value.windowsMsi)))) {
        available.value = 'native';
        dismissedBanner.value = false;
        if (!silent) {
          statusMessage.value = `发现客户端新版 v${platformVersion.value}，请先保存工作。`;
        }
        return 'native';
      }

      if (info.hotUpdate.enabled) {
        const newerVersion = compareSemver(info.hotUpdate.uiVersion, currentUiVersion.value) > 0;
        const hashChanged =
          compareSemver(info.hotUpdate.uiVersion, currentUiVersion.value) === 0 &&
          Boolean(info.hotUpdate.hash) &&
          (isRunningHotUi.value
            ? info.hotUpdate.hash !== hotUiHash.value
            : info.hotUpdate.uiVersion !== uiVersion || Boolean(hotUiHash.value && info.hotUpdate.hash !== hotUiHash.value));

        if (newerVersion || hashChanged) {
          available.value = 'hot';
          dismissedBanner.value = false;
          if (!silent) {
            statusMessage.value = `发现新版本 v${info.hotUpdate.uiVersion}，点一下就能更新。`;
          }
          return 'hot';
        }
      }

      available.value = 'none';
      if (!silent) {
        statusMessage.value = `已经是最新版 v${currentUiVersion.value}`;
      }
      return 'none';
    } catch (err) {
      remoteInfo.value = null;
      if (!silent) {
        statusMessage.value = err instanceof Error ? err.message : '检查更新失败，稍后再试吧。';
      }
      return 'none';
    } finally {
      checking.value = false;
    }
  }

  /** 校验 /client-hot/index.html 可达后切换窗口至热更新 UI */
  async function applyHotUpdateNow(): Promise<boolean> {
    const info = remoteInfo.value;
    if (!info?.hotUpdate.enabled || applying.value) return false;

    applying.value = true;
    statusMessage.value = '';
    try {
      const base = getApiBaseUrl();
      const targetUrl = info.hotUpdate.entryUrl.startsWith('http')
        ? info.hotUpdate.entryUrl
        : `${base}${info.hotUpdate.entryUrl}`;
      if (!isTauri()) {
        const fetcher = await getPlatformFetch();
        const probe = await fetcher(targetUrl, { method: 'GET', cache: 'no-store' });
        if (!probe.ok) {
          throw new Error(`热更新包暂不可用（HTTP ${probe.status}）`);
        }
      }

      const installed = await applyClientHotUpdate(targetUrl, info.hotUpdate.hash);
      if (!installed) throw new Error('更新没装上，不影响继续使用。');
      await Promise.all([
        setStoredItem(HOT_UI_VERSION_KEY, info.hotUpdate.uiVersion),
        setStoredItem(HOT_UI_HASH_KEY, info.hotUpdate.hash),
      ]);
      hotUiVersion.value = info.hotUpdate.uiVersion;
      hotUiHash.value = info.hotUpdate.hash;

      if (isTauri() && typeof window?.location?.replace === 'function') {
        window.location.replace('/index.html' + window.location.hash);
      }
      return true;
    } catch (err) {
      statusMessage.value = err instanceof Error ? err.message : '应用热更新失败。';
      return false;
    } finally {
      applying.value = false;
    }
  }

  /** 回退到安装包内嵌的本地 UI */
  async function resetToBundled(): Promise<void> {
    if (isTauri() && !await resetClientToBundledUi()) {
      statusMessage.value = '回退失败，请重试。';
      return;
    }
    await Promise.all([
      removeStoredItem(HOT_UI_VERSION_KEY),
      removeStoredItem(HOT_UI_HASH_KEY),
    ]);
    hotUiVersion.value = '';
    hotUiHash.value = '';
    available.value = 'none';
    if (!isTauri()) await resetClientToBundledUi();
  }

  /** 启动静默检查并在存在有效热更新时自动无感应用（同一 hash 仅尝试一次防循环） */
  async function checkAndAutoApplyOnStartup(): Promise<UpdateKind> {
    const desktop = useDesktopStore();
    await desktop.initDesktopSettings();
    const kind = await checkForUpdate(true);
    if (kind !== 'hot' || !isTauri() || !desktop.autoHotUpdate) return kind;
    const hash = remoteInfo.value?.hotUpdate.hash || '';
    if (!hash) return kind;

    let attempted = attemptedAutoHashes.has(hash);
    try {
      if (typeof window !== 'undefined' && window.sessionStorage?.getItem(HOT_AUTO_ATTEMPTED_KEY) === hash) {
        attempted = true;
      }
    } catch {
      // 忽略受限存储环境
    }
    if (attempted) return kind;

    attemptedAutoHashes.add(hash);
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage?.setItem(HOT_AUTO_ATTEMPTED_KEY, hash);
      }
    } catch {
      // 忽略受限存储环境
    }
    await applyHotUpdateNow();
    return kind;
  }

  async function downloadNativeUpdate(): Promise<void> {
    if (applying.value) return;
    const supported = isTauri() && compareSemver(nativeVersion.value, android ? '1.0.6' : '1.0.8') >= 0;
    if (supported) {
      applying.value = true;
      statusMessage.value = '正在下载安装包并校验，请稍候…';
      try {
        await installNativeUpdate(platformVersion.value, android);
        statusMessage.value = '请在系统安装界面确认更新。';
      } catch (err) {
        statusMessage.value = '更新失败，' + String(err);
      } finally {
        applying.value = false;
      }
      return;
    }
    const links = resolvedDownloads.value;
    const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
    const url = isAndroid
      ? links.androidApk
      : links.windowsExe || links.windowsMsi;
    if (url) {
      void openExternalDownload(url);
    } else {
      statusMessage.value = '这个平台的安装包还没上传。';
    }
  }

  void loadStoredHotState();

  return {
    platformVersion,
    nativeVersion,
    currentUiVersion,
    isRunningHotUi,
    hotUiHash,
    checking,
    applying,
    dismissedBanner,
    remoteInfo,
    resolvedDownloads,
    available,
    statusMessage,
    checkForUpdate,
    checkAndAutoApplyOnStartup,
    applyHotUpdateNow,
    resetToBundled,
    downloadNativeUpdate,
  };
});
