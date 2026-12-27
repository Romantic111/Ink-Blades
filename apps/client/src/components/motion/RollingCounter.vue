<script setup lang="ts">
/**
 * 机械回弹数字滚轮（对应 xiaxia-motion-library 38-count-roll / 35-like-flip）
 * 特性：
 * - 按位拆分数字，变化时逐位以物理弹簧曲线纵向滚动就位
 * - 强制等宽数字（tabular-nums），杜绝跳位闪烁
 * - 遵循 prefers-reduced-motion，减弱动态下即时刷新
 */
import { computed } from 'vue';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const props = withDefaults(
  defineProps<{
    value: number;
    /** 数值为 0 时替代显示的文字（如「点赞」「赞」）；不传则显示 0 */
    zeroLabel?: string;
  }>(),
  {
    zeroLabel: '',
  },
);

const safeValue = computed(() => (Number.isFinite(props.value) ? Math.max(0, Math.round(props.value)) : 0));

const tokens = computed(() => {
  const str = String(safeValue.value);
  return Array.from(str).map((ch, idx) => ({
    key: `${str.length - idx}-${ch >= '0' && ch <= '9' ? 'd' : ch}`,
    char: ch,
    digit: ch >= '0' && ch <= '9' ? Number(ch) : -1,
  }));
});
</script>

<template>
  <span v-if="safeValue === 0 && zeroLabel" class="inline-block leading-none">{{ zeroLabel }}</span>
  <span
    v-else
    class="ib-roll-counter inline-flex items-baseline font-[family-name:var(--font-mono)] tabular-nums leading-none"
    :aria-label="String(safeValue)"
  >
    <template v-for="tok in tokens" :key="tok.key">
      <span v-if="tok.digit >= 0" class="ib-roll-slot" aria-hidden="true">
        <span class="ib-roll-reel" :style="{ '--roll-digit': tok.digit }">
          <span v-for="d in DIGITS" :key="d" class="ib-roll-digit">{{ d }}</span>
        </span>
      </span>
      <span v-else aria-hidden="true">{{ tok.char }}</span>
    </template>
  </span>
</template>

<style scoped>
.ib-roll-slot {
  display: inline-block;
  height: 1.1em;
  overflow: hidden;
  vertical-align: -0.12em;
}

.ib-roll-reel {
  display: flex;
  flex-direction: column;
  transform: translate3d(0, calc(var(--roll-digit, 0) * -1.1em), 0);
  transition: transform 360ms var(--ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1));
  will-change: transform;
}

.ib-roll-digit {
  display: flex;
  height: 1.1em;
  align-items: center;
  justify-content: center;
  line-height: 1.1em;
}

@media (prefers-reduced-motion: reduce) {
  .ib-roll-reel {
    transition: none;
  }
}
</style>
