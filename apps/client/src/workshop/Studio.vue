<script setup lang="ts">
import { studioBridge } from './bridge'
import { onMounted, ref } from 'vue'
import { getApiBaseUrl } from '@/adapters/http'
import logo from '@/assets/ink-blades-logo.png'
import tokens from '@/styles/design-tokens.css?raw'
import styles from '@/styles/main.css?raw'
import template from '../../preview/studio.template.html?raw'
import scriptUrl from '../../preview/studio.js?url'
import catalog from '../../preview/catalog.json'

const props = defineProps<{ uid: number }>()
const emit = defineEmits<{ close: [] }>()
const modal = ref<HTMLDialogElement>()
const frame = ref<HTMLIFrameElement>()
const absolute = (path: string) => new URL(path, document.baseURI).href
const glass = styles.match(/:root\[data-style='glass'\],\s*:root\[data-style='glass'\] body\s*\{[^}]+\}/)?.[0] ?? ''
// 只注入目录与缩略图，完整分层包由原版工坊在用户选择后加载。
const config = document.createElement('script')
config.type = 'application/json'
config.id = 'ib-config'
config.dataset.uid = String(props.uid)
config.dataset.base = getApiBaseUrl() + '/client-hot/'
config.textContent = JSON.stringify(catalog.map(card => ({
  ...card, path: card.path.replace(/^packs\//, 'community-packs/'),
}))).replaceAll('<', '\\u003c')
const editor = document.createElement('script')
editor.src = absolute(scriptUrl)
const page = template.split('<script>const cards=')[0]
  .replaceAll('__LOGO__', () => absolute(logo))
  .replace('__TOKENS__', () => tokens)
  .replace('__GLASS__', () => glass)
  .replace('>模板库</h2>', '>社区模板</h2>') + config.outerHTML + editor.outerHTML + '</html>'

onMounted(() => {
  if(frame.value) Object.assign(frame.value,{studioApi:studioBridge(props.uid)})
  modal.value?.showModal()
  frame.value?.addEventListener('studio-close', () => emit('close'), { once: true })
})
</script>

<template>
  <dialog ref="modal" aria-label="设计工坊" @cancel.prevent="emit('close')">
    <iframe ref="frame" title="设计工坊" :srcdoc="page" />
  </dialog>
</template>

<style scoped>
dialog {
  position: fixed;
  inset: 0;
  margin: 0;
  padding: 0;
  border: none;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  overflow: hidden;
}
iframe { display: block; width: 100%; height: 100%; border: 0; }
</style>
