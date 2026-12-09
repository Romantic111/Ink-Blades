<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { BellOff, Check, Copy, Lock, Pin, Shield, UserMinus, UserPlus, Users, X } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import type { FriendItem, GroupDetail, GroupMember } from '@/api/schemas';

const props = defineProps<{
  open: boolean;
  detail: GroupDetail | null;
  members: GroupMember[];
  friends: FriendItem[];
  onSaveSettings: (payload: {
    id: number;
    alias?: string;
    remark?: string;
    pinned?: boolean;
    muted?: boolean;
    name?: string;
    announcement?: string;
    muteAll?: boolean;
  }) => Promise<void>;
  onInvite: (groupId: number, uids: number[]) => Promise<void>;
  onLeaveOrKick: (groupId: number, uid?: number) => Promise<void>;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const aliasInput = ref('');
const remarkInput = ref('');
const groupNameInput = ref('');
const announcementInput = ref('');
const pinnedInput = ref(false);
const mutedInput = ref(false);
const muteAllInput = ref(false);
const inviteUids = ref<number[]>([]);
const showInviteList = ref(false);
const confirmLeave = ref(false);
const saving = ref(false);
const statusText = ref('');
const copiedNo = ref(false);

const invitableFriends = computed(() => {
  const memberSet = new Set(props.members.map((m) => m.uid));
  return props.friends.filter((f) => !memberSet.has(f.uid));
});

function syncFromProps(): void {
  if (!props.detail) return;
  aliasInput.value = props.detail.myAlias;
  remarkInput.value = props.detail.myRemark;
  groupNameInput.value = props.detail.name;
  announcementInput.value = props.detail.announcement;
  pinnedInput.value = props.detail.myPinned;
  mutedInput.value = props.detail.myMuted;
  muteAllInput.value = props.detail.muteAll;
  confirmLeave.value = false;
  showInviteList.value = false;
  inviteUids.value = [];
  statusText.value = '';
}

function closeDrawer(): void {
  emit('update:open', false);
}

function copyGroupNo(): void {
  const value = String(props.detail?.groupNo ?? props.detail?.id ?? '');
  if (!value) return;
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(value);
  }
  copiedNo.value = true;
  window.setTimeout(() => {
    copiedNo.value = false;
  }, 1200);
}

async function handleSave(): Promise<void> {
  if (!props.detail) return;
  saving.value = true;
  statusText.value = '';
  try {
    const payload: {
      id: number;
      alias: string;
      remark: string;
      pinned: boolean;
      muted: boolean;
      name?: string;
      announcement?: string;
      muteAll?: boolean;
    } = {
      id: props.detail.id,
      alias: aliasInput.value.trim(),
      remark: remarkInput.value.trim(),
      pinned: pinnedInput.value,
      muted: mutedInput.value,
    };
    if (props.detail.isOwner) {
      payload.name = groupNameInput.value.trim() || props.detail.name;
      payload.announcement = announcementInput.value.trim();
      payload.muteAll = muteAllInput.value;
    }
    await props.onSaveSettings(payload);
    statusText.value = '群设置已保存。';
  } catch (err) {
    statusText.value = err instanceof Error ? err.message : '保存设置失败。';
  } finally {
    saving.value = false;
  }
}

async function handleInviteSubmit(): Promise<void> {
  if (!props.detail || !inviteUids.value.length) return;
  saving.value = true;
  statusText.value = '';
  try {
    await props.onInvite(props.detail.id, inviteUids.value);
    inviteUids.value = [];
    showInviteList.value = false;
    statusText.value = '入群邀请已发送。';
  } catch (err) {
    statusText.value = err instanceof Error ? err.message : '邀请失败。';
  } finally {
    saving.value = false;
  }
}

async function handleKick(uid: number): Promise<void> {
  if (!props.detail) return;
  saving.value = true;
  try {
    await props.onLeaveOrKick(props.detail.id, uid);
  } finally {
    saving.value = false;
  }
}

async function handleLeave(): Promise<void> {
  if (!props.detail) return;
  if (!confirmLeave.value) {
    confirmLeave.value = true;
    return;
  }
  saving.value = true;
  try {
    await props.onLeaveOrKick(props.detail.id);
    closeDrawer();
  } finally {
    saving.value = false;
    confirmLeave.value = false;
  }
}

