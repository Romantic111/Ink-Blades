import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { syncAndroidSystemTheme } from '@/adapters/android';
import { getStoredItem, removeStoredItem, setStoredItem } from '@/adapters/storage';

export type ThemePreference = 'system' | 'light' | 'dark';
export type UiStyle = 'ink' | 'academia';

const THEME_STORAGE_KEY = 'ink-blades-color-scheme';
const STYLE_STORAGE_KEY = 'ink-blades-ui-style';

function detectSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const useThemeStore = defineStore('theme', () => {
  const preference = ref<ThemePreference>('system');
  const uiStyle = ref<UiStyle>('ink');
  const systemDark = ref(detectSystemDark());
  let listenersBound = false;

  const resolvedTheme = computed<'light' | 'dark'>(() => {
    if (preference.value === 'light' || preference.value === 'dark') {
      return preference.value;
    }
    return systemDark.value ? 'dark' : 'light';
  });

  function applyDomTheme(): void {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="color-scheme"]');
    const root = document.documentElement;
    if (preference.value === 'system') {
      meta?.setAttribute('content', 'light dark');
      delete root.dataset.theme;
    } else {
      meta?.setAttribute('content', preference.value);
      root.dataset.theme = preference.value;
    }
    if (uiStyle.value === 'academia') {
      root.dataset.style = 'academia';
    } else {
      delete root.dataset.style;
    }
    syncAndroidSystemTheme(resolvedTheme.value === 'dark');
  }

  async function initTheme(): Promise<void> {
    const [savedTheme, savedStyle] = await Promise.all([
      getStoredItem(THEME_STORAGE_KEY),
      getStoredItem(STYLE_STORAGE_KEY),
    ]);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      preference.value = savedTheme;
    } else {
      preference.value = 'system';
    }
    uiStyle.value = savedStyle === 'academia' ? 'academia' : 'ink';
    applyDomTheme();

    if (!listenersBound && typeof window !== 'undefined') {
      listenersBound = true;
      if (window.matchMedia) {
        const mql = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = (event: MediaQueryListEvent) => {
          systemDark.value = event.matches;
          syncAndroidSystemTheme(resolvedTheme.value === 'dark');
        };
        mql.addEventListener('change', onChange);
      }
      // 跨标签页同步明暗偏好与界面风格
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === THEME_STORAGE_KEY) {
          preference.value =
            event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'system';
          applyDomTheme();
        } else if (event.key === STYLE_STORAGE_KEY) {
          uiStyle.value = event.newValue === 'academia' ? 'academia' : 'ink';
          applyDomTheme();
        }
      });
    }
  }

  async function setPreference(next: ThemePreference): Promise<void> {
    preference.value = next;
    applyDomTheme();
    if (next === 'system') {
      await removeStoredItem(THEME_STORAGE_KEY);
    } else {
      await setStoredItem(THEME_STORAGE_KEY, next);
    }
  }

  async function setUiStyle(next: UiStyle): Promise<void> {
    uiStyle.value = next;
    applyDomTheme();
    if (next === 'ink') {
      await removeStoredItem(STYLE_STORAGE_KEY);
    } else {
      await setStoredItem(STYLE_STORAGE_KEY, next);
    }
  }

  async function toggleQuickTheme(): Promise<void> {
    // 若与系统当前主题相反则锁定该外观；若恢复一致则回归 system 跟随
    const target = resolvedTheme.value === 'dark' ? 'light' : 'dark';
    const sys = systemDark.value ? 'dark' : 'light';
    await setPreference(target === sys ? 'system' : target);
  }

  return {
    preference,
    uiStyle,
    resolvedTheme,
    initTheme,
    setPreference,
    setUiStyle,
    toggleQuickTheme,
  };
});
