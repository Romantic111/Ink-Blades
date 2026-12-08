<script setup lang="ts">
import { ref } from 'vue';
import { Check, Copy, ShieldCheck, Users } from 'lucide-vue-next';
import organizerImg from '@/assets/contest/organizer.jpg';
import judgeImg from '@/assets/contest/judge.jpg';
import judgeFanyeImg from '@/assets/contest/judge-fanye.jpg';
import judgeZhongzhImg from '@/assets/contest/judge-zhongzh.jpg';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

defineProps<{
  embedded?: boolean;
}>();

const copiedKey = ref('');

const organizer = {
  name: '阴雨天',
  qq: '27777570',
  role: 'ORGANIZER',
  avatar: organizerImg,
};

const judges = [
  { name: 'zzcclll朱苦力', qq: '3147787336', role: 'JUDGE', avatar: judgeImg },
  { name: '凡野', qq: '1090259036', role: 'JUDGE', avatar: judgeFanyeImg },
  { name: 'zhongzh', qq: '3599530800', role: 'JUDGE', avatar: judgeZhongzhImg },
];

async function copyText(key: string, value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    copiedKey.value = key;
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 2000);
  } catch {
    // 忽略无剪贴板权限情况
  }
}
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section
      v-if="!embedded"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-1)]"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">赛事人员</h2>
          <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
            点击 QQ 号旁「复制」即可快捷联系，或加入赛事官方 QQ 群
            <strong class="text-accent font-[family-name:var(--font-mono)]">1124170009</strong>。
          </p>
        </div>
        <AppButton variant="secondary" size="sm" @click="copyText('qq-group', '1124170009')">
          <Check v-if="copiedKey === 'qq-group'" class="size-3.5 text-accent" />
          <Copy v-else class="size-3.5" />
          <span>{{ copiedKey === 'qq-group' ? '已复制群号' : '复制赛事群号' }}</span>
        </AppButton>
      </div>
    </section>

    <!-- 主办 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex items-center gap-2">
        <ShieldCheck class="size-4 text-accent" />
        <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">主办</h3>
        <AppBadge variant="accent" label="1 人" />
      </div>

      <article class="flex flex-wrap items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] max-w-md">
        <img
          :src="organizer.avatar"
          :alt="`${organizer.name}的头像`"
          class="size-20 rounded-[var(--radius-md)] border border-line object-cover"
        />
        <div class="min-w-0 flex-1 space-y-1">
          <AppBadge variant="accent" :label="organizer.role" />
          <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ organizer.name }}</div>
          <div class="flex items-center gap-2 text-[length:var(--text-xs)] text-ink-2">
            <span class="font-[family-name:var(--font-mono)]">QQ {{ organizer.qq }}</span>
            <AppButton variant="ghost" size="sm" @click="copyText('org', organizer.qq)">
              <Check v-if="copiedKey === 'org'" class="size-3 text-accent" />
              <Copy v-else class="size-3" />
              <span>{{ copiedKey === 'org' ? '已复制' : '复制' }}</span>
            </AppButton>
          </div>
        </div>
      </article>
    </section>

    <!-- 评委阵容 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex items-center gap-2">
        <Users class="size-4 text-accent" />
        <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">评委阵容</h3>
        <AppBadge variant="neutral" :label="`${judges.length} 人`" />
      </div>

      <div class="grid gap-[var(--space-2)] sm:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="judge in judges"
          :key="judge.qq"
          class="flex items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
        >
          <img
            :src="judge.avatar"
            :alt="`${judge.name}的头像`"
            class="size-16 shrink-0 rounded-[var(--radius-md)] border border-line object-cover"
          />
          <div class="min-w-0 flex-1 space-y-1">
            <AppBadge variant="neutral" :label="judge.role" />
            <div class="truncate text-[length:var(--text-sm)] font-bold text-ink-1">{{ judge.name }}</div>
            <div class="flex items-center gap-1 text-[length:var(--text-xs)] text-ink-2">
              <span class="truncate font-[family-name:var(--font-mono)]">QQ {{ judge.qq }}</span>
              <AppButton variant="ghost" size="sm" @click="copyText(judge.qq, judge.qq)">
                <Check v-if="copiedKey === judge.qq" class="size-3 text-accent" />
                <Copy v-else class="size-3" />
                <span>{{ copiedKey === judge.qq ? '已复制' : '复制' }}</span>
              </AppButton>
            </div>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
