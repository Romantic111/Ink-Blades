import { defineStore } from 'pinia';
import { ref } from 'vue';

export type ProfileModalTab = 'profile' | 'portfolio';

/**
 * 全站统一「点人直达主页」弹窗状态（聊天、广场、实时榜、荣誉殿堂、搜索均可直接唤起）
 */
export const useProfileModalStore = defineStore('profileModal', () => {
  const uid = ref<number | null>(null);
  const activeTab = ref<ProfileModalTab>('profile');

  function open(targetUid: number, tab: ProfileModalTab = 'profile'): void {
    if (!Number.isFinite(targetUid) || targetUid <= 0) return;
    uid.value = targetUid;
    activeTab.value = tab;
  }

  function close(): void {
    uid.value = null;
  }

  return {
    uid,
    activeTab,
    open,
    close,
  };
});
