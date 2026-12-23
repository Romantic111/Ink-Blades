import { defineStore } from 'pinia';
import { ref } from 'vue';
import { ApiError, DEFAULT_SERVER_URL, getApiBaseUrl, normalizeServerUrl, onUnauthorized, setApiBaseUrl, setAuthToken } from '@/adapters/http';
import { clearMediaCache } from '@/adapters/media';
import { isTauri } from '@/adapters/runtime';
import { claimDesktopAccount, DuplicateDesktopLogin, getDesktopSessionMode, markDesktopAccountActive, releaseDesktopAccount } from '@/adapters/desktopSession';
import { getStoredItem, removeStoredItem, setStoredItem } from '@/adapters/storage';
import { platformApi } from '@/api/client';
import { userSchema, type PlatformUser } from '@/api/schemas';

const TOKEN_KEY = 'ink-blades-auth-token';
const PROFILE_KEY = 'ink-blades-session-profile-v1';
const SERVER_URL_KEY = 'ink-blades-server-url';
const REMEMBERED_QQ_KEY = 'ink-blades-remembered-qq';
const SAVED_ACCOUNTS_KEY = 'ink-blades-saved-accounts';

export interface SavedAccountItem {
  qq: string;
  uid: number;
  nickname: string;
  hasAvatar: boolean;
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<PlatformUser | null>(null);
  const token = ref<string | null>(null);
  const serverUrl = ref<string>(getApiBaseUrl());
  const rememberedQq = ref<string>('');
  const savedAccounts = ref<SavedAccountItem[]>([]);
  const avatarVersion = ref(0);
  const initialized = ref(false);
  const loading = ref(false);
  let startupValidation: Promise<boolean> | null = null;

