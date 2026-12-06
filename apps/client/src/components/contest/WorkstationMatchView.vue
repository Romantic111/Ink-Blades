<script setup lang="ts">
import { computed } from 'vue';
import { TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from 'reka-ui';
import matchMap from '@/assets/contest/match-map.png';
import legacyMap from '@/assets/contest/map.png';
import type { GameStatusResponse } from '@/api/schemas';

const props = defineProps<{ state: GameStatusResponse | null }>();
const legacy = computed(() => props.state?.mapVersion === 1);
const players = computed(() => props.state?.boardPlayers ?? []);
const statusLabel = { active: '在场', downed: '濒死', eliminated: '淘汰', withdrawn: '撤离' };
const positions = computed(() => {
  const byCell = new Map<string, typeof players.value>();
  for (const player of players.value) {
    if (player.status === 'withdrawn' || player.status === 'eliminated') continue;
    const occupants = byCell.get(player.cell);
    if (occupants) occupants.push(player);
    else byCell.set(player.cell, [player]);
  }
  return [...byCell].map(([cell, occupants]) => ({
    cell,
    occupants,
    gridColumn: cell.charCodeAt(0) - (legacy.value ? 68 : 64),
    gridRow: Number(cell.slice(1)),
  }));
});
</script>

<template>
  <section class="space-y-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
    <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">局内查看<template v-if="state?.round"> · 第 {{ state.match }} 局</template></h3>
    <p v-if="!players.length" class="m-0 text-ink-2">暂无局内选手。</p>
    <template v-else>
      <div class="relative mx-auto max-w-xl">
        <img :src="legacy ? legacyMap : matchMap" class="block w-full rounded-[var(--radius-sm)]" alt="比赛地图" />
        <div class="pointer-events-none absolute inset-0 grid grid-rows-9" :class="legacy ? 'grid-cols-9' : 'grid-cols-11'">
          <TooltipProvider :delay-duration="150">
            <TooltipRoot v-for="position in positions" :key="position.cell">
              <TooltipTrigger as-child>
                <button
                  type="button"
                  :style="{ gridColumn: position.gridColumn, gridRow: position.gridRow }"
                  :aria-label="position.cell + ' 有 ' + position.occupants.length + ' 名选手'"
                  class="pointer-events-auto grid cursor-help place-items-center rounded-sm outline-none hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span class="flex size-5 items-center justify-center rounded-full bg-surface text-[length:var(--text-xs)] font-bold text-accent ring-1 ring-accent sm:size-7">
                    {{ position.occupants.length }}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipPortal>
                <TooltipContent
                  side="top"
                  :side-offset="5"
                  :collision-padding="8"
                  class="z-50 max-h-[var(--reka-tooltip-content-available-height)] max-w-[min(16rem,calc(100vw-1rem))] overflow-auto rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-[length:var(--text-sm)] text-ink-1 shadow-md"
                >
                  <p class="m-0 font-semibold">{{ position.cell }} · {{ position.occupants.length }} 人</p>
                  <ul class="mt-1 list-none space-y-1 p-0">
                    <li v-for="(player, index) in position.occupants" :key="index" class="break-words">
                      {{ player.nickname }} <span class="text-ink-2">· {{ player.teamName || player.team }}</span>
                    </li>
                  </ul>
                </TooltipContent>
              </TooltipPortal>
            </TooltipRoot>
          </TooltipProvider>
        </div>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-left text-[length:var(--text-sm)] text-ink-2">
          <thead class="text-ink-1">
            <tr class="border-b border-line">
              <th scope="col" class="p-2">队伍 / 选手</th>
              <th scope="col" class="p-2">干员</th>
              <th scope="col" class="p-2">当前位置</th>
              <th scope="col" class="p-2">本轮预选</th>
              <th scope="col" class="p-2">资金</th>
              <th scope="col" class="p-2">状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(player, index) in players" :key="index" class="border-b border-line">
              <td class="p-2">{{ player.teamName || player.team }} · {{ player.nickname }}</td>
              <td class="p-2">{{ player.operator || '—' }}</td>
              <td class="p-2">{{ player.cell }}</td>
              <td class="p-2">{{ player.planned || '—' }}</td>
              <td class="p-2">{{ player.cash }}</td>
              <td class="p-2">{{ statusLabel[player.status] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
