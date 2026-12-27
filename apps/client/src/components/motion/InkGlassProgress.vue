<script setup lang="ts">
/**
 * 双风格物理动效进度条（对应 xiaxia-motion-library 27-progress-ink & 27-progress-liquid）
 * - 墨刃默认态：宣纸凹槽 + 玄墨朱砂水墨晕染笔触 + 末端古铜墨珠微光
 * - 霜琉璃态：液态玻璃管槽 + 冰川蓝青瓷流体 + 缓动液面高光折射
 * 严格使用 design-tokens.css 语义变量，零硬编码色值，遵循 prefers-reduced-motion。
 */
import { computed } from 'vue';

let inkFilterSeed = 0;

const props = withDefaults(
  defineProps<{
    value: number;
    max?: number;
    label?: string;
    hint?: string;
    showPercent?: boolean;
    size?: 'xs' | 'sm' | 'md';
    ariaLabel?: string;
  }>(),
  {
    max: 100,
    label: '',
    hint: '',
    showPercent: false,
    size: 'sm',
    ariaLabel: '',
  },
);

const inkFilterId = `ib-ink-progress-filter-${++inkFilterSeed}`;

const safeMax = computed(() => (Number.isFinite(props.max) && props.max > 0 ? props.max : 100));
const clampedValue = computed(() => {
  const n = Number.isFinite(props.value) ? props.value : 0;
  return Math.min(safeMax.value, Math.max(0, n));
});
const percent = computed(() => Math.round((clampedValue.value / safeMax.value) * 100));
const exactPercent = computed(() => (clampedValue.value / safeMax.value) * 100);

const heightClass = computed(() => {
  if (props.size === 'xs') return 'h-1.5';
  if (props.size === 'md') return 'h-3';
  return 'h-2';
});
</script>

<template>
  <div class="ib-progress-root w-full space-y-1">
    <div
      v-if="label || hint || showPercent"
      class="flex items-center justify-between gap-2 text-[length:var(--text-xs)]"
    >
      <span v-if="label" class="truncate font-medium text-ink-2">{{ label }}</span>
      <span
        v-if="hint || showPercent"
        class="shrink-0 font-[family-name:var(--font-mono)] tabular-nums text-ink-3"
      >
        {{ hint || `${percent}%` }}
      </span>
    </div>

    <!-- 隐藏 SVG 滤镜：仅作用于墨刃宣纸水墨晕染边缘装饰层 -->
    <svg class="pointer-events-none absolute size-0 overflow-hidden" aria-hidden="true" focusable="false">
      <defs>
        <filter :id="inkFilterId" x="-6%" y="-40%" width="112%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06 0.24" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>

    <div
      role="progressbar"
      :aria-label="ariaLabel || label || '当前进度'"
      :aria-valuenow="Math.round(clampedValue)"
      aria-valuemin="0"
      :aria-valuemax="Math.round(safeMax)"
      class="ib-progress-track relative w-full overflow-hidden rounded-[var(--radius-sm)] border border-hairline"
      :class="heightClass"
    >
      <!-- 主填充条：墨刃态为玄墨朱砂笔触，霜琉璃态由 main.css 切为冰川液态玻璃管 -->
      <div
        class="ib-progress-fill relative h-full overflow-hidden rounded-[inherit]"
        :style="{ width: `${exactPercent}%` }"
      >
        <!-- 墨刃宣纸水墨晕染层（霜琉璃下自动隐藏） -->
        <span
          class="ib-progress-ink-edge pointer-events-none absolute inset-0 block"
          :style="{ filter: `url(#${inkFilterId})` }"
          aria-hidden="true"
        />

        <!-- 霜琉璃液面微光流动层（墨刃默认态透明，霜琉璃下显露） -->
        <span
          class="ib-progress-liquid-sheen pointer-events-none absolute inset-0 block opacity-0"
          aria-hidden="true"
        />

        <!-- 笔尖/液面前沿高光珠 -->
        <span
          v-if="exactPercent > 3 && exactPercent < 100"
          class="ib-progress-tip pointer-events-none absolute top-0 right-0 bottom-0 w-2.5"
          aria-hidden="true"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ib-progress-track {
  background: var(--motion-progress-track);
  box-shadow: inset 0 1px 2px color-mix(in oklab, var(--ink-1) 8%, transparent);
}

.ib-progress-fill {
  background: linear-gradient(
    90deg,
    var(--motion-progress-fill-a) 0%,
    var(--motion-progress-fill-b) 78%,
    color-mix(in oklab, var(--motion-progress-fill-b) 76%, var(--motion-progress-tip)) 100%
  );
  transition: width 460ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1));
}

.ib-progress-ink-edge {
  background: linear-gradient(
    90deg,
    transparent 0%,
    color-mix(in oklab, var(--motion-progress-fill-b) 24%, transparent) 68%,
    color-mix(in oklab, var(--motion-progress-tip) 42%, transparent) 100%
  );
}

.ib-progress-liquid-sheen {
  background: linear-gradient(
    105deg,
    transparent 20%,
    color-mix(in oklab, var(--glass-specular) 64%, transparent) 48%,
    transparent 76%
  );
  background-size: 200% 100%;
  transition: opacity 220ms ease;
}

.ib-progress-tip {
  background: radial-gradient(
    circle at 80% 50%,
    color-mix(in oklab, var(--motion-progress-tip) 90%, transparent) 0%,
    transparent 74%
  );
}

@keyframes ib-liquid-glint {
  0% {
    transform: translate3d(-65%, 0, 0);
  }
  100% {
    transform: translate3d(135%, 0, 0);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .ib-progress-liquid-sheen {
    animation: ib-liquid-glint 3.6s linear infinite;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ib-progress-fill {
    transition: width 140ms linear;
  }
}
</style>
