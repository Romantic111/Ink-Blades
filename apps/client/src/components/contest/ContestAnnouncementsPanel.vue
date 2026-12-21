<script setup lang="ts">
import { computed, ref } from 'vue';
import { CalendarClock, Check, Copy, Trophy } from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import MagneticSpotlightCard from '@/components/ui/MagneticSpotlightCard.vue';
import NumberTicker from '@/components/ui/NumberTicker.vue';

const emit = defineEmits<{
  navigate: [section: 'workstation' | 'signup' | 'results' | 'rules' | 'map' | 'operators'];
}>();

const copied = ref(false);

const scheduleItems = computed(() => {
  const now = Date.now();
  const regStart = Date.parse('2026-12-03T00:00:00+08:00');
  const regEnd = Date.parse('2026-12-07T00:00:00+08:00');
  const gameStart = Date.parse('2026-12-07T00:00:00+08:00');
  const gameEnd = Date.parse('2027-01-15T00:00:00+08:00');

  const resolveStatus = (start: number, end: number) => {
    if (now < start) return { label: '尚未开始', variant: 'neutral' as const };
    if (now <= end) return { label: '进行中', variant: 'accent' as const };
    return { label: '已结束', variant: 'neutral' as const };
  };

  return [
    {
      stage: '报名阶段',
      dateRange: '2026-12-03 至 2026-12-07 00:00（北京时间）',
      desc: '在「比赛报名」提交报名，支持单人、双人或三人组队（队内干员不可重复）。',
      status: resolveStatus(regStart, regEnd),
    },
    {
      stage: '正式开赛',
      dateRange: '2026-12-07 起 · 共 30 轮',
      desc: '每轮选格时间由主办设置。第 9 轮开放丢包撤离点，双闸拉下后三轮开放 F6 普通撤离点。',
      status: resolveStatus(gameStart, gameEnd),
    },
  ];
});

async function copyGroupNo(): Promise<void> {
  try {
    await navigator.clipboard.writeText('1124170009');
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch {
    // 剪贴板不可用时忽略异常
  }
}
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <!-- 顶部横幅卡片（指针追光质感 + 快捷入口按钮） -->
    <MagneticSpotlightCard padding="md" elevated>
      <div class="space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-start justify-between gap-[var(--space-2)]">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <Trophy class="size-5 text-accent" />
              <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
                三角D行动 · 赛事概览
              </h2>
            </div>
            <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
              三国杀武将设计赛 · 搜物资 · 比设计 · 双闸撤离
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-[var(--space-1)]">
            <AppButton size="sm" data-testid="contest-go-workstation-btn" @click="emit('navigate', 'workstation')">
              进入赛事工作台
            </AppButton>
            <AppButton variant="secondary" size="sm" data-testid="contest-go-signup-btn" @click="emit('navigate', 'signup')">
              报名与队伍
            </AppButton>
            <AppButton variant="secondary" size="sm" @click="emit('navigate', 'results')">
              赛事成绩公示
            </AppButton>
          </div>
        </div>

        <p class="m-0 rounded-[var(--radius-sm)] bg-subtle px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-sm)] text-ink-2">
          在航天基地 A1–K9 走图、比设计、搜物资；拉下蓝室 G3 与离心机室 E5 双闸，带着局内现金从撤离点安全撤离。
        </p>
      </div>
    </MagneticSpotlightCard>

    <!-- 比赛日程 -->
    <MagneticSpotlightCard padding="md">
      <div class="space-y-[var(--space-2)]">
        <div class="flex items-center gap-2">
          <CalendarClock class="size-4 text-accent" />
          <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
            比赛日程（北京时间）
          </h3>
        </div>

        <div class="grid gap-[var(--space-2)] sm:grid-cols-2">
          <article
            v-for="item in scheduleItems"
            :key="item.stage"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-[var(--space-1)]"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-[length:var(--text-sm)] text-ink-1">{{ item.stage }}</span>
              <AppBadge :variant="item.status.variant" :label="item.status.label" />
            </div>
            <div class="font-semibold text-[length:var(--text-sm)] text-accent font-[family-name:var(--font-mono)]">
              {{ item.dateRange }}
            </div>
            <p class="m-0 text-[length:var(--text-xs)] leading-[var(--leading-sm)] text-ink-2">
              {{ item.desc }}
            </p>
          </article>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-subtle px-[var(--space-2)] py-[var(--space-1)]">
          <div class="text-[length:var(--text-xs)] text-ink-2">
            其他赛事安排将在官方 QQ 群
            <strong class="mx-1 text-accent font-[family-name:var(--font-mono)]">1124170009</strong>
            与本页同步更新。
          </div>
          <AppButton variant="ghost" size="sm" @click="copyGroupNo">
            <Check v-if="copied" class="size-3.5 text-accent" />
            <Copy v-else class="size-3.5" />
            <span>{{ copied ? '已复制群号' : '复制群号' }}</span>
          </AppButton>
        </div>
      </div>
    </MagneticSpotlightCard>

    <!-- 快捷规则概览（动态滚动数字） -->
    <MagneticSpotlightCard padding="md">
      <div class="grid gap-[var(--space-2)] sm:grid-cols-3">
        <div class="rounded-[var(--radius-sm)] border border-hairline bg-canvas p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">赛程总轮数</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-ink-1">
            <NumberTicker :value="30" suffix=" 轮" />
          </div>
        </div>
        <div class="rounded-[var(--radius-sm)] border border-hairline bg-canvas p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">每队人数上限</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)]">
            1–3 人
          </div>
        </div>
        <div class="rounded-[var(--radius-sm)] border border-hairline bg-canvas p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">丢包撤开放轮次</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-ink-1">
            <NumberTicker :value="9" prefix="第 " suffix=" 轮" />
          </div>
        </div>
      </div>
      <div class="mt-[var(--space-2)] flex flex-wrap gap-[var(--space-1)]">
        <AppButton variant="secondary" size="sm" @click="emit('navigate', 'rules')">阅读 11 节规则细则</AppButton>
        <AppButton variant="secondary" size="sm" @click="emit('navigate', 'map')">查看 A1–K9 比赛地图</AppButton>
        <AppButton variant="secondary" size="sm" @click="emit('navigate', 'operators')">查看 4 名干员介绍</AppButton>
      </div>
    </MagneticSpotlightCard>
  </div>
</template>
