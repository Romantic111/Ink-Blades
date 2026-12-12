<script setup lang="ts">
import type { ProfileArchiveWork } from '@/api/schemas';

defineProps<{ works: ProfileArchiveWork[] }>();
</script>

<template>
  <section v-if="works.length" aria-label="荣誉殿堂作品" class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
    <h4 class="m-0 text-sm font-semibold text-ink-1">荣誉殿堂作品</h4>
    <ul class="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
      <li v-for="work in works" :key="work.id" class="min-w-0 rounded-[var(--radius-sm)] border border-line bg-canvas p-2">
        <p class="m-0 break-words font-medium text-ink-1">{{ work.workTitle || work.awardTitle || work.seasonName }}</p>
        <p class="m-0 mt-1 break-words text-xs text-ink-2">
          {{ [work.seasonName, work.rankLabel, work.awardTitle === work.workTitle ? null : work.awardTitle, work.score == null ? null : `${work.score} 分`].filter(Boolean).join(' · ') }}
        </p>
      </li>
    </ul>
  </section>
</template>
