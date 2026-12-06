<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import vyronImg from '@/assets/contest/operator-vyron.jpg';
import clawImg from '@/assets/contest/operator-claw.jpg';
import uluruImg from '@/assets/contest/operator-uluru.jpg';
import medicImg from '@/assets/contest/operator-medic.jpg';
import InkSpreadCarousel from '@/components/leibox/ink-spread-carousel/InkSpreadCarousel.vue';
import AppBadge from '@/components/ui/AppBadge.vue';

interface OperatorItem {
  key: 'vyron' | 'claw' | 'uluru' | 'medic';
  name: string;
  glyph: string;
  role: string;
  skill: string;
  description: string;
  note: string;
  image: string;
}

const operators: OperatorItem[] = [
  {
    key: 'vyron',
    name: '威龙',
    glyph: '龙',
    role: '对决评分',
    skill: '豪意值',
    description: '评委匿名为合格稿另评 −2 至 +2 分豪意值。威龙的豪意值加入对决分。',
    note: '评审现金仍按基础评审总分计算。',
    image: vyronImg,
  },
  {
    key: 'claw',
    name: '骇爪',
    glyph: '爪',
    role: '物资线索',
    skill: '非洲之心线索',
    description: '本人在轮末仍在场时，随机获得一条关于非洲之心的线索。',
    note: '非洲之心全场唯一，价值 1314w 局内现金。',
    image: clawImg,
  },
  {
    key: 'uluru',
    name: '乌鲁鲁',
    glyph: '岩',
    role: '撤离点对决',
    skill: '淘汰奖励',
    description: '在普通撤离点或丢包点的一步相邻格，击倒敌队最后一名成员并在该成员被淘汰时满足归属条件，可获得额外 88w。',
    note: '每支敌队只发一次。若多人符合，由击倒当轮排名最高的乌鲁鲁领取。',
    image: uluruImg,
  },
  {
    key: 'medic',
    name: '蜂医',
    glyph: '蜂',
    role: '丢包撤离',
    skill: '加速移动',
    description: '可以沿两条连续连线走两格，每一步都必须缩短到丢包点的最短步数。',
    note: '仅在最终落点投稿、搜索或对决。丢包撤名额用掉后恢复为一格。',
    image: medicImg,
  },
];

const selectedKey = ref<OperatorItem['key']>('vyron');

const activeOperator = computed(
  () => operators.find((item) => item.key === selectedKey.value) ?? operators[0]
);

const selectedIndex = computed(() =>
  Math.max(0, operators.findIndex((item) => item.key === selectedKey.value))
);

const carouselSlides = operators.map((item) => ({
  src: item.image,
  alt: `${item.name}立绘`,
}));

const carouselOptions = computed(() => ({
  images: carouselSlides,
  index: selectedIndex.value,
  duration: 760,
  roughness: 0.65,
  onIndexChange: (nextIdx: number) => {
    const item = operators[nextIdx];
    if (item) selectedKey.value = item.key;
  },
}));

function handleKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select')) return;
  if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(event.key)) return;
  event.preventDefault();
  const idx = operators.findIndex((item) => item.key === selectedKey.value);
  const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
  selectedKey.value = operators[(idx + step + operators.length) % operators.length].key;
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">干员档案</h2>
          <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
            报名时每人选择 1 名干员，开赛后锁定；同一支队伍内干员不可重复。
          </p>
        </div>
        <span class="text-[length:var(--text-xs)] text-ink-3">支持方向键切换查看</span>
      </div>

      <!-- 干员切换卡 -->
      <div class="grid grid-cols-2 gap-[var(--space-1)] sm:grid-cols-4">
        <button
          v-for="op in operators"
          :key="op.key"
          type="button"
          class="flex items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] border p-[var(--space-1)] text-left transition-colors cursor-pointer"
          :class="
            selectedKey === op.key
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
          "
          :data-testid="`operator-tab-${op.key}`"
          @click="selectedKey = op.key"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] font-bold text-[length:var(--text-sm)]"
            :class="selectedKey === op.key ? 'bg-accent text-accent-ink' : 'bg-subtle text-ink-1'"
          >
            {{ op.glyph }}
          </span>
          <div class="min-w-0">
            <div class="truncate font-semibold text-[length:var(--text-sm)]">{{ op.name }}</div>
            <div class="truncate text-[length:var(--text-xs)] text-ink-3">{{ op.role }}</div>
          </div>
        </button>
      </div>

      <!-- 当前干员详情 -->
      <div class="grid gap-[var(--space-3)] rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)] md:grid-cols-[260px_1fr]">
        <div
          class="mx-auto w-60 max-w-full overflow-hidden rounded-[var(--radius-md)]"
          data-testid="operator-ink-carousel"
        >
          <InkSpreadCarousel :options="carouselOptions" />
        </div>
        <div class="flex flex-col justify-between gap-[var(--space-2)]">
          <div class="space-y-[var(--space-2)]">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] bg-accent text-[length:var(--text-md)] font-bold text-accent-ink">
                {{ activeOperator.glyph }}
              </span>
              <h3 class="m-0 text-[length:var(--text-xl)] font-bold text-ink-1" data-testid="operator-active-name">
                {{ activeOperator.name }}
              </h3>
              <AppBadge variant="accent" :label="activeOperator.role" />
            </div>

            <div class="rounded-[var(--radius-sm)] border border-line bg-surface p-[var(--space-2)] space-y-1">
              <div class="text-[length:var(--text-xs)] font-semibold text-accent">
                专属技能 · {{ activeOperator.skill }}
              </div>
              <p class="m-0 text-[length:var(--text-base)] leading-[var(--leading-md)] text-ink-1">
                {{ activeOperator.description }}
              </p>
            </div>
          </div>

          <div class="rounded-[var(--radius-sm)] bg-subtle px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] leading-[var(--leading-sm)] text-ink-2">
            补充规则：{{ activeOperator.note }}
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
