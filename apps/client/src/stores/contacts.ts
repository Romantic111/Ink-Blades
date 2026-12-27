import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { platformApi } from '@/api/client';
import { readSyncPref, savePref } from '@/utils/viewPrefs';
import type {
  FriendCategory,
  FriendItem,
  GroupInvitation,
  GroupItem,
  SearchUserItem,
  UserProfile,
} from '@/api/schemas';

export type ContactsSection = 'friends' | 'requests' | 'groups' | 'discover';
export type CategoryFilter = number | 'all' | 'uncategorized';

const CONTACTS_SECTION_KEY = 'ink-blades-contacts-section';
const CONTACTS_SECTIONS = ['friends', 'requests', 'groups', 'discover'] as const;

export const useContactsStore = defineStore('contacts', () => {
  const friends = ref<FriendItem[]>([]);
  const categories = ref<FriendCategory[]>([]);
  const groups = ref<GroupItem[]>([]);
  const invitations = ref<GroupInvitation[]>([]);

  const activeSection = ref<ContactsSection>(
    readSyncPref(CONTACTS_SECTION_KEY, CONTACTS_SECTIONS, 'friends'),
  );
  watch(activeSection, (next) => {
    savePref(CONTACTS_SECTION_KEY, next);
  });
  const selectedCategoryId = ref<CategoryFilter>('all');
  const filterQuery = ref('');

  const selectedProfile = ref<UserProfile | null>(null);
  const loadingProfile = ref(false);

  const searchQuery = ref('');
  const searchResults = ref<SearchUserItem[]>([]);
  const searching = ref(false);

  const loading = ref(false);
  const error = ref('');

  const acceptedFriends = computed(() => friends.value.filter((f) => f.accepted));
  const incomingRequests = computed(() => friends.value.filter((f) => !f.accepted && !f.outgoing));
  const outgoingRequests = computed(() => friends.value.filter((f) => !f.accepted && f.outgoing));
  const pendingCount = computed(() => incomingRequests.value.length + invitations.value.length);

  const filteredFriends = computed(() => {
    const q = filterQuery.value.trim().toLowerCase();
    return acceptedFriends.value.filter((f) => {
      if (selectedCategoryId.value === 'uncategorized' && f.categoryId !== null && f.categoryId !== undefined) {
        return false;
      }
      if (typeof selectedCategoryId.value === 'number' && f.categoryId !== selectedCategoryId.value) {
        return false;
      }
      if (!q) return true;
      return f.nickname.toLowerCase().includes(q) || String(f.uid).includes(q);
    });
  });

  async function loadContacts(): Promise<void> {
    loading.value = true;
    error.value = '';
    try {
      const [friendsRes, groupsRes, invRes] = await Promise.all([
        platformApi.getFriends(),
        platformApi.getGroups(),
        platformApi.getGroupInvitations(),
      ]);
      friends.value = friendsRes.friends;
      categories.value = friendsRes.categories ?? [];
      groups.value = groupsRes.groups;
      invitations.value = invRes.invitations;
    } catch (err) {
      error.value = err instanceof Error ? err.message : '加载通讯录失败。';
    } finally {
      loading.value = false;
    }
  }

  async function loadProfile(uid: number): Promise<void> {
    loadingProfile.value = true;
    error.value = '';
    try {
      const res = await platformApi.getUserProfile(uid);
      selectedProfile.value = res.profile;
    } catch (err) {
      error.value = err instanceof Error ? err.message : '获取用户资料失败。';
    } finally {
      loadingProfile.value = false;
    }
  }

  function closeProfile(): void {
    selectedProfile.value = null;
  }

  async function searchUsers(rawQuery?: string): Promise<void> {
    const q = (rawQuery ?? searchQuery.value).trim();
    if (!q) {
      searchResults.value = [];
      return;
    }
    searching.value = true;
    error.value = '';
    try {
      const res = await platformApi.searchCommunity(q);
      searchResults.value = res.users;
    } catch (err) {
      error.value = err instanceof Error ? err.message : '搜索用户失败。';
    } finally {
      searching.value = false;
    }
  }

  async function sendFriendRequest(uid: number): Promise<void> {
    await platformApi.manageFriend({ action: 'request', uid });
    await loadContacts();
    if (selectedProfile.value?.uid === uid) {
      await loadProfile(uid);
    }
  }

  async function acceptFriendRequest(uid: number): Promise<void> {
    await platformApi.manageFriend({ action: 'accept', uid });
    await loadContacts();
    if (selectedProfile.value?.uid === uid) {
      await loadProfile(uid);
    }
  }

  async function removeFriend(uid: number): Promise<void> {
    await platformApi.manageFriend({ action: 'remove', uid });
    await loadContacts();
    if (selectedProfile.value?.uid === uid) {
      await loadProfile(uid);
    }
  }

  async function moveFriendCategory(uid: number, categoryId: number | null): Promise<void> {
    await platformApi.manageFriend({ action: 'move-category', uid, categoryId });
    await loadContacts();
  }

  async function createCategory(name: string): Promise<number> {
    const res = await platformApi.createFriendCategory(name);
    await loadContacts();
    return res.id;
  }

  async function renameCategory(categoryId: number, name: string): Promise<void> {
    await platformApi.renameFriendCategory(categoryId, name);
    await loadContacts();
  }

  async function deleteCategory(categoryId: number): Promise<void> {
    await platformApi.deleteFriendCategory(categoryId);
    if (selectedCategoryId.value === categoryId) {
      selectedCategoryId.value = 'all';
    }
    await loadContacts();
  }

  async function toggleFollowProfile(uid: number, currentFollowing: boolean): Promise<void> {
    const res = await platformApi.toggleFollow(uid, !currentFollowing);
    if (selectedProfile.value?.uid === uid) {
      selectedProfile.value = {
        ...selectedProfile.value,
        following: res.following,
        followersCount: res.followersCount,
      };
    }
    searchResults.value = searchResults.value.map((u) =>
      u.uid === uid ? { ...u, following: res.following, followersCount: res.followersCount } : u
    );
  }

  async function respondGroupInvitation(groupId: number, action: 'accept' | 'decline'): Promise<void> {
    await platformApi.respondGroupInvitation(groupId, action);
    await loadContacts();
  }

  function reset(): void {
    friends.value = [];
    categories.value = [];
    groups.value = [];
    invitations.value = [];
    activeSection.value = 'friends';
    selectedCategoryId.value = 'all';
    filterQuery.value = '';
    selectedProfile.value = null;
    searchQuery.value = '';
    searchResults.value = [];
    error.value = '';
  }

  return {
    friends,
    categories,
    groups,
    invitations,
    activeSection,
    selectedCategoryId,
    filterQuery,
    selectedProfile,
    loadingProfile,
    searchQuery,
    searchResults,
    searching,
    loading,
    error,
    acceptedFriends,
    incomingRequests,
    outgoingRequests,
    pendingCount,
    filteredFriends,
    loadContacts,
    loadProfile,
    closeProfile,
    searchUsers,
    sendFriendRequest,
    acceptFriendRequest,
    removeFriend,
    moveFriendCategory,
    createCategory,
    renameCategory,
    deleteCategory,
    toggleFollowProfile,
    respondGroupInvitation,
    reset,
  };
});
