<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Check, Copy, Megaphone, RefreshCw, Search, UserPlus } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { RecruitmentResponse } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { useContactsStore } from '@/stores/contacts';

const emit = defineEmits<{
  navigate: [section: 'signup' | 'team'];
}>();

const auth = useAuthStore();
const contactsStore = useContactsStore();

const loading = ref(false);
const busy = ref(false);
const data = ref<RecruitmentResponse | null>(null);
const query = ref('');
const copiedUid = ref<number | null>(null);
const sentRequestUids = ref<Set<number>>(new Set());
const statusMessage = ref('');
const errorText = ref('');

const filteredListings = computed(() => {
  const list = data.value?.listings ?? [];
  const q = query.value.trim().toLowerCase();
  if (!q) return list;
  return list.filter((entry) =>
    `${entry.name} ${entry.nickname} ${entry.operator} ${entry.uid} ${entry.playerId}`
      .toLowerCase()
      .includes(q)
  );
});

async function loadRecruitment(): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    data.value = await platformApi.getRecruitment();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '读取招募大厅失败。';
  } finally {
    loading.value = false;
  }
}

async function handleAction(action: 'publish' | 'remove'): Promise<void> {
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.recruitmentAction(action);
    statusMessage.value = action === 'publish' ? '招募信息已发布到大厅。' : '招募信息已撤下。';
    await loadRecruitment();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '操作失败。';
  } finally {
    busy.value = false;
  }
}

async function copyCaptainUid(uid: number): Promise<void> {
  try {
    await navigator.clipboard.writeText(String(uid));
    copiedUid.value = uid;
    setTimeout(() => {
      if (copiedUid.value === uid) copiedUid.value = null;
    }, 2000);
  } catch {
    // 忽略无剪贴板权限
  }
}

async function handleAddCaptainFriend(uid: number): Promise<void> {
  errorText.value = '';
  statusMessage.value = '';
  try {
    await contactsStore.sendFriendRequest(uid);
    sentRequestUids.value = new Set(sentRequestUids.value).add(uid);
    statusMessage.value = `已向队长 UID ${uid} 发送好友申请，请在「通讯录」或「消息」沟通组队。`;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '发送好友申请失败。';
  }
}

onMounted(() => {
  void loadRecruitment();
});
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div>
        <div class="flex items-center gap-2">
          <Megaphone class="size-5 text-accent" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">组队招募大厅</h2>
        </div>
        <p class="m-0 mt-1 text-[length:var(--text-sm)] text-ink-2">
          查看正在寻找队友的双人/三人小队，可复制队长 UID 或直接加好友私聊组队。
        </p>
      </div>
      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton variant="secondary" size="sm" @click="emit('navigate', 'team')">管理我的队伍</AppButton>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="loadRecruitment">
          <RefreshCw class="size-4" />
          <span>刷新列表</span>
        </AppButton>
      </div>
    </section>

    <div
      v-if="errorText"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
    >
      {{ errorText }}
    </div>
    <div
      v-if="statusMessage"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1"
      data-testid="recruitment-status-banner"
    >
      {{ statusMessage }}
    </div>

    <!-- 我的招募管理卡片 -->
    <section
      v-if="data"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-1)]"
      data-testid="recruitment-own-card"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">我的招募</h3>
            <AppBadge
              v-if="!data.available"
              variant="neutral"
              label="已关闭"
            />
            <AppBadge
              v-else-if="!data.mine"
              variant="neutral"
              label="未发布"
            />
            <AppBadge
              v-else-if="data.mine.posted && data.mine.canPublish"
              variant="accent"
              label="招募中"
            />
            <AppBadge
              v-else-if="data.mine.members >= data.mine.size"
              variant="neutral"
              label="已满员"
            />
            <AppBadge v-else variant="neutral" label="未发布" />
          </div>
          <p v-if="!data.available" class="m-0 text-[length:var(--text-sm)] text-ink-2">
            报名关闭或开赛后，队友招募列表停止展示。
          </p>
          <p v-else-if="!data.mine" class="m-0 text-[length:var(--text-sm)] text-ink-2">
            已报名的双人或三人队队长可在此发布招募信息，展示在招募大厅。
          </p>
          <p v-else class="m-0 text-[length:var(--text-sm)] text-ink-2">
            {{ data.mine.name }} · 当前 {{ data.mine.members }} / {{ data.mine.size }} 人
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-[var(--space-1)]">
          <AppButton v-if="data.available && !data.mine" size="sm" @click="emit('navigate', 'signup')">
            前往报名
          </AppButton>
          <AppButton
            v-if="data.mine?.canPublish && !data.mine?.posted"
            size="sm"
            :loading="busy"
            data-testid="recruitment-publish-btn"
            @click="handleAction('publish')"
          >
            发布招募
          </AppButton>
          <AppButton
            v-if="data.mine?.posted"
            variant="danger"
            size="sm"
            :loading="busy"
            data-testid="recruitment-remove-btn"
            @click="handleAction('remove')"
          >
            撤下招募
          </AppButton>
        </div>
      </div>
    </section>

    <!-- 招募列表 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
          正在招募的队伍（{{ filteredListings.length }}）
        </h3>
        <div class="relative w-full sm:w-64">
          <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <input
            v-model="query"
            type="search"
            placeholder="搜索队名 / 队长 / 干员..."
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
        </div>
      </div>

      <p v-if="!filteredListings.length" class="m-0 text-[length:var(--text-sm)] text-ink-3">
        {{ data?.listings?.length ? '没有匹配的招募队伍。' : '当前暂无正在招募的队伍。' }}
      </p>

      <div v-else class="grid gap-[var(--space-2)] sm:grid-cols-2">
        <article
          v-for="entry in filteredListings"
          :key="entry.id"
          class="flex flex-col justify-between gap-[var(--space-2)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
        >
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <h4 class="m-0 truncate text-[length:var(--text-md)] font-bold text-ink-1">{{ entry.name }}</h4>
              <AppBadge variant="accent" :label="`缺 ${entry.size - entry.members} 人`" />
            </div>
            <div class="flex flex-wrap items-center gap-2 text-[length:var(--text-xs)] text-ink-2">
              <AppBadge variant="neutral" :label="`队长干员 · ${entry.operator}`" />
              <span>当前 {{ entry.members }} / {{ entry.size }} 人</span>
            </div>
            <div class="text-[length:var(--text-xs)] text-ink-3">
              队长 {{ entry.nickname }} · UID {{ entry.uid }} · 报名 #{{ entry.playerId }}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-[var(--space-1)]">
            <AppButton variant="secondary" size="sm" @click="copyCaptainUid(entry.uid)">
              <Check v-if="copiedUid === entry.uid" class="size-3.5 text-accent" />
              <Copy v-else class="size-3.5" />
              <span>{{ copiedUid === entry.uid ? '已复制 UID' : '复制 UID' }}</span>
            </AppButton>
            <AppButton
              v-if="auth.user && entry.uid !== auth.user.uid"
              variant="secondary"
              size="sm"
              :disabled="sentRequestUids.has(entry.uid)"
              @click="handleAddCaptainFriend(entry.uid)"
            >
              <UserPlus class="size-3.5" />
              <span>{{ sentRequestUids.has(entry.uid) ? '已申请好友' : '加队长好友' }}</span>
            </AppButton>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
