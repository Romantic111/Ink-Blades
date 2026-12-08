import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { syncAndroidSystemTheme } from '@/adapters/android';
import { getStoredItem, removeStoredItem, setStoredItem } from '@/adapters/storage';

export type ThemePreference = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'ink-blades-color-scheme';

function detectSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const useThemeStore = defineStore('theme', () => {
  const preference = ref<ThemePreference>('system');
  const systemDark = ref(detectSystemDark());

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
    syncAndroidSystemTheme(resolvedTheme.value === 'dark');
  }

  async function initTheme(): Promise<void> {
    const saved = await getStoredItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      preference.value = saved;
    } else {
      preference.value = 'system';
    }
    applyDomTheme();

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = (event: MediaQueryListEvent) => {
        systemDark.value = event.matches;
        syncAndroidSystemTheme(resolvedTheme.value === 'dark');
      };
      mql.addEventListener('change', onChange);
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

  async function toggleQuickTheme(): Promise<void> {
    // 若与系统当前主题相反则锁定该外观；若恢复一致则回归 system 跟随
    const target = resolvedTheme.value === 'dark' ? 'light' : 'dark';
    const sys = systemDark.value ? 'dark' : 'light';
    await setPreference(target === sys ? 'system' : target);
  }

  return {
    preference,
    resolvedTheme,
    initTheme,
    setPreference,
    toggleQuickTheme,
  };
});
