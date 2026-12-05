<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowLeft,
  Compass,
  LogOut,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Send,
  Sun,
  User,
  Users,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppBubble from '@/components/ui/AppBubble.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppListItem from '@/components/ui/AppListItem.vue';
import { useAuthStore } from '@/stores/auth';
import { useConversationsStore } from '@/stores/conversations';
import { useThemeStore } from '@/stores/theme';

type NavTab = 'messages' | 'plaza' | 'contacts' | 'me';

const router = useRouter();
const auth = useAuthStore();
const store = useConversationsStore();
const theme = useThemeStore();

const activeTab = ref<NavTab>('messages');
const searchQuery = ref('');
const draftText = ref('');
const mobileDetailOpen = ref(false);

const navItems: Array<{ key: NavTab; label: string }> = [
  { key: 'messages', label: '消息' },
  { key: 'plaza', label: '广场' },
  { key: 'contacts', label: '通讯录' },
  { key: 'me', label: '我的' },
];

const filteredConversations = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return store.conversations;
  return store.conversations.filter(
    item => item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
  );
});

const userAvatarSrc = computed(() =>
  auth.user?.hasAvatar && auth.user?.uid ? `/api/platform/avatar/${auth.user.uid}` : null
);

function formatClock(ts?: number | null): string {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

async function openConversation(key: string): Promise<void> {
  await store.selectConversation(key);
  mobileDetailOpen.value = true;
}

function switchTab(tab: NavTab): void {
  activeTab.value = tab;
  mobileDetailOpen.value = false;
}

async function handleSend(): Promise<void> {
  const text = draftText.value.trim();
  if (!text) return;
  try {
    await store.sendToActive(text);
    draftText.value = '';
  } catch {
    // 错误已在 store.messageError 呈现
  }
}

async function handleLogout(): Promise<void> {
  store.reset();
  await auth.logout();
  await router.replace({ name: 'login' });
}

onMounted(async () => {
  await store.loadConversations();
  // 默认选中第一条真实会话方便桌面首屏直览
  const first = store.conversations[0];
  if (first && !store.activeKey) {
    await store.selectConversation(first.key);
  }
});
</script>

<template>
  <div class="flex h-full flex-col bg-canvas text-ink-1">
    <!-- 顶部应用栏（展示当前登录用户头像、昵称、UID 与主题切换） -->
    <header class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
      <div class="flex min-w-0 items-center gap-[var(--space-2)]">
        <div class="flex items-center gap-[var(--space-1)]">
          <span class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] bg-accent text-accent-ink font-bold text-[length:var(--text-base)]">
            墨
          </span>
          <span class="hidden sm:inline font-bold text-[length:var(--text-md)] tracking-tight">
            Ink &amp; Blades
          </span>
        </div>
        <div v-if="auth.user" class="flex min-w-0 items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] bg-subtle px-[var(--space-1)] py-[var(--space-half)]">
          <AppAvatar
            size="sm"
            :src="userAvatarSrc"
            :has-image="auth.user.hasAvatar"
            :name="auth.user.nickname"
          />
          <span class="truncate font-semibold text-[length:var(--text-sm)] text-ink-1">
            {{ auth.user.nickname }}
          </span>
          <AppBadge variant="accent" :label="'Lv' + auth.user.level" />
          <span class="hidden md:inline text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
            #{{ auth.user.uid }}
          </span>
        </div>
      </div>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          variant="ghost"
          size="sm"
          :aria-label="theme.resolvedTheme === 'dark' ? '切换浅色模式' : '切换暗色模式'"
          @click="theme.toggleQuickTheme()"
        >
          <Sun v-if="theme.resolvedTheme === 'dark'" class="size-4" />
          <Moon v-else class="size-4" />
          <span class="hidden md:inline">{{ theme.resolvedTheme === 'dark' ? '浅色' : '暗色' }}</span>
        </AppButton>
        <AppButton variant="secondary" size="sm" @click="handleLogout">
          <LogOut class="size-4" />
          <span class="hidden sm:inline">退出</span>
        </AppButton>
      </div>
    </header>

    <!-- 主体区：桌面三栏（>= 768px） + 移动单栏推入与底部 Tab（< 768px） -->
    <div class="flex min-h-0 flex-1 overflow-hidden">
      <!-- 桌面左侧导航栏 -->
      <aside class="hidden md:flex w-20 shrink-0 flex-col items-center justify-between border-r border-line bg-surface py-[var(--space-2)]">
        <nav class="flex w-full flex-col items-center gap-[var(--space-1)] px-[var(--space-1)]" aria-label="主导航">
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            class="relative flex w-full flex-col items-center gap-[var(--space-half)] rounded-[var(--radius-sm)] py-[var(--space-1)] text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
            :class="activeTab === item.key ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
            @click="switchTab(item.key)"
          >
            <MessageSquare v-if="item.key === 'messages'" class="size-5" />
            <Compass v-else-if="item.key === 'plaza'" class="size-5" />
            <Users v-else-if="item.key === 'contacts'" class="size-5" />
            <User v-else class="size-5" />
            <span>{{ item.label }}</span>
            <AppBadge
              v-if="item.key === 'messages' && store.totalMessageUnread > 0"
              class="absolute top-1 right-1"
              :count="store.totalMessageUnread"
            />
          </button>
        </nav>
        <div class="px-[var(--space-1)] text-center text-[length:var(--text-xs)] text-ink-3">
          v0.1
        </div>
      </aside>

      <!-- 中间列表栏（在移动端打开右侧详情时自动隐藏） -->
      <section
        class="flex w-full md:w-80 shrink-0 flex-col border-r border-line bg-surface"
        :class="mobileDetailOpen && activeTab === 'messages' ? 'hidden md:flex' : 'flex'"
      >
        <div class="flex items-center gap-[var(--space-1)] border-b border-line p-[var(--space-2)]">
          <div class="relative flex-1">
            <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input
              v-model="searchQuery"
              type="search"
              placeholder="搜索会话、群聊、好友..."
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
            />
          </div>
          <AppButton variant="ghost" size="sm" aria-label="刷新会话" :loading="store.loadingList" @click="store.loadConversations()">
            <RefreshCw class="size-4" />
          </AppButton>
        </div>

        <!-- 消息 Tab 真实会话列表 -->
        <div v-if="activeTab === 'messages'" class="flex-1 overflow-y-auto p-[var(--space-1)] space-y-[var(--space-half)]">
          <p
            v-if="store.listError"
            class="m-[var(--space-1)] rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
          >
            {{ store.listError }}
          </p>
          <p v-else-if="store.loadingList && !store.conversations.length" class="p-[var(--space-3)] text-center text-[length:var(--text-sm)] text-ink-3">
            正在拉取真实会话列表...
          </p>
          <p v-else-if="!filteredConversations.length" class="p-[var(--space-3)] text-center text-[length:var(--text-sm)] text-ink-3">
            暂无匹配会话
          </p>
          <AppListItem
            v-for="conv in filteredConversations"
            :key="conv.key"
            :title="conv.title"
            :subtitle="conv.subtitle"
            :time="formatClock(conv.lastPosted)"
            :active="store.activeKey === conv.key"
            :pinned="conv.pinned"
            :unread="conv.unread"
            :tag="conv.tag"
            @select="openConversation(conv.key)"
          >
            <template #leading>
              <AppAvatar
                size="md"
                :src="conv.avatarPath"
                :has-image="conv.hasAvatar"
                :name="conv.title"
              />
            </template>
          </AppListItem>
        </div>

        <!-- 其它 Tab 中间栏概览（阶段 3/4/5 将填充对应完整列表） -->
        <div v-else class="flex flex-1 flex-col gap-[var(--space-2)] p-[var(--space-2)]">
          <div class="rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)]">
            <h2 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
              {{ navItems.find(n => n.key === activeTab)?.label }}
            </h2>
            <p class="mt-[var(--space-1)] mb-0 text-[length:var(--text-sm)] text-ink-2">
              <template v-if="activeTab === 'plaza'">
                公开广场与独立朋友圈入口将在阶段 3–4 接入，全部沿用同一套视觉 Token。
              </template>
              <template v-else-if="activeTab === 'contacts'">
                好友分组管理、好友申请与群聊目录将在阶段 5 完整展开。
              </template>
              <template v-else>
                当前已登录：{{ auth.user?.nickname }}（UID {{ auth.user?.uid }}），完整个人中心与通知将在阶段 5 接入。
              </template>
            </p>
          </div>
          <AppButton variant="secondary" @click="switchTab('messages')">返回真实消息会话</AppButton>
        </div>
      </section>

      <!-- 右侧内容区 -->
      <main
        class="flex min-w-0 flex-1 flex-col bg-canvas"
        :class="mobileDetailOpen && activeTab === 'messages' ? 'flex' : 'hidden md:flex'"
      >
        <template v-if="activeTab === 'messages' && store.activeConversation">
          <!-- 会话头部 -->
          <div class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
            <div class="flex min-w-0 items-center gap-[var(--space-1)]">
              <AppButton
                variant="ghost"
                size="sm"
                class="md:hidden"
                aria-label="返回会话列表"
                @click="mobileDetailOpen = false"
              >
                <ArrowLeft class="size-4" />
              </AppButton>
              <AppAvatar
                size="sm"
                :src="store.activeConversation.avatarPath"
                :has-image="store.activeConversation.hasAvatar"
                :name="store.activeConversation.title"
              />
              <div class="min-w-0">
                <h2 class="m-0 truncate text-[length:var(--text-md)] leading-[var(--leading-md)] font-semibold">
                  {{ store.activeConversation.title }}
                </h2>
                <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
                  {{ store.activeConversation.tag }} · 实时接口数据
                </p>
              </div>
            </div>
            <AppButton variant="ghost" size="sm" :loading="store.loadingMessages" @click="store.loadActiveMessages()">
              <RefreshCw class="size-4" />
              <span class="hidden sm:inline">刷新消息</span>
            </AppButton>
          </div>

          <!-- 真实消息流 -->
          <div class="flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-2)]">
            <p
              v-if="store.messageError"
              class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
            >
              {{ store.messageError }}
            </p>
            <p v-else-if="store.loadingMessages && !store.messages.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
              正在加载真实消息...
            </p>
            <p v-else-if="!store.messages.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
              暂无消息记录，发一条打个招呼吧。
            </p>
            <AppBubble
              v-for="msg in store.messages"
              :key="msg.id"
              :sender="msg.sender"
              :body="msg.body"
              :time="formatClock(msg.posted)"
              :mine="msg.mine"
              :level="msg.level"
            >
              <template #avatar>
                <AppAvatar
                  size="sm"
                  :src="msg.avatarPath"
                  :has-image="msg.hasAvatar"
                  :name="msg.sender"
                />
              </template>
            </AppBubble>
          </div>

          <!-- 输入栏（支持发送真实消息到当前会话） -->
          <form class="flex shrink-0 items-center gap-[var(--space-1)] border-t border-line bg-surface p-[var(--space-2)]" @submit.prevent="handleSend">
            <input
              v-model="draftText"
              type="text"
              maxlength="500"
              placeholder="输入消息发送到真实服务器..."
              class="h-10 flex-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-2)] text-[length:var(--text-base)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
            />
            <AppButton type="submit" :loading="store.sending" :disabled="!draftText.trim()">
              <Send class="size-4" />
              <span>发送</span>
            </AppButton>
          </form>
        </template>

        <!-- 空态 / 阶段占位视图 -->
        <div v-else class="flex flex-1 flex-col items-center justify-center gap-[var(--space-2)] p-[var(--space-4)] text-center">
          <span class="inline-flex size-14 items-center justify-center rounded-[var(--radius-md)] border border-line bg-surface text-accent text-[length:var(--text-xl)] font-bold shadow-sm">
            墨
          </span>
          <h2 class="m-0 text-[length:var(--text-lg)] font-semibold text-ink-1">
            {{ activeTab === 'messages' ? '选择左侧会话开始聊天' : '阶段 1 外壳与登录已就绪' }}
          </h2>
          <p class="m-0 max-w-md text-[length:var(--text-sm)] text-ink-2">
            当前登录账号 {{ auth.user?.nickname }}（UID {{ auth.user?.uid }}），所有会话数据均来自真实 SQLite 后端接口。
          </p>
        </div>
      </main>
    </div>

    <!-- 移动端底部 Tab 栏（< 768px 展示） -->
    <nav
      class="flex md:hidden shrink-0 items-center justify-around border-t border-line bg-surface pt-[var(--space-1)] pb-[calc(var(--space-1)+env(safe-area-inset-bottom))]"
      aria-label="底部导航"
    >
      <button
        v-for="item in navItems"
        :key="item.key"
        type="button"
        class="relative flex flex-1 flex-col items-center gap-[var(--space-half)] py-[var(--space-half)] text-[length:var(--text-xs)] font-medium cursor-pointer"
        :class="activeTab === item.key ? 'text-accent' : 'text-ink-2'"
        @click="switchTab(item.key)"
      >
        <MessageSquare v-if="item.key === 'messages'" class="size-5" />
        <Compass v-else-if="item.key === 'plaza'" class="size-5" />
        <Users v-else-if="item.key === 'contacts'" class="size-5" />
        <User v-else class="size-5" />
        <span>{{ item.label }}</span>
        <AppBadge
          v-if="item.key === 'messages' && store.totalMessageUnread > 0"
          class="absolute top-0 right-4"
          :count="store.totalMessageUnread"
        />
      </button>
    </nav>
  </div>
</template>
