import { z } from 'zod';
import { apiRequest } from '@/adapters/http';
import { ref } from 'vue';

// 复用站内登录态，写操作不自动重试，避免重复发放。
export function useTools<T>(schema: z.ZodType<T>) {
  const busy = ref(false);
  const message = ref('');
  let sequence = 0;
  async function send(body: Record<string, unknown>, success = '') {
    const id = ++sequence;
    busy.value = true;
    message.value = '';
    try {
      const data = await apiRequest('/api/tools', { method:'POST', body, schema, retries:0, timeoutMs:32000 });
      if (sequence !== id) return;
      message.value = success;
      return data;
    } catch (e) {
      if (sequence === id) message.value = e instanceof Error ? e.message : '请求失败，请刷新';
    } finally {
      if (sequence === id) busy.value = false;
    }
  }
  return { busy, message, send };
}
