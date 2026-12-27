<script setup lang="ts">
/**
 * 浮光点赞与机械滚字按钮（对应 xiaxia-motion-library 32-glow-heart + 35-like-flip）
 * 特性：
 * - 点赞激活瞬间触发心形物理回弹、光环扩散与 8 枚放射微光火花（墨刃为朱砂+古铜，霜琉璃为冰蓝+青瓷）
 * - 集成 RollingCounter 逐位回弹数字滚轮
 * - 完整保留传入的 data-testid 与可访问性语义
 */
import { onBeforeUnmount, ref, watch } from 'vue';
import { Heart } from 'lucide-vue-next';
import RollingCounter from './RollingCounter.vue';

const SPARK_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

const props = withDefaults(
  defineProps<{
    liked: boolean;
    count: number;
    label?: string;
    size?: 'sm' | 'md';
    testId?: string;
    disabled?: boolean;
  }>(),
  {
    label: '点赞',
    size: 'md',
    testId: undefined,
    disabled: false,
  },
);

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();

const bursting = ref(false);
let burstTimer: ReturnType<typeof setTimeout> | null = null;

function triggerBurst(): void {
  if (burstTimer) {
    clearTimeout(burstTimer);
    burstTimer = null;
  }
  bursting.value = false;
  requestAnimationFrame(() => {
    bursting.value = true;
    burstTimer = setTimeout(() => {
      bursting.value = false;
      burstTimer = null;
    }, 560);
  });
}

watch(
  () => props.liked,
  (next, prev) => {
    if (next && !prev) {
      triggerBurst();
    }
  },
);

function handleClick(event: MouseEvent): void {
  if (props.disabled) return;
  if (!props.liked) {
    triggerBurst();
  }
  emit('click', event);
}

onBeforeUnmount(() => {
  if (burstTimer) clearTimeout(burstTimer);
});
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :aria-pressed="liked"
    :data-testid="testId"
    class="ib-like-btn relative inline-flex cursor-pointer items-center rounded-[var(--radius-sm)] transition-colors disabled:opacity-50"
    :class="[
      size === 'sm'
        ? 'gap-1 px-1.5 py-0.5 text-[length:var(--text-xs)]'
        : 'min-h-[38px] gap-1.5 px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-sm)]',
      liked
        ? 'bg-accent-soft font-medium text-accent'
        : 'text-ink-2 hover:bg-subtle hover:text-ink-1',
    ]"
    @click="handleClick"
  >
    <span class="relative inline-flex items-center justify-center">
      <!-- 扩散光环 -->
      <span
        v-if="bursting"
        class="ib-like-ring pointer-events-none absolute inset-[-5px] rounded-[var(--radius-full)]"
        aria-hidden="true"
      />
      <!-- 8 枚放射微光火花 -->
      <span v-if="bursting" class="pointer-events-none absolute inset-0" aria-hidden="true">
        <span
          v-for="(deg, idx) in SPARK_ANGLES"
          :key="deg"
          class="ib-like-spark"
          :class="idx % 2 === 0 ? 'ib-like-spark-a' : 'ib-like-spark-b'"
          :style="{ '--spark-rot': `${deg}deg` }"
        />
      </span>
      <Heart
        class="ib-like-heart relative z-10"
        :class="[
          size === 'sm' ? 'size-3.5' : 'size-4',
          liked ? 'fill-current' : '',
          bursting ? 'is-bursting' : '',
        ]"
        aria-hidden="true"
      />
    </span>

    <RollingCounter :value="count" :zero-label="label" />
  </button>
</template>

<style scoped>
.ib-like-heart {
  transform-origin: center;
  transition: transform 220ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1));
}

.ib-like-btn:active .ib-like-heart {
  transform: scale(0.84);
}

.ib-like-ring {
  border: 1.5px solid color-mix(in oklab, var(--motion-spark-a) 78%, transparent);
  opacity: 0;
}

.ib-like-spark {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 3.5px;
  height: 3.5px;
  margin-top: -1.75px;
  margin-left: -1.75px;
  border-radius: var(--radius-full);
  opacity: 0;
}

.ib-like-spark-a {
  background-color: var(--motion-spark-a);
}

.ib-like-spark-b {
  background-color: var(--motion-spark-b);
}

@keyframes ib-heart-pop {
  0% {
    transform: scale(0.75);
  }
  42% {
    transform: scale(1.32);
  }
  70% {
    transform: scale(0.92);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes ib-heart-ring-out {
  0% {
    opacity: 0.88;
    transform: scale(0.45);
  }
  100% {
    opacity: 0;
    transform: scale(1.55);
  }
}

@keyframes ib-heart-spark-fly {
  0% {
    opacity: 0.95;
    transform: rotate(var(--spark-rot)) translate3d(0, -4px, 0) scale(1);
  }
  75% {
    opacity: 0.85;
  }
  100% {
    opacity: 0;
    transform: rotate(var(--spark-rot)) translate3d(0, -17px, 0) scale(0.25);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .ib-like-heart.is-bursting {
    animation: ib-heart-pop 460ms var(--ease-bounce, cubic-bezier(0.34, 1.56, 0.64, 1));
  }

  .ib-like-ring {
    animation: ib-heart-ring-out 440ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1)) forwards;
  }

  .ib-like-spark {
    animation: ib-heart-spark-fly 500ms var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1)) forwards;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ib-like-ring,
  .ib-like-spark {
    display: none;
  }
}
</style>
