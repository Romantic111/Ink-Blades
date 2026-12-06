import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createPinia, setActivePinia } from 'pinia';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const vite = await createServer({ root, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const storage = new Map();
const requests = [];
globalThis.window = {
  location: new URL('http://localhost/'),
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  },
  fetch: async (url, init) => {
    requests.push({ url, ...init });
    return Response.json({ error: '测试响应' }, { status: 400 });
  },
};

try {
  setActivePinia(createPinia());
  const http = await vite.ssrLoadModule('/src/adapters/http.ts');
  const { platformApi } = await vite.ssrLoadModule('/src/api/client.ts');
  const { useAuthStore } = await vite.ssrLoadModule('/src/stores/auth.ts');
  const auth = useAuthStore();
  http.setAuthToken('previous-session');
  storage.set('ink-blades-auth-token', 'previous-session');
  await assert.rejects(platformApi.login({ qq: '1234567', password: 'fixture', remember: false }));
  await assert.rejects(platformApi.register({ qq: '1234567', password: 'fixture', nickname: '测试', remember: false }));
  assert.ok(requests.every(r => !r.headers.Authorization && r.credentials === 'omit'));
  await auth.updateServerUrl('https://another.example');
  assert.equal(http.getAuthToken(), null);
  assert.ok(!storage.has('ink-blades-auth-token'));
  await assert.rejects(platformApi.getSession());
  assert.equal(requests.at(-1).headers.Authorization, undefined);

  const { useConversationsStore } = await vite.ssrLoadModule('/src/stores/conversations.ts');
  const chat = useConversationsStore();
  chat.conversations = [{ key: 'public:0', type: 'public', id: 0 }];
  await chat.selectConversation('dm:12345');
  assert.equal(chat.activeConversation, null);
  const count = requests.length;
  await chat.sendWithAttachments('测试', [], []);
  assert.equal(requests.length, count);
  // 模拟新界面运行在旧原生壳中。
  window.__TAURI_INTERNALS__ = { invoke: async command => {
    if (command === 'plugin:app|version') return '1.0.0';
    throw new Error('测试环境不提供此插件');
  } };
  platformApi.getClientUpdate = async () => ({
    minNativeVersion: '1.0.2', nativeVersion: '1.0.3',
    hotUpdate: { enabled: true, uiVersion: '1.0.3', hash: 'test' },
  });
  const { useUpdaterStore } = await vite.ssrLoadModule('/src/stores/updater.ts');
  const updater = useUpdaterStore();
  assert.equal(await updater.checkForUpdate(), 'native');
  assert.equal(updater.nativeVersion, '1.0.0');

  // 模拟启动自动静默热更新：仅针对未尝试过的新 hash 自动应用一次
  let hotApplyCalls = 0;
  window.__TAURI_INTERNALS__ = { invoke: async command => {
    if (command === 'plugin:app|version') return '1.0.3';
    if (command === 'apply_hot_update') { hotApplyCalls += 1; return null; }
    throw new Error('测试环境不提供此插件');
  } };
  platformApi.getClientUpdate = async () => ({
    minNativeVersion: '1.0.0', nativeVersion: '1.0.3',
    hotUpdate: { enabled: true, uiVersion: '9.9.9', entryUrl: '/client-hot/index.html', hash: 'auto_hash_future' },
  });
  const prevFetch = window.fetch;
  window.fetch = async (url, init) => {
    if (String(url).includes('/client-hot/index.html')) return new Response('<html></html>', { status: 200 });
    return prevFetch(url, init);
  };
  await updater.checkAndAutoApplyOnStartup();
  await updater.checkAndAutoApplyOnStartup();
  assert.equal(hotApplyCalls, 1);

  console.log('通过：登录、注册、跨服务器切换、独立会话目标失效、旧原生壳强制升级提示、启动自动静默热更新。');
} finally {
  await vite.close();
}