  async function loadSavedAccounts(): Promise<void> {
    const raw = await getStoredItem(SAVED_ACCOUNTS_KEY);
    if (!raw) {
      savedAccounts.value = [];
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        savedAccounts.value = parsed.filter(
          (item): item is SavedAccountItem =>
            Boolean(item && typeof item.qq === 'string' && typeof item.uid === 'number' && typeof item.nickname === 'string')
        );
      }
    } catch {
      savedAccounts.value = [];
    }
  }

  async function upsertSavedAccount(account: SavedAccountItem): Promise<void> {
    const next = [account, ...savedAccounts.value.filter((a) => a.qq !== account.qq)].slice(0, 6);
    savedAccounts.value = next;
    await setStoredItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  }

  async function removeSavedAccount(qq: string): Promise<void> {
    savedAccounts.value = savedAccounts.value.filter((a) => a.qq !== qq);
    await setStoredItem(SAVED_ACCOUNTS_KEY, JSON.stringify(savedAccounts.value));
    if (rememberedQq.value === qq) {
      rememberedQq.value = savedAccounts.value[0]?.qq ?? '';
      if (rememberedQq.value) {
        await setStoredItem(REMEMBERED_QQ_KEY, rememberedQq.value);
      } else {
        await removeStoredItem(REMEMBERED_QQ_KEY);
      }
    }
  }

  onUnauthorized(() => {
    void clearLocalAuth();
  });

  async function clearLocalAuth(): Promise<void> {
    token.value = null;
    user.value = null;
    setAuthToken(null);
    clearMediaCache();
    await Promise.all([removeStoredItem(TOKEN_KEY), removeStoredItem(PROFILE_KEY)]);
    await releaseDesktopAccount();
  }

  async function updateServerUrl(url: string): Promise<void> {
    const clean = normalizeServerUrl(url);
    if (!clean) return;
    const next = new URL(clean);
    if (!['https:', 'http:'].includes(next.protocol) || next.username || next.password) {
      throw new Error('请输入有效的 HTTP 或 HTTPS 服务地址。');
    }
    if (new URL(serverUrl.value).origin !== next.origin) await clearLocalAuth();
    serverUrl.value = clean;
    setApiBaseUrl(clean);
    await setStoredItem(SERVER_URL_KEY, clean);
  }

  function saveSessionProfile(sessionUser: PlatformUser, sessionToken: string): Promise<void> {
    return setStoredItem(PROFILE_KEY, JSON.stringify({
      server: serverUrl.value,
      token: sessionToken,
      user: sessionUser,
    }));
  }

  async function validateStartupSession(sessionToken: string): Promise<boolean> {
    try {
      const res = await platformApi.getSession();
      if (token.value !== sessionToken) return false;
      if (!res.user || (user.value && user.value.uid !== res.user.uid)) {
        await clearLocalAuth();
        return false;
      }
      await claimDesktopAccount(serverUrl.value, res.user.qq);
      user.value = res.user;
      markDesktopAccountActive(serverUrl.value, res.user.qq);
      await saveSessionProfile(res.user, sessionToken);
      return true;
    } catch (error) {
      if (token.value !== sessionToken) return false;
      if (error instanceof DuplicateDesktopLogin) {
        token.value = null;
        user.value = null;
        setAuthToken(null);
        return false;
      }
      if (error instanceof ApiError && error.code === 'UNAUTHORIZED') {
        await clearLocalAuth();
        return false;
      }
      // 网络暂不可达时保留本地会话，由后续请求继续同步。
      return Boolean(user.value);
    }
  }

  async function waitForStartupValidation(): Promise<void> {
    await startupValidation;
  }

  /** 恢复与当前服务器及凭证匹配的档案，首次升级仍走在线校验。 */
  async function restoreSession(): Promise<boolean> {
    loading.value = true;
    try {
      const savedUrl = await getStoredItem(SERVER_URL_KEY);
      if (savedUrl) {
        if (isTauri() && savedUrl === 'http://127.0.0.1:8765') {
          await clearLocalAuth();
          await updateServerUrl(DEFAULT_SERVER_URL);
        } else {
          const migrated = normalizeServerUrl(savedUrl);
          serverUrl.value = migrated;
          setApiBaseUrl(migrated);
          if (migrated !== savedUrl) await setStoredItem(SERVER_URL_KEY, migrated);
        }
      }
      const savedQq = await getStoredItem(REMEMBERED_QQ_KEY);
      if (savedQq) {
        rememberedQq.value = savedQq;
      }
      await loadSavedAccounts();
      const savedToken = await getStoredItem(TOKEN_KEY);
      if (!savedToken) {
        user.value = null;
        return false;
      }
      token.value = savedToken;
      setAuthToken(savedToken);
      const profile = await getStoredItem(PROFILE_KEY);
      if (profile) {
        try {
          const cached = JSON.parse(profile);
          if (cached?.server === serverUrl.value && cached.token === savedToken) {
            const parsed = userSchema.safeParse(cached.user);
            if (parsed.success) user.value = parsed.data;
          }
        } catch {
          // 损坏的档案回退到在线校验。
        }
      }
      const desktopMode = await getDesktopSessionMode();
      if (desktopMode !== 'unsupported' && user.value) {
        try {
          await claimDesktopAccount(serverUrl.value, user.value.qq);
          markDesktopAccountActive(serverUrl.value, user.value.qq);
        } catch {
          token.value = null;
          user.value = null;
          setAuthToken(null);
          return false;
        }
      }
      startupValidation = validateStartupSession(savedToken);
      return user.value ? true : await startupValidation;
    } catch {
      return false;
    } finally {
      initialized.value = true;
      loading.value = false;
    }
  }

  async function login(payload: { qq: string; password: string; remember: boolean; serverUrl?: string }): Promise<void> {
    if (loading.value) return;
    loading.value = true;
    let claimed = false;
    try {
      if (payload.serverUrl) {
        await updateServerUrl(payload.serverUrl);
      }
      await claimDesktopAccount(serverUrl.value, payload.qq);
      claimed = (await getDesktopSessionMode()) !== 'unsupported';
      const auth = await platformApi.login({
        qq: payload.qq,
        password: payload.password,
        remember: payload.remember,
      });
      if (!auth.token) {
        throw new Error('登录凭证获取失败，请稍后重试。');
      }
      token.value = auth.token;
      setAuthToken(auth.token);
      await setStoredItem(TOKEN_KEY, auth.token);
      if (payload.remember) {
        rememberedQq.value = payload.qq;
        await setStoredItem(REMEMBERED_QQ_KEY, payload.qq);
      } else {
        rememberedQq.value = '';
        await removeStoredItem(REMEMBERED_QQ_KEY);
      }
      const session = await platformApi.getSession();
      if (!session.user) {
        await clearLocalAuth();
        throw new Error('登录状态异常，请重新登录。');
      }
      user.value = session.user;
      markDesktopAccountActive(serverUrl.value, session.user.qq);
      await saveSessionProfile(session.user, auth.token);
      await upsertSavedAccount({
        qq: payload.qq,
        uid: session.user.uid,
        nickname: session.user.nickname,
        hasAvatar: Boolean(session.user.hasAvatar),
      });
    } catch (error) {
      if (claimed) await clearLocalAuth();
      throw error;
    } finally {
      loading.value = false;
    }
  }

  async function register(payload: {
    qq: string;
    password: string;
    nickname: string;
    remember: boolean;
    serverUrl?: string;
  }): Promise<void> {
    if (loading.value) return;
    loading.value = true;
    let claimed = false;
    try {
      if (payload.serverUrl) {
        await updateServerUrl(payload.serverUrl);
      }
      await claimDesktopAccount(serverUrl.value, payload.qq);
      claimed = (await getDesktopSessionMode()) !== 'unsupported';
      const auth = await platformApi.register({
        qq: payload.qq,
        password: payload.password,
        nickname: payload.nickname,
        remember: payload.remember,
      });
      if (!auth.token) {
        throw new Error('登录凭证获取失败，请稍后重试。');
      }
      token.value = auth.token;
      setAuthToken(auth.token);
      await setStoredItem(TOKEN_KEY, auth.token);
      if (payload.remember) {
        rememberedQq.value = payload.qq;
        await setStoredItem(REMEMBERED_QQ_KEY, payload.qq);
      }
      const session = await platformApi.getSession();
      if (!session.user) {
        await clearLocalAuth();
        throw new Error('注册成功，但自动登录失败，请手动登录一次。');
      }
      user.value = session.user;
      markDesktopAccountActive(serverUrl.value, session.user.qq);
      await saveSessionProfile(session.user, auth.token);
      await upsertSavedAccount({
        qq: payload.qq,
        uid: session.user.uid,
        nickname: session.user.nickname,
        hasAvatar: Boolean(session.user.hasAvatar),
      });
    } catch (error) {
      if (claimed) await clearLocalAuth();
      throw error;
    } finally {
      loading.value = false;
    }
  }

  async function logout(): Promise<void> {
    loading.value = true;
    try {
      await platformApi.logout();
    } catch {
      // 即便服务端已失效也清理本地状态
    } finally {
      await clearLocalAuth();
      loading.value = false;
    }
  }

  async function updateNickname(nickname: string): Promise<void> {
    const currentToken = token.value;
    const result = await platformApi.updateNickname(nickname);
    if (!result.user || !currentToken || token.value !== currentToken || user.value?.uid !== result.user.uid) return;
    const { qq, uid, nickname: savedNickname, hasAvatar } = result.user;
    user.value = result.user;
    await saveSessionProfile(result.user, currentToken);
    if (savedAccounts.value.some((account) => account.qq === qq)) {
      await upsertSavedAccount({ qq, uid, nickname: savedNickname, hasAvatar });
    }
  }

  async function refreshSession(): Promise<void> {
    clearMediaCache();
    avatarVersion.value += 1;
    const res = await platformApi.getSession();
    if (res.user) {
      user.value = res.user;
    }
  }

  return {
    user,
    token,
    serverUrl,
    rememberedQq,
    savedAccounts,
    avatarVersion,
    initialized,
    loading,
    updateServerUrl,
    loadSavedAccounts,
    removeSavedAccount,
    restoreSession,
    waitForStartupValidation,
    refreshSession,
    updateNickname,
    login,
    register,
    logout,
  };
});