function toggleInviteUid(uid: number): void {
  if (inviteUids.value.includes(uid)) {
    inviteUids.value = inviteUids.value.filter((id) => id !== uid);
  } else {
    inviteUids.value = [...inviteUids.value, uid];
  }
}

watch(
  () => [props.open, props.detail?.id] as const,
  ([next]) => {
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (next) {
      syncFromProps();
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }
);

onMounted(() => {
  const dialog = dialogRef.value;
  if (!dialog) return;
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) closeDrawer();
    });
  }
});
</script>

<template>
  <dialog
    ref="dialogRef"
    closedby="any"
    aria-labelledby="group-drawer-title"
    class="mr-0 ml-auto my-0 h-full max-h-none w-[min(100vw,400px)] border-l border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeDrawer"
  >
    <div v-if="detail" class="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <!-- 抽屉头部 -->
      <div class="flex shrink-0 items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
        <div class="min-w-0">
          <h1 id="group-drawer-title" class="m-0 truncate text-[length:var(--text-md)] font-semibold">
            群聊详情
          </h1>
          <div class="mt-0.5 flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
            <span>群号 #{{ detail.groupNo ?? detail.id }}</span>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] px-1 text-accent hover:bg-accent-soft cursor-pointer"
              @click="copyGroupNo"
            >
              <Copy class="size-3" />
              <span>{{ copiedNo ? '已复制' : '复制' }}</span>
            </button>
          </div>
        </div>
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
          aria-label="关闭群详情"
          autofocus
          @click="closeDrawer"
        >
          <X class="size-4" />
        </button>
      </div>

      <!-- 主内容滚区 -->
      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-2)]">
        <!-- 公告卡片 -->
        <section class="rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)] space-y-[var(--space-1)]">
          <div class="flex items-center justify-between">
            <span class="text-[length:var(--text-sm)] font-semibold">群公告</span>
            <AppBadge v-if="detail.isOwner" variant="accent" label="群主可编辑" />
          </div>
          <textarea
            v-if="detail.isOwner"
            v-model="announcementInput"
            rows="2"
            maxlength="200"
            placeholder="发布群公告（最多 200 字）..."
            class="w-full resize-none rounded-[var(--radius-sm)] border border-line bg-surface px-[var(--space-1)] py-[var(--space-1)] text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          />
          <p v-else class="m-0 text-[length:var(--text-sm)] text-ink-2 whitespace-pre-wrap">
            {{ detail.announcement || '暂无群公告' }}
          </p>
        </section>

        <!-- 个人与群主设置 -->
        <section class="rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)] space-y-[var(--space-2)]">
          <AppInput v-if="detail.isOwner" v-model="groupNameInput" label="群聊名称" />
          <AppInput v-model="aliasInput" label="我在本群的昵称" placeholder="留空则使用平台昵称" />
          <AppInput v-model="remarkInput" label="群备注（仅自己可见）" placeholder="给群聊加个好记的备注" />

          <div class="grid grid-cols-2 gap-[var(--space-1)]">
            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-[var(--space-1)] py-[var(--space-1)] text-[length:var(--text-sm)] cursor-pointer"
              :class="pinnedInput ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
              @click="pinnedInput = !pinnedInput"
            >
              <Pin class="size-4" />
              <span>{{ pinnedInput ? '已置顶' : '置顶会话' }}</span>
            </button>
            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-[var(--space-1)] py-[var(--space-1)] text-[length:var(--text-sm)] cursor-pointer"
              :class="mutedInput ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
              @click="mutedInput = !mutedInput"
            >
              <BellOff class="size-4" />
              <span>{{ mutedInput ? '已免打扰' : '免打扰' }}</span>
            </button>
          </div>

          <button
            v-if="detail.isOwner"
            type="button"
            class="flex w-full items-center justify-between rounded-[var(--radius-sm)] border px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-sm)] cursor-pointer"
            :class="muteAllInput ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-1'"
            @click="muteAllInput = !muteAllInput"
          >
            <span class="flex items-center gap-1.5">
              <Lock class="size-4" />
              <span>全员禁言（仅群主可发言）</span>
            </span>
            <span class="text-[length:var(--text-xs)] font-semibold">{{ muteAllInput ? '开启' : '关闭' }}</span>
          </button>

          <p v-if="statusText" class="m-0 text-[length:var(--text-xs)] text-accent">{{ statusText }}</p>

          <AppButton block :loading="saving" @click="handleSave">
            保存群设置
          </AppButton>
        </section>

        <!-- 群成员与邀请 -->
        <section class="rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)] space-y-[var(--space-1)]">
          <div class="flex items-center justify-between">
            <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-semibold">
              <Users class="size-4 text-accent" />
              <span>群成员（{{ members.length }}）</span>
            </span>
            <AppButton
              v-if="invitableFriends.length > 0"
              variant="ghost"
              size="sm"
              @click="showInviteList = !showInviteList"
            >
              <UserPlus class="size-4" />
              <span>邀请好友</span>
            </AppButton>
          </div>

          <!-- 邀请好友面板 -->
          <div v-if="showInviteList" class="rounded-[var(--radius-sm)] border border-line bg-surface p-[var(--space-1)] space-y-[var(--space-1)]">
            <button
              v-for="f in invitableFriends"
              :key="f.uid"
              type="button"
              class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-half)] text-left text-[length:var(--text-sm)] hover:bg-subtle cursor-pointer"
              @click="toggleInviteUid(f.uid)"
            >
              <span class="flex-1 truncate">{{ f.nickname }} (#{{ f.uid }})</span>
              <span
                class="flex size-4 items-center justify-center rounded-[var(--radius-sm)] border"
                :class="inviteUids.includes(f.uid) ? 'border-accent bg-accent text-accent-ink' : 'border-line'"
              >
                <Check v-if="inviteUids.includes(f.uid)" class="size-3" />
              </span>
            </button>
            <AppButton
              size="sm"
              block
              :disabled="!inviteUids.length"
              :loading="saving"
              @click="handleInviteSubmit"
            >
              发送邀请 ({{ inviteUids.length }})
            </AppButton>
          </div>

          <div class="space-y-1">
            <div
              v-for="m in members"
              :key="m.uid"
              class="flex items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-1)] hover:bg-surface"
            >
              <AppAvatar
                size="sm"
                :src="m.hasAvatar ? `/api/platform/avatar/${m.uid}` : null"
                :has-image="m.hasAvatar"
                :name="m.alias || m.nickname"
              />
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1">
                  <span class="truncate text-[length:var(--text-sm)] font-medium">
                    {{ m.alias || m.nickname }}
                  </span>
                  <AppBadge v-if="m.isOwner" variant="accent" label="群主" />
                </div>
                <span class="text-[length:var(--text-xs)] text-ink-3">#{{ m.uid }} · Lv{{ m.level }}</span>
              </div>
              <button
                v-if="detail.isOwner && !m.isOwner"
                type="button"
                class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-accent-soft hover:text-accent cursor-pointer"
                title="移出群聊"
                aria-label="移出群聊"
                @click="handleKick(m.uid)"
              >
                <UserMinus class="size-4" />
              </button>
              <Shield v-else-if="m.isOwner" class="size-4 text-accent" />
            </div>
          </div>
        </section>
      </div>

      <!-- 底部退群 / 解散操作 -->
      <div class="shrink-0 border-t border-line bg-surface p-[var(--space-2)] space-y-[var(--space-1)]">
        <p v-if="confirmLeave" class="m-0 text-center text-[length:var(--text-xs)] text-accent">
          {{ detail.isOwner ? '你是群主，退出会直接解散群聊，再点一次确认。' : '确定要退群吗？再点一次确认。' }}
        </p>
        <div class="flex gap-[var(--space-1)]">
          <AppButton v-if="confirmLeave" variant="secondary" block @click="confirmLeave = false">
            取消
          </AppButton>
          <AppButton variant="danger" block :loading="saving" @click="handleLeave">
            {{ confirmLeave ? '确认退出' : detail.isOwner ? '解散并退出群聊' : '退出群聊' }}
          </AppButton>
        </div>
      </div>
    </div>
  </dialog>
</template>
