/**
 * 零依赖 FLIP 平滑布局重排组合式函数（灵感源自 LeiBox collection-layout-morph）
 * 在列表/卡片视图切换前后捕获可视元素几何坐标并平滑过渡，遵守 prefers-reduced-motion。
 */
import { nextTick, type Ref } from 'vue';

export function useLayoutMorph(containerRef: Ref<HTMLElement | null>) {
  async function morph(mutate: () => void): Promise<void> {
    const root = containerRef.value;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!root || reduced) {
      mutate();
      return;
    }

    // 仅对首屏前 24 个标记元素做 FLIP 位移，避免大列表卡顿
    const beforeRects = new Map<string, DOMRect>();
    const nodes = [...root.querySelectorAll<HTMLElement>('[data-morph-id]')].slice(0, 24);
    for (const node of nodes) {
      const id = node.dataset.morphId;
      if (id) {
        beforeRects.set(id, node.getBoundingClientRect());
      }
    }

    mutate();
    await nextTick();

    const afterNodes = [...root.querySelectorAll<HTMLElement>('[data-morph-id]')].slice(0, 24);
    for (const node of afterNodes) {
      const id = node.dataset.morphId;
      if (!id) continue;
      const prev = beforeRects.get(id);
      if (!prev) continue;
      const next = node.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      const sx = next.width > 0 ? prev.width / next.width : 1;
      const sy = next.height > 0 ? prev.height / next.height : 1;
      if (
        Math.abs(dx) < 1 &&
        Math.abs(dy) < 1 &&
        Math.abs(sx - 1) < 0.02 &&
        Math.abs(sy - 1) < 0.02
      ) {
        continue;
      }
      node.animate(
        [
          {
            transformOrigin: 'top left',
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
          },
          {
            transformOrigin: 'top left',
            transform: 'translate3d(0, 0, 0) scale(1, 1)',
          },
        ],
        {
          duration: 300,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        },
      );
    }
  }

  return { morph };
}
