<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Check, Plus, Users, X } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import type { FriendItem } from '@/api/schemas';

const props = defineProps<{
  open: boolean;
  friends: FriendItem[];
  onCreateGroup: (name: string, uids: number[]) => Promise<number>;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const groupName = ref('');
const filterText = ref('');
const selectedUids = ref<number[]>([]);
const submitting = ref(false);
const errorText = ref('');

const filteredFriends = computed(() => {
  const q = filterText.value.trim().toLowerCase();
  if (!q) return props.friends;
  return props.friends.filter(
    (f) => f.nickname.toLowerCase().includes(q) || String(f.uid).includes(q)
  );
});

function toggleUid(uid: number): void {
  if (selectedUids.value.includes(uid)) {
    selectedUids.value = selectedUids.value.filter((id) => id !== uid);
  } else {
    selectedUids.value = [...selectedUids.value, uid];
  }
}

function closeModal(): void {
  emit('update:open', false);
}

async function handleSubmit(): Promise<void> {
  const name = groupName.value.trim();
  if (!name) {
    errorText.value = '请输入群聊名称。';
    return;
  }
  submitting.value = true;
  errorText.value = '';
  try {
    await props.onCreateGroup(name, selectedUids.value);
    groupName.value = '';
    selectedUids.value = [];
    filterText.value = '';
    closeModal();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '创建群聊失败。';
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.open,
  (next) => {
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (next && !dialog.open) {
      errorText.value = '';
      dialog.showModal();
    } else if (!next && dialog.open) {
      dialog.close();
    }
  }
);

onMounted(() => {
  const dialog = dialogRef.value;
  if (!dialog) return;
  // Safari 等未支持 closedby 属性的浏览器使用指针位置回退判断遮罩点击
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
      if (pressedOutside && isOutside(e)) closeModal();
    });
  }
});
</script>

<template>
  <dialog
    ref="dialogRef"
    closedby="any"
    aria-labelledby="create-group-title"
    class="m-auto w-[min(92vw,440px)] rounded-[var(--radius-md)] border border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeModal"
  >
    <div class="flex items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <div class="flex items-center gap-[var(--space-1)]">
        <Users class="size-5 text-accent" />
        <h1 id="create-group-title" class="m-0 text-[length:var(--text-md)] font-semibold">
          发起群聊
        </h1>
      </div>
      <button
        type="button"
        class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        aria-label="关闭弹窗"
        @click="closeModal"
      >
        <X class="size-4" />
      </button>
    </div>

    <form class="space-y-[var(--space-2)] p-[var(--space-2)]" @submit.prevent="handleSubmit">
      <AppInput
        v-model="groupName"
        label="群聊名称"
        placeholder="例如：赤壁策划讨论组"
        autofocus
      />

      <div class="space-y-[var(--space-1)]">
        <div class="flex items-center justify-between text-[length:var(--text-sm)]">
          <span class="font-medium text-ink-1">邀请好友（可选）</span>
          <span class="text-[length:var(--text-xs)] text-ink-3">已选 {{ selectedUids.length }} 人</span>
        </div>
        <AppInput v-model="filterText" type="search" placeholder="筛选好友昵称或 UID..." />
        <div class="max-h-48 overflow-y-auto rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-half)] space-y-0.5">
          <p v-if="!filteredFriends.length" class="py-[var(--space-2)] text-center text-[length:var(--text-xs)] text-ink-3">
            暂无可邀请好友
          </p>
          <button
            v-for="f in filteredFriends"
            :key="f.uid"
            type="button"
            class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-1)] py-[var(--space-1)] text-left transition-colors cursor-pointer"
            :class="selectedUids.includes(f.uid) ? 'bg-accent-soft text-ink-1' : 'hover:bg-subtle'"
            @click="toggleUid(f.uid)"
          >
            <AppAvatar
              size="sm"
              :src="f.hasAvatar ? `/api/platform/avatar/${f.uid}` : null"
              :has-image="f.hasAvatar"
              :name="f.nickname"
            />
            <span class="flex-1 truncate text-[length:var(--text-sm)] font-medium">{{ f.nickname }}</span>
            <span class="text-[length:var(--text-xs)] text-ink-3">#{{ f.uid }}</span>
            <span
              class="flex size-5 items-center justify-center rounded-[var(--radius-sm)] border"
              :class="selectedUids.includes(f.uid) ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface'"
            >
              <Check v-if="selectedUids.includes(f.uid)" class="size-3.5" />
            </span>
          </button>
        </div>
      </div>

      <p
        v-if="errorText"
        class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-accent"
      >
        {{ errorText }}
      </p>

      <div class="flex items-center justify-end gap-[var(--space-1)] pt-[var(--space-1)]">
        <AppButton type="button" variant="secondary" @click="closeModal">取消</AppButton>
        <AppButton type="submit" :loading="submitting">
          <Plus class="size-4" />
          <span>创建群聊</span>
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
